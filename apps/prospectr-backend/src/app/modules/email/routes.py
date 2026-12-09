"""The email outbox for the admin app: what was sent, to whom, and what became of it."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import EmailMessage
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.modules.email import services
from app.modules.jobs import services as jobs
from app.shared import limits
from app.shared.deps import CurrentUser, client_ip, get_db, ok, require
from app.shared.security import mask_email

router = APIRouter(prefix="/email", tags=["email"])


class TestBody(BaseModel):
    to: EmailStr


def _row(m: EmailMessage, *, full: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": m.id,
        "to": mask_email(m.to_email),
        "template": m.template,
        "category": m.category,
        "subject": m.subject,
        "status": m.status,
        "provider": m.provider,
        "error": m.error,
        "related_type": m.related_type,
        "related_id": m.related_id,
        "created_at": m.created_at,
        "sent_at": m.sent_at,
    }
    if full:
        out |= {"body_text": m.body_text, "events": m.events, "provider_message_id": m.provider_message_id}
    return out


@router.get("/status")
async def status(
    request: Request,
    me: CurrentUser = Depends(require("email.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    settings = get_settings()
    workspace_limit = (await limits.limits_for(db, me.tenant_id))["emails_per_day"]
    counts = dict(
        (await db.execute(select(EmailMessage.status, func.count()).group_by(EmailMessage.status))).all()
    )
    return ok(
        {
            "provider": "brevo",
            "configured": services.configured(),
            "from_address": settings.email_from_address or None,
            "webhook_configured": bool(settings.brevo_webhook_secret),
            "sent_today": await limits.used_today(db, me.tenant_id, "emails"),
            "daily_cap": min(workspace_limit, settings.email_daily_cap),
            "counts": counts,
        },
        request,
    )


@router.get("/messages")
async def messages(
    request: Request,
    status: str | None = None,
    template: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    me: CurrentUser = Depends(require("email.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    query = select(EmailMessage)
    if status:
        query = query.where(EmailMessage.status == status)
    if template:
        query = query.where(EmailMessage.template == template)
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        (
            await db.execute(
                query.order_by(EmailMessage.created_at.desc()).limit(page_size).offset((page - 1) * page_size)
            )
        )
        .scalars()
        .all()
    )
    return ok([_row(m) for m in rows], request, total=total, page=page, page_size=page_size)


@router.get("/messages/{message_id}")
async def message(
    message_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("email.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(EmailMessage, message_id)
    if row is None:
        raise not_found("Message")
    return ok(_row(row, full=True), request)


@router.post("/messages/{message_id}/retry")
async def retry(
    message_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("email.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(EmailMessage, message_id, with_for_update=True)
    if row is None:
        raise not_found("Message")
    if row.status != "failed":
        raise AppError(409, "NOT_RETRYABLE", "Only a failed message can be sent again")
    row.status, row.error = "queued", None
    await jobs.enqueue(
        db, tenant_id=me.tenant_id, job_type="email.send", payload={"message_id": str(row.id)}, max_attempts=5
    )
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="email.retried",
        entity_type="email_message",
        entity_id=row.id,
        ip=client_ip(request),
    )
    return ok(_row(row), request)


@router.post("/test", status_code=201)
async def send_test(
    body: TestBody,
    request: Request,
    me: CurrentUser = Depends(require("email.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Queue a real message through the real pipeline, to prove the sender works."""
    row = await services.queue(
        db,
        tenant_id=me.tenant_id,
        to_email=body.to,
        template="test",
        context={"sender": me.user.full_name or me.user.email},
        related_type="user",
        related_id=me.id,
    )
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="email.test_sent",
        entity_type="email_message",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"to": mask_email(body.to)},
    )
    return ok(_row(row), request)
