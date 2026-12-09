"""Circuit breakers shared by every process (FR-PLT-005).

A dependency that keeps failing is given a rest instead of being hammered: after
`threshold` consecutive failures the circuit opens and calls fail at once for
`cooldown` seconds. One trial call is then let through; success closes the
circuit, failure opens it again.

State lives in Postgres so the API and every worker agree on it.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from app.db.session import SessionFactory


class CircuitOpen(Exception):
    """The dependency is resting. `retry_after` says for how many more seconds."""

    def __init__(self, key: str, retry_after: int) -> None:
        super().__init__(f"{key} is unavailable, retry in {retry_after}s")
        self.key = key
        self.retry_after = retry_after


async def _enter(key: str, cooldown: int) -> None:
    async with SessionFactory() as db, db.begin():
        row = (
            await db.execute(
                text("SELECT state, opened_at FROM circuit_breakers WHERE key = :k FOR UPDATE"), {"k": key}
            )
        ).first()
        if row is None or row.state != "open":
            return
        reopen_at = row.opened_at + timedelta(seconds=cooldown)
        now = datetime.now(UTC)
        if now < reopen_at:
            raise CircuitOpen(key, max(1, int((reopen_at - now).total_seconds())))
        await db.execute(
            text("UPDATE circuit_breakers SET state = 'half_open', updated_at = now() WHERE key = :k"),
            {"k": key},
        )


async def _failure(key: str, threshold: int, error: str) -> None:
    async with SessionFactory() as db, db.begin():
        await db.execute(
            text(
                """
                INSERT INTO circuit_breakers AS b
                  (key, failures, last_failure_at, last_error, state, opened_at)
                VALUES (:k, 1, now(), :e,
                        CASE WHEN :t <= 1 THEN 'open' ELSE 'closed' END,
                        CASE WHEN :t <= 1 THEN now() END)
                ON CONFLICT (key) DO UPDATE SET
                  failures = b.failures + 1, last_failure_at = now(), last_error = :e, updated_at = now(),
                  state = CASE WHEN b.state = 'half_open' OR b.failures + 1 >= :t THEN 'open'
                               ELSE b.state END,
                  opened_at = CASE WHEN b.state = 'half_open' OR b.failures + 1 >= :t THEN now()
                                   ELSE b.opened_at END
                """
            ),
            {"k": key, "t": threshold, "e": error[:300]},
        )


async def _success(key: str) -> None:
    async with SessionFactory() as db, db.begin():
        await db.execute(
            text(
                "UPDATE circuit_breakers SET state = 'closed', failures = 0, updated_at = now() "
                "WHERE key = :k AND (state <> 'closed' OR failures > 0)"
            ),
            {"k": key},
        )


@asynccontextmanager
async def guard(key: str, *, threshold: int = 5, cooldown: int = 60) -> AsyncIterator[None]:
    """Run the body under the breaker named `key`. Any exception counts as a failure."""
    await _enter(key, cooldown)
    try:
        yield
    except Exception as exc:
        await _failure(key, threshold, f"{type(exc).__name__}: {exc}")
        raise
    else:
        await _success(key)


async def reset(key: str) -> None:
    await _success(key)
