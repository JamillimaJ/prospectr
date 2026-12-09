"""The worker loop: claim a job, run its handler, record the outcome.

Run with `python -m app.worker`. Any number of these can run side by side.

A job ends one of four ways: it completes; it defers itself (not its fault, no
attempt used); it fails and waits out a backoff; or it runs out of attempts and
is dead-lettered, which keeps every error and tells the team (FR-PLT-005).
"""

import asyncio
import logging
import os
import signal
import socket
import traceback
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import cast, delete, literal, text, update
from sqlalchemy.dialects.postgresql import JSONB

from app.config.settings import get_settings
from app.db.models import Job, Worker
from app.db.session import transaction

# Importing a module registers its job handlers and schedules.
from app.modules.ads import services as _ads_handlers  # noqa: F401
from app.modules.audits import handlers as _audit_handlers  # noqa: F401
from app.modules.email import services as email
from app.modules.jobs import services as jobs
from app.modules.proxies import services as _proxy_handlers  # noqa: F401
from app.modules.security import services as _security_handlers  # noqa: F401

log = logging.getLogger("worker")
POLL_SECONDS = 1.0
HEARTBEAT_SECONDS = 10.0
# A message about a failed message would be the start of a loop.
NO_DEAD_LETTER_ALERT = {"email.send"}


async def alert_dead_letter(job: Job, error: str) -> None:
    """Tell the workspace's team that a job has been set aside for a person."""
    async with transaction(tenant_id=job.tenant_id) as db:
        for address, name in await email.team_recipients(db, job.tenant_id):
            await email.queue(
                db,
                tenant_id=job.tenant_id,
                to_email=address,
                to_name=name,
                template="dead_letter",
                context={
                    "type": job.type,
                    "attempts": job.attempts,
                    "error": error.strip().splitlines()[-1][:300] if error.strip() else "unknown",
                    "link": f"{get_settings().admin_origin}/workers",
                },
                related_type="job",
                related_id=job.id,
            )


class WorkerProcess:
    def __init__(self) -> None:
        self.id = f"{socket.gethostname()}-{os.getpid()}"
        self.stopping = asyncio.Event()
        self.current_job: UUID | None = None

    async def heartbeat(self) -> None:
        while not self.stopping.is_set():
            try:
                async with transaction(context="worker") as db:
                    await db.execute(
                        update(Worker)
                        .where(Worker.id == self.id)
                        .values(last_heartbeat_at=datetime.now(UTC), current_job_id=self.current_job)
                    )
                    await jobs.requeue_stale(db)
                    await jobs.enqueue_due_schedules(db)
                    await db.execute(
                        text("DELETE FROM workers WHERE last_heartbeat_at < now() - interval '1 hour'")
                    )
            except Exception:
                log.exception("heartbeat failed")
            try:
                await asyncio.wait_for(self.stopping.wait(), HEARTBEAT_SECONDS)
            except TimeoutError:
                pass

    async def run_one(self) -> bool:
        async with transaction(context="worker") as db:
            job = await jobs.claim(db, self.id)
        if job is None:
            return False

        self.current_job = job.id
        log.info("job %s %s attempt %s", job.id, job.type, job.attempts)
        error: str | None = None
        deferred: jobs.Defer | None = None
        try:
            fn = jobs.HANDLERS.get(job.type)
            if fn is None:
                raise RuntimeError(f"no handler for job type {job.type!r}")
            async with asyncio.timeout(jobs.TIMEOUTS.get(job.type, jobs.DEFAULT_TIMEOUT)):
                await fn(job)
        except jobs.Defer as exc:
            deferred = exc
            log.info("job %s deferred %ss: %s", job.id, exc.seconds, exc.reason)
        except Exception:
            error = traceback.format_exc(limit=6)[-2000:]
            log.exception("job %s failed", job.id)

        now = datetime.now(UTC)
        dead = error is not None and job.attempts >= job.max_attempts
        values: dict[Any, Any]
        if deferred is not None:
            values = {
                "status": "queued",
                "run_at": now + timedelta(seconds=deferred.seconds),
                "attempts": Job.attempts - 1,
                "last_error": f"deferred: {deferred.reason}",
                "worker_id": None,
            }
        elif error is None:
            values = {"status": "completed", "finished_at": now}
        else:
            entry = [{"attempt": job.attempts, "at": now.isoformat(), "error": error}]
            values = {
                "last_error": error,
                "errors": Job.errors.op("||")(cast(literal(entry, type_=JSONB), JSONB)),
            }
            if dead:
                values |= {"status": "failed", "finished_at": now, "dead_lettered_at": now}
            else:
                values |= {"status": "queued", "run_at": now + jobs.backoff(job.attempts)}

        async with transaction(context="worker") as db:
            # Only touch the job if it is still ours: an admin may have cancelled it.
            result = await db.execute(
                update(Job)
                .where(Job.id == job.id, Job.status == "running", Job.worker_id == self.id)
                .values(values)
            )
            still_ours = bool(result.rowcount)  # type: ignore[attr-defined]
            await db.execute(
                update(Worker).where(Worker.id == self.id).values(jobs_done=Worker.jobs_done + 1)
            )
        if dead and still_ours and error is not None and job.type not in NO_DEAD_LETTER_ALERT:
            try:
                await alert_dead_letter(job, error)
            except Exception:
                log.exception("dead-letter alert for job %s failed", job.id)
        self.current_job = None
        return True

    async def run(self) -> None:
        async with transaction(context="worker") as db:
            await db.execute(delete(Worker).where(Worker.id == self.id))
            db.add(Worker(id=self.id, hostname=socket.gethostname(), pid=os.getpid()))
        loop = asyncio.get_running_loop()
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, self.stopping.set)
        beat = asyncio.create_task(self.heartbeat())
        log.info("worker %s started", self.id)
        try:
            while not self.stopping.is_set():
                try:
                    worked = await self.run_one()
                except Exception:
                    log.exception("claim failed")
                    worked = False
                if not worked:
                    try:
                        await asyncio.wait_for(self.stopping.wait(), POLL_SECONDS)
                    except TimeoutError:
                        pass
        finally:
            self.stopping.set()
            await beat
            async with transaction(context="worker") as db:
                await db.execute(delete(Worker).where(Worker.id == self.id))
            log.info("worker %s stopped", self.id)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    asyncio.run(WorkerProcess().run())
