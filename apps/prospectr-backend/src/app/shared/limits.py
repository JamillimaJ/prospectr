"""Per-workspace limits and metered usage (FR-PLT-001).

A workspace's plan sets ceilings; `usage_counters` records what was consumed,
one row per metric and day. The same rows feed billing, so a number shown on an
invoice is the number that was enforced.
"""

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.error.app_error import AppError

# What a workspace gets when its own row sets nothing.
DEFAULT_LIMITS: dict[str, int] = {
    "seats": 25,
    "audits_per_day": 500,
    "teasers_per_day": 2000,
    "emails_per_day": 300,
    "ad_checks_per_day": 500,
    "uploads_per_day": 500,
}
LIMIT_LABELS = {
    "seats": "Team members",
    "audits_per_day": "Deep audits a day",
    "teasers_per_day": "Free checks a day",
    "emails_per_day": "Emails a day",
    "ad_checks_per_day": "Ad-spend checks a day",
    "uploads_per_day": "File uploads a day",
}


async def limits_for(db: AsyncSession, tenant_id: UUID) -> dict[str, int]:
    stored = (
        await db.execute(text("SELECT limits FROM tenants WHERE id = :t"), {"t": tenant_id})
    ).scalar_one_or_none() or {}
    return {key: int(stored.get(key, default)) for key, default in DEFAULT_LIMITS.items()}


async def assert_active(db: AsyncSession, tenant_id: UUID) -> None:
    status = (
        await db.execute(text("SELECT plan_status FROM tenants WHERE id = :t"), {"t": tenant_id})
    ).scalar_one_or_none()
    if status in ("suspended", "cancelled"):
        raise AppError(402, "WORKSPACE_SUSPENDED", "This workspace is suspended. Contact the owner.")


async def bump(db: AsyncSession, tenant_id: UUID, metric: str, amount: int = 1) -> int:
    """Add to today's count for a metric and return the new total."""
    return int(
        (
            await db.execute(
                text(
                    "INSERT INTO usage_counters (tenant_id, metric, day, count) "
                    "VALUES (:t, :m, (now() AT TIME ZONE 'UTC')::date, :n) "
                    "ON CONFLICT (tenant_id, metric, day) "
                    "DO UPDATE SET count = usage_counters.count + :n RETURNING count"
                ),
                {"t": tenant_id, "m": metric, "n": amount},
            )
        ).scalar_one()
    )


async def used_today(db: AsyncSession, tenant_id: UUID, metric: str) -> int:
    return int(
        (
            await db.execute(
                text(
                    "SELECT coalesce(sum(count), 0) FROM usage_counters WHERE tenant_id = :t "
                    "AND metric = :m AND day = (now() AT TIME ZONE 'UTC')::date"
                ),
                {"t": tenant_id, "m": metric},
            )
        ).scalar_one()
    )


async def consume(db: AsyncSession, tenant_id: UUID, limit: str) -> None:
    """Count one unit against a daily limit, refusing once it is spent.

    The metric is the limit's name without the "_per_day" suffix. The count rides
    in the caller's transaction, so a request that fails for another reason does
    not use up allowance.
    """
    ceiling = (await limits_for(db, tenant_id))[limit]
    if await bump(db, tenant_id, limit.removesuffix("_per_day")) > ceiling:
        tomorrow = (datetime.now(UTC) + timedelta(days=1)).replace(hour=0, minute=0, second=0)
        raise AppError(
            429,
            "LIMIT_REACHED",
            f"This workspace has used today's allowance ({ceiling} {LIMIT_LABELS[limit].lower()}).",
            [{"limit": limit, "ceiling": ceiling, "resets_at": tomorrow.isoformat()}],
        )


async def usage(db: AsyncSession, tenant_id: UUID, days: int = 30) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            text(
                "SELECT metric, day, count FROM usage_counters WHERE tenant_id = :t "
                "AND day > (now() AT TIME ZONE 'UTC')::date - :d ORDER BY day, metric"
            ),
            {"t": tenant_id, "d": days},
        )
    ).all()
    return [{"metric": r.metric, "day": r.day.isoformat(), "count": r.count} for r in rows]
