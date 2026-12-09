"""Append to and verify the immutable audit log (FR-OPS-003, FR-OPS-004)."""

from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditLog, User


async def record(
    db: AsyncSession,
    *,
    tenant_id: UUID,
    action: str,
    entity_type: str,
    entity_id: str | UUID = "",
    actor: User | None = None,
    actor_label: str | None = None,
    ip: str | None = None,
    diff: dict[str, Any] | None = None,
) -> None:
    """Write one entry. Never put a secret or a full personal record in diff."""
    db.add(
        AuditLog(
            tenant_id=tenant_id,
            actor_user_id=actor.id if actor else None,
            actor_label=actor_label or (actor.email if actor else "system"),
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            ip=ip,
            diff=diff or {},
        )
    )
    await db.flush()


async def verify_chain(db: AsyncSession) -> dict[str, Any]:
    """Recompute every hash for the current tenant and report the first break."""
    broken = (
        await db.execute(
            text(
                """
                SELECT seq FROM (
                  SELECT seq, hash, prev_hash,
                    lag(hash) OVER (ORDER BY seq) AS expected_prev,
                    audit_log_row_hash(prev_hash, tenant_id, seq, actor_user_id, actor_label,
                      action, entity_type, entity_id, ip, ts, diff) AS expected_hash
                  FROM audit_log
                ) t
                WHERE hash <> expected_hash
                   OR prev_hash <> coalesce(expected_prev, repeat('0', 64))
                ORDER BY seq LIMIT 1
                """
            )
        )
    ).scalar_one_or_none()
    count, head = (
        await db.execute(
            text("SELECT count(*), (SELECT hash FROM audit_log ORDER BY seq DESC LIMIT 1) FROM audit_log")
        )
    ).one()
    return {
        "intact": broken is None,
        "entries": count,
        "head_hash": head,
        "first_broken_seq": broken,
    }
