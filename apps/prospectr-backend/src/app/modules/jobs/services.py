"""A durable job queue in Postgres (FR-PLT-005).

A job is enqueued in the same transaction as the data that needs it, so the two
can never disagree. Workers claim with FOR UPDATE SKIP LOCKED, which lets any
number of them poll one table without ever taking the same job.

A job that fails is retried with backoff. Once its attempts are spent it is
dead-lettered: it stops, keeps the error from every attempt, and waits for a
person to requeue or discard it.
"""

import json
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Job

Handler = Callable[[Job], Awaitable[None]]
HANDLERS: dict[str, Handler] = {}
# Longest a handler may run, per job type. Anything unlisted gets DEFAULT_TIMEOUT.
TIMEOUTS: dict[str, int] = {}
DEFAULT_TIMEOUT = 240

# Jobs every workspace runs on a timer: type -> (seconds between runs, payload).
SCHEDULES: dict[str, tuple[int, dict[str, Any]]] = {}

# A worker that stops heartbeating has crashed. Its job goes back in the queue.
STALE_AFTER = timedelta(minutes=5)


class Defer(Exception):
    """Raised by a handler to say "not now, try again in `seconds`".

    Unlike a failure this does not use up an attempt: a daily cap that has been
    reached, or a dependency whose circuit is open, is not the job's fault.
    """

    def __init__(self, seconds: int, reason: str) -> None:
        super().__init__(reason)
        self.seconds = seconds
        self.reason = reason


def handler(job_type: str, *, timeout: int = DEFAULT_TIMEOUT) -> Callable[[Handler], Handler]:
    def register(fn: Handler) -> Handler:
        HANDLERS[job_type] = fn
        TIMEOUTS[job_type] = timeout
        return fn

    return register


def schedule(job_type: str, every_seconds: int, payload: dict[str, Any] | None = None) -> None:
    SCHEDULES[job_type] = (every_seconds, payload or {})


async def enqueue(
    db: AsyncSession,
    *,
    tenant_id: UUID,
    job_type: str,
    payload: dict[str, Any],
    created_by: UUID | None = None,
    max_attempts: int = 3,
    run_at: datetime | None = None,
) -> Job:
    job = Job(
        tenant_id=tenant_id,
        type=job_type,
        payload=payload,
        created_by=created_by,
        max_attempts=max_attempts,
    )
    if run_at is not None:
        job.run_at = run_at
    db.add(job)
    await db.flush()
    return job


async def claim(db: AsyncSession, worker_id: str) -> Job | None:
    """Take the oldest due job. The caller's transaction must be in the 'worker' context."""
    row = (
        await db.execute(
            text(
                """
                UPDATE jobs SET status = 'running', worker_id = :w, started_at = now(),
                                attempts = attempts + 1, last_error = NULL
                WHERE id = (
                  SELECT id FROM jobs WHERE status = 'queued' AND run_at <= now()
                  ORDER BY run_at, created_at LIMIT 1 FOR UPDATE SKIP LOCKED
                )
                RETURNING id
                """
            ),
            {"w": worker_id},
        )
    ).scalar_one_or_none()
    if row is None:
        return None
    return await db.get(Job, row)


async def requeue_stale(db: AsyncSession) -> int:
    """Return jobs to the queue when their worker has gone silent."""
    result = await db.execute(
        text(
            """
            UPDATE jobs j SET
              status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'queued' END,
              last_error = 'worker stopped responding', worker_id = NULL,
              errors = errors || jsonb_build_array(jsonb_build_object(
                'attempt', attempts, 'at', now(), 'error', 'worker stopped responding')),
              finished_at = CASE WHEN attempts >= max_attempts THEN now() END,
              dead_lettered_at = CASE WHEN attempts >= max_attempts THEN now() END
            WHERE j.status = 'running' AND NOT EXISTS (
              SELECT 1 FROM workers w WHERE w.id = j.worker_id AND w.last_heartbeat_at > :cutoff
            ) AND j.started_at < :cutoff
            """
        ),
        {"cutoff": datetime.now(UTC) - STALE_AFTER},
    )
    return int(result.rowcount)  # type: ignore[attr-defined]


async def enqueue_due_schedules(db: AsyncSession) -> int:
    """Queue each periodic job that is due, once per workspace.

    A job is due when no copy of it is waiting or running and the last one was
    created longer ago than its interval. Run from the worker's heartbeat, in
    the 'worker' context; the test is one statement, so two workers checking at
    the same moment cannot both insert.
    """
    created = 0
    for job_type, (every, payload) in SCHEDULES.items():
        result = await db.execute(
            text(
                """
                INSERT INTO jobs (tenant_id, type, payload, max_attempts)
                SELECT t.id, :type, CAST(:payload AS jsonb), 3 FROM tenants t
                WHERE pg_try_advisory_xact_lock(hashtextextended('schedule:' || :type || t.id::text, 0))
                  AND NOT EXISTS (
                    SELECT 1 FROM jobs j WHERE j.tenant_id = t.id AND j.type = :type
                      AND (j.status IN ('queued', 'running')
                           OR j.created_at > now() - make_interval(secs => :every))
                  )
                """
            ),
            {"type": job_type, "payload": json.dumps(payload), "every": every},
        )
        created += int(result.rowcount)  # type: ignore[attr-defined]
    return created


def backoff(attempts: int) -> timedelta:
    """30 s, 2 min, 8 min: exponential, capped at an hour."""
    return timedelta(seconds=min(30 * 4 ** max(attempts - 1, 0), 3600))
