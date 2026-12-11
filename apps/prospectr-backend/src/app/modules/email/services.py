"""Outbound email through Brevo's transactional API.

Nothing is sent inline. `queue` renders a message, stores it in the outbox and
enqueues a job in the caller's transaction, so a message exists exactly when the
change that caused it was committed. The job does the sending, which gives every
message retry with backoff, a daily cap, the Brevo circuit breaker and a
dead-letter stop for free.

Before a message leaves, the suppression list is checked for every category that
is not about the recipient's own account or security.
"""

import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import EmailMessage, Job, Tenant, User
from app.db.session import transaction
from app.modules.compliance.services import is_suppressed
from app.modules.email.templates import CATEGORIES, TEMPLATES
from app.modules.jobs import services as jobs
from app.shared import breaker, limits
from app.shared.security import mask_email

log = logging.getLogger("email")

# Suppression does not apply to these: the recipient needs them to use or protect an account.
EXEMPT_FROM_SUPPRESSION = {"account", "security", "ops"}
# Tests replace this to answer Brevo's part of the conversation.
transport: httpx.AsyncBaseTransport | None = None


class PermanentSendError(Exception):
    """Brevo refused the message in a way a retry cannot fix."""


def configured() -> bool:
    settings = get_settings()
    return bool(settings.brevo_api_key and settings.email_from_address)


async def brand(db: AsyncSession, tenant_id: UUID) -> dict[str, Any]:
    tenant = (await db.execute(select(Tenant).where(Tenant.id == tenant_id))).scalar_one()
    return {"name": get_settings().public_company_name, **tenant.branding}


async def queue(
    db: AsyncSession,
    *,
    tenant_id: UUID,
    to_email: str,
    template: str,
    context: dict[str, Any],
    to_name: str = "",
    related_type: str | None = None,
    related_id: str | UUID | None = None,
) -> EmailMessage:
    """Render, store and schedule one message. The caller's transaction must hold the tenant."""
    settings = get_settings()
    context = {"unsubscribe_url": f"{settings.site_origin}/unsubscribe", **context}
    subject, html, body_text = TEMPLATES[template](await brand(db, tenant_id), context)
    message = EmailMessage(
        tenant_id=tenant_id,
        to_email=to_email.strip().lower(),
        to_name=to_name.strip()[:120],
        template=template,
        category=CATEGORIES[template],
        subject=subject[:200],
        html=html,
        body_text=body_text,
        related_type=related_type,
        related_id=str(related_id) if related_id else None,
    )
    db.add(message)
    await db.flush()
    await jobs.enqueue(
        db,
        tenant_id=tenant_id,
        job_type="email.send",
        payload={"message_id": str(message.id)},
        max_attempts=5,
    )
    return message


async def team_recipients(db: AsyncSession, tenant_id: UUID) -> list[tuple[str, str]]:
    """Where operational mail goes: the workspace's team address, else every Super Admin."""
    tenant = (await db.execute(select(Tenant).where(Tenant.id == tenant_id))).scalar_one()
    address = tenant.branding.get("notify_email") or get_settings().notify_email
    if address:
        return [(address, tenant.name)]
    return await super_admins(db)


async def super_admins(db: AsyncSession) -> list[tuple[str, str]]:
    rows = (
        await db.execute(
            select(User.email, User.full_name).where(User.role == "super_admin", User.status == "active")
        )
    ).all()
    return [(r.email, r.full_name) for r in rows]


async def _post_to_brevo(message: EmailMessage, sender_name: str) -> str:
    settings = get_settings()
    payload: dict[str, Any] = {
        "sender": {"email": settings.email_from_address, "name": sender_name},
        "to": [{"email": message.to_email, **({"name": message.to_name} if message.to_name else {})}],
        "subject": message.subject,
        "htmlContent": message.html,
        "textContent": message.body_text,
        "tags": [message.template],
        "headers": {"X-Prospectr-Message": str(message.id)},
    }
    if settings.email_reply_to:
        payload["replyTo"] = {"email": settings.email_reply_to}
    if message.category in ("reply", "report"):
        payload["headers"]["List-Unsubscribe"] = f"<{settings.site_origin}/unsubscribe>"
    async with breaker.guard("brevo"):
        async with httpx.AsyncClient(timeout=15.0, transport=transport) as client:
            response = await client.post(
                settings.brevo_api_url,
                json=payload,
                headers={"api-key": settings.brevo_api_key, "accept": "application/json"},
            )
        # Throttling and server faults are Brevo's health, so they count against the breaker.
        if response.status_code == 429 or response.status_code >= 500:
            response.raise_for_status()
    if response.status_code >= 400:
        raise PermanentSendError(f"Brevo answered HTTP {response.status_code}: {response.text[:300]}")
    return str(response.json().get("messageId", ""))


@jobs.handler("email.send", timeout=60)
async def send_email_job(job: Job) -> None:
    settings = get_settings()
    message_id = UUID(job.payload["message_id"])
    try:
        async with transaction(tenant_id=job.tenant_id) as db:
            message = await db.get(EmailMessage, message_id, with_for_update=True)
            if message is None or message.status != "queued":
                return
            if message.category not in EXEMPT_FROM_SUPPRESSION and await is_suppressed(db, message.to_email):
                message.status = "suppressed"
                return
            if not configured():
                # Development, or a workspace with no sender yet: keep the message readable.
                message.status, message.provider, message.sent_at = "logged", "log", datetime.now(UTC)
                log.info(
                    "email not sent (Brevo is not configured): %s -> %s",
                    message.subject,
                    mask_email(message.to_email),
                )
                return
            ceiling = min(
                (await limits.limits_for(db, job.tenant_id))["emails_per_day"], settings.email_daily_cap
            )
            if await limits.used_today(db, job.tenant_id, "emails") >= ceiling:
                midnight = (datetime.now(UTC) + timedelta(days=1)).replace(hour=0, minute=1, second=0)
                raise jobs.Defer(
                    int((midnight - datetime.now(UTC)).total_seconds()), "daily email cap reached"
                )
            sender_name = settings.email_from_name or (await brand(db, job.tenant_id))["name"]
            try:
                provider_id = await _post_to_brevo(message, sender_name)
            except breaker.CircuitOpen as exc:
                raise jobs.Defer(exc.retry_after, "Brevo circuit is open") from exc
            except PermanentSendError as exc:
                message.status, message.error = "failed", str(exc)
                return
            message.status, message.provider, message.provider_message_id = "sent", "brevo", provider_id
            message.sent_at = datetime.now(UTC)
            await limits.bump(db, job.tenant_id, "emails")
    except jobs.Defer:
        raise
    except Exception as exc:
        if job.attempts >= job.max_attempts:
            async with transaction(tenant_id=job.tenant_id) as db:
                await db.execute(
                    text(
                        "UPDATE email_messages SET status = 'failed', error = :e "
                        "WHERE id = :i AND status = 'queued'"
                    ),
                    {"e": f"{type(exc).__name__}: {exc}"[:500], "i": message_id},
                )
        raise


# Brevo's event names, mapped to the outbox status they imply. Events that are
# only informative (opened, click, request) are recorded without a status change.
EVENT_STATUS = {
    "delivered": "delivered",
    "soft_bounce": "deferred",
    "deferred": "deferred",
    "hard_bounce": "bounced",
    "invalid_email": "bounced",
    "blocked": "blocked",
    "error": "failed",
    "spam": "complained",
    "complaint": "complained",
}
# Events after which the address must never be mailed again, with the reason recorded.
EVENT_SUPPRESSES = {
    "hard_bounce": "bounce",
    "invalid_email": "bounce",
    "spam": "complaint",
    "complaint": "complaint",
    "unsubscribed": "unsubscribe",
}
