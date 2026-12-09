"""Read, verify and export the audit log. Non-admins see only their own entries."""

import csv
import io
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditLog
from app.modules.audit_log import services
from app.shared.deps import CurrentUser, client_ip, get_db, ok, require

router = APIRouter(prefix="/audit-log", tags=["audit-log"])


def _filtered(
    me: CurrentUser,
    action: str | None,
    entity_type: str | None,
    actor: str | None,
    since: datetime | None,
    until: datetime | None,
) -> Select[Any]:
    query = select(AuditLog)
    if not me.can("audit_log.view_all"):
        query = query.where(AuditLog.actor_user_id == me.id)
    if action:
        query = query.where(AuditLog.action.ilike(f"{action}%"))
    if entity_type:
        query = query.where(AuditLog.entity_type == entity_type)
    if actor:
        query = query.where(AuditLog.actor_label.ilike(f"%{actor}%"))
    if since:
        query = query.where(AuditLog.ts >= since)
    if until:
        query = query.where(AuditLog.ts <= until)
    return query


def _out(row: AuditLog) -> dict[str, Any]:
    return {
        "seq": row.seq,
        "ts": row.ts,
        "actor": row.actor_label,
        "actor_user_id": row.actor_user_id,
        "action": row.action,
        "entity_type": row.entity_type,
        "entity_id": row.entity_id,
        "ip": row.ip,
        "diff": row.diff,
        "hash": row.hash,
        "prev_hash": row.prev_hash,
    }


@router.get("")
async def list_entries(
    request: Request,
    action: str | None = None,
    entity_type: str | None = None,
    actor: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    me: CurrentUser = Depends(require("audit_log.view_all", "audit_log.view_own")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    query = _filtered(me, action, entity_type, actor, since, until)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        (
            await db.execute(
                query.order_by(AuditLog.seq.desc()).limit(page_size).offset((page - 1) * page_size)
            )
        )
        .scalars()
        .all()
    )
    return ok([_out(r) for r in rows], request, total=total, page=page, page_size=page_size)


@router.get("/verify")
async def verify(
    request: Request,
    me: CurrentUser = Depends(require("audit_log.view_all")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return ok(await services.verify_chain(db), request)


@router.get("/export.csv")
async def export_csv(
    request: Request,
    action: str | None = None,
    entity_type: str | None = None,
    actor: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    me: CurrentUser = Depends(require("audit_log.view_all")),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    query = _filtered(me, action, entity_type, actor, since, until)
    rows = (await db.execute(query.order_by(AuditLog.seq).limit(50_000))).scalars().all()
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["seq", "ts", "actor", "action", "entity_type", "entity_id", "ip", "diff", "hash"])
    for r in rows:
        writer.writerow(
            [
                r.seq,
                r.ts.isoformat(),
                r.actor_label,
                r.action,
                r.entity_type,
                r.entity_id,
                r.ip or "",
                r.diff,
                r.hash,
            ]
        )
    await services.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="audit_log.exported",
        entity_type="audit_log",
        ip=client_ip(request),
        diff={"rows": len(rows)},
    )
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="audit-log.csv"'},
    )
