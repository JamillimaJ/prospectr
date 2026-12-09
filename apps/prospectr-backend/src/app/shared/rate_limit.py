"""Fixed-window rate limiting backed by Postgres, so every API process shares one count."""

from datetime import UTC, datetime

from sqlalchemy import text

from app.db.session import SessionFactory
from app.error.app_error import AppError


async def hit(key: str, limit: int, window_seconds: int = 3600) -> None:
    """Count one hit against key. Raises 429 once the window's limit is passed.

    Runs in its own transaction: the count must survive even when the request
    that triggered it is rejected and rolled back.
    """
    now = datetime.now(UTC)
    window_start = datetime.fromtimestamp(int(now.timestamp()) // window_seconds * window_seconds, UTC)
    async with SessionFactory() as db, db.begin():
        count = (
            await db.execute(
                text(
                    "INSERT INTO rate_limits (key, window_start, count) VALUES (:k, :w, 1) "
                    "ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1 "
                    "RETURNING count"
                ),
                {"k": key, "w": window_start},
            )
        ).scalar_one()
    if count > limit:
        retry_after = window_seconds - int(now.timestamp()) % window_seconds
        raise AppError(
            429,
            "RATE_LIMITED",
            "Too many requests. Try again later.",
            [{"retry_after_seconds": retry_after}],
        )
