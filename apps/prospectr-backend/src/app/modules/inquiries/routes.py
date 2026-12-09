"""Inbound inquiry inbox for the admin app (FR-CRM-007)."""

from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Inquiry, User
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.shared.deps import CurrentUser, client_ip, get_db, ok, require

router = APIRouter(prefix="/inquiries", tags=["inquiries"])

# The BRD's KPI: first response inside 15 minutes.
SLA_MINUTES = 15
Status = Literal["new", "contacted", "qualified", "closed", "spam"]


class InquiryPatch(BaseModel):
    status: Status | None = None
    assigned_to: UUID | None = None
    unassign: bool = False


def _out(row: Inquiry, assignee: str | None = None) -> dict[str, Any]:
    waited_until = row.first_response_at or datetime.now(UTC)
    minutes = int((waited_until - row.created_at).total_seconds() // 60)
    return {
        "id": row.id,
        "name": row.name,
        "email": row.email,
        "phone": row.phone,
        "niche": row.niche,
        "url": row.url,
        "notes": row.notes,
        "source": row.source,
        "utm": row.utm,
        "consent": row.consent,
        "status": row.status,
        "assigned_to": row.assigned_to,
        "assignee_name": assignee,
        "audit_id": row.audit_id,
        "created_at": row.created_at,
        "first_response_at": row.first_response_at,
        "sla": {
            "target_minutes": SLA_MINUTES,
            "minutes": minutes,
            "responded": row.first_response_at is not None,
            "breached": minutes > SLA_MINUTES,
        },
    }


@router.get("")
async def list_inquiries(
    request: Request,
    status: Status | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    me: CurrentUser = Depends(require("inquiries.view", "inquiries.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    query = select(Inquiry, User.full_name).outerjoin(User, User.id == Inquiry.assigned_to)
    if status:
        query = query.where(Inquiry.status == status)
    if q:
        like = f"%{q}%"
        query = query.where(or_(Inquiry.name.ilike(like), Inquiry.email.ilike(like), Inquiry.url.ilike(like)))
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        await db.execute(
            query.order_by(Inquiry.created_at.desc()).limit(page_size).offset((page - 1) * page_size)
        )
    ).all()
    counts = dict((await db.execute(select(Inquiry.status, func.count()).group_by(Inquiry.status))).all())
    return ok(
        [_out(i, name) for i, name in rows],
        request,
        total=total,
        page=page,
        page_size=page_size,
        status_counts=counts,
    )


@router.get("/{inquiry_id}")
async def read_inquiry(
    inquiry_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("inquiries.view", "inquiries.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = (
        await db.execute(
            select(Inquiry, User.full_name)
            .outerjoin(User, User.id == Inquiry.assigned_to)
            .where(Inquiry.id == inquiry_id)
        )
    ).first()
    if row is None:
        raise not_found("Inquiry")
    return ok(_out(row[0], row[1]), request)


@router.patch("/{inquiry_id}")
async def update_inquiry(
    inquiry_id: UUID,
    body: InquiryPatch,
    request: Request,
    me: CurrentUser = Depends(require("inquiries.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    inquiry = await db.get(Inquiry, inquiry_id, with_for_update=True)
    if inquiry is None:
        raise not_found("Inquiry")
    changes: dict[str, Any] = {}
    assignee_name: str | None = None

    if body.status and body.status != inquiry.status:
        changes["status"] = {"from": inquiry.status, "to": body.status}
        inquiry.status = body.status
        # Leaving 'new' for anything but spam is the first response.
        if inquiry.first_response_at is None and body.status in (
            "contacted",
            "qualified",
            "closed",
        ):
            inquiry.first_response_at = datetime.now(UTC)
    if body.unassign and inquiry.assigned_to is not None:
        changes["assigned_to"] = {"from": str(inquiry.assigned_to), "to": None}
        inquiry.assigned_to = None
    elif body.assigned_to and body.assigned_to != inquiry.assigned_to:
        assignee = await db.get(User, body.assigned_to)
        if assignee is None or assignee.status != "active":
            raise AppError(422, "INVALID_ASSIGNEE", "Pick an active team member")
        changes["assigned_to"] = {
            "from": str(inquiry.assigned_to) if inquiry.assigned_to else None,
            "to": str(assignee.id),
        }
        inquiry.assigned_to = assignee.id
    if inquiry.assigned_to:
        current = await db.get(User, inquiry.assigned_to)
        assignee_name = current.full_name if current else None

    if changes:
        inquiry.updated_at = datetime.now(UTC)
        await audit_log.record(
            db,
            tenant_id=me.tenant_id,
            actor=me.user,
            action="inquiry.updated",
            entity_type="inbound_inquiry",
            entity_id=inquiry.id,
            ip=client_ip(request),
            diff=changes,
        )
    return ok(_out(inquiry, assignee_name), request)


@router.get("/meta/assignees")
async def assignees(
    request: Request,
    me: CurrentUser = Depends(require("inquiries.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    rows = (
        await db.execute(
            select(User.id, User.full_name, User.email)
            .where(User.status == "active")
            .order_by(User.full_name)
        )
    ).all()
    return ok([{"id": r.id, "name": r.full_name or r.email} for r in rows], request)
