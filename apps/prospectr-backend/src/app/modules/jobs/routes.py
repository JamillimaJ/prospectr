"""Worker monitor (FR-OPS-002): live workers, queue depth, job states, retry and cancel."""

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Job, Worker
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.modules.jobs import services as jobs
from app.shared.deps import CurrentUser, client_ip, get_db, ok, require

router = APIRouter(tags=["workers"])
ONLINE_WITHIN = timedelta(seconds=45)


def _job_out(job: Job) -> dict[str, Any]:
    return {
        "id": job.id,
        "type": job.type,
        "status": job.status,
        "attempts": job.attempts,
        "max_attempts": job.max_attempts,
        "payload": job.payload,
        "worker_id": job.worker_id,
        "run_at": job.run_at,
        "started_at": job.started_at,
        "finished_at": job.finished_at,
        "last_error": job.last_error,
        "errors": job.errors,
        "dead_lettered_at": job.dead_lettered_at,
        "created_at": job.created_at,
    }


@router.get("/workers")
async def workers(
    request: Request,
    me: CurrentUser = Depends(require("workers.view", "workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    now = datetime.now(UTC)
    rows = (await db.execute(select(Worker).order_by(Worker.started_at))).scalars().all()
    counts = dict((await db.execute(select(Job.status, func.count()).group_by(Job.status))).all())
    oldest = (await db.execute(select(func.min(Job.run_at)).where(Job.status == "queued"))).scalar_one()
    dead_letters = (
        await db.execute(
            select(func.count())
            .select_from(Job)
            .where(Job.status == "failed", Job.dead_lettered_at.is_not(None))
        )
    ).scalar_one()
    breakers = (
        await db.execute(
            text("SELECT key, state, failures, opened_at, last_error FROM circuit_breakers ORDER BY key")
        )
    ).all()
    return ok(
        {
            "workers": [
                {
                    "id": w.id,
                    "hostname": w.hostname,
                    "pid": w.pid,
                    "started_at": w.started_at,
                    "last_heartbeat_at": w.last_heartbeat_at,
                    "online": now - w.last_heartbeat_at < ONLINE_WITHIN,
                    "current_job_id": w.current_job_id,
                    "jobs_done": w.jobs_done,
                }
                for w in rows
            ],
            "queue": {
                "counts": {
                    s: counts.get(s, 0)
                    for s in ("queued", "running", "completed", "failed", "paused", "cancelled")
                },
                "oldest_queued_seconds": max(0, int((now - oldest).total_seconds())) if oldest else 0,
                "dead_letters": dead_letters,
            },
            "schedules": [
                {"type": job_type, "every_seconds": every} for job_type, (every, _) in jobs.SCHEDULES.items()
            ],
            "breakers": [
                {
                    "key": b.key,
                    "state": b.state,
                    "failures": b.failures,
                    "opened_at": b.opened_at,
                    "last_error": b.last_error,
                }
                for b in breakers
            ],
        },
        request,
    )


@router.get("/jobs")
async def list_jobs(
    request: Request,
    status: str | None = None,
    dead: bool = False,
    type: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    me: CurrentUser = Depends(require("workers.view", "workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    query = select(Job)
    if status:
        query = query.where(Job.status == status)
    if dead:
        query = query.where(Job.status == "failed", Job.dead_lettered_at.is_not(None))
    if type:
        query = query.where(Job.type == type)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        (
            await db.execute(
                query.order_by(Job.created_at.desc()).limit(page_size).offset((page - 1) * page_size)
            )
        )
        .scalars()
        .all()
    )
    return ok([_job_out(j) for j in rows], request, total=total, page=page, page_size=page_size)


async def _change(
    job_id: UUID, action: str, request: Request, me: CurrentUser, db: AsyncSession
) -> dict[str, Any]:
    job = await db.get(Job, job_id, with_for_update=True)
    if job is None:
        raise not_found("Job")
    before = job.status
    if action == "retry":
        if job.status not in ("failed", "cancelled"):
            raise AppError(409, "NOT_RETRYABLE", "Only failed or cancelled jobs can be retried")
        job.status, job.attempts, job.run_at = "queued", 0, datetime.now(UTC)
        job.finished_at = job.last_error = job.worker_id = job.dead_lettered_at = None
    else:
        if job.status not in ("queued", "running", "paused"):
            raise AppError(409, "NOT_CANCELLABLE", "This job has already finished")
        job.status, job.finished_at = "cancelled", datetime.now(UTC)
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action=f"job.{action}",
        entity_type="job",
        entity_id=job.id,
        ip=client_ip(request),
        diff={"status": {"from": before, "to": job.status}},
    )
    return _job_out(job)


@router.post("/jobs/{job_id}/retry")
async def retry_job(
    job_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return ok(await _change(job_id, "retry", request, me, db), request)


@router.post("/jobs/{job_id}/cancel")
async def cancel_job(
    job_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return ok(await _change(job_id, "cancel", request, me, db), request)


@router.post("/jobs/dead-letters/requeue")
async def requeue_dead_letters(
    request: Request,
    type: str | None = None,
    me: CurrentUser = Depends(require("workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Give every dead-lettered job a fresh set of attempts, once the cause is fixed."""
    statement = (
        update(Job)
        .where(Job.status == "failed", Job.dead_lettered_at.is_not(None))
        .values(
            status="queued",
            attempts=0,
            run_at=datetime.now(UTC),
            finished_at=None,
            last_error=None,
            worker_id=None,
            dead_lettered_at=None,
        )
    )
    if type:
        statement = statement.where(Job.type == type)
    result = await db.execute(statement)
    requeued = int(result.rowcount)  # type: ignore[attr-defined]
    if requeued:
        await audit_log.record(
            db,
            tenant_id=me.tenant_id,
            actor=me.user,
            action="job.dead_letters_requeued",
            entity_type="job",
            ip=client_ip(request),
            diff={"count": requeued, "type": type},
        )
    return ok({"requeued": requeued}, request)


@router.post("/jobs/{job_id}/discard")
async def discard_job(
    job_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Set a dead-lettered job aside for good. Its error history stays readable."""
    job = await db.get(Job, job_id, with_for_update=True)
    if job is None:
        raise not_found("Job")
    if job.status != "failed":
        raise AppError(409, "NOT_DISCARDABLE", "Only a failed job can be discarded")
    job.status = "cancelled"
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="job.discarded",
        entity_type="job",
        entity_id=job.id,
        ip=client_ip(request),
        diff={"type": job.type, "attempts": job.attempts},
    )
    return ok(_job_out(job), request)
