"""Security operations for a Super Admin: keys, anchors, break-glass (FR-SEC-008, FR-OPS-004)."""

from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import Proxy
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.modules.email import services as email
from app.modules.jobs import services as jobs
from app.modules.proxies.services import aad as proxy_aad
from app.modules.security import services
from app.shared import crypto, rate_limit
from app.shared.deps import CurrentUser, client_ip, get_db, ok, recent_auth, require

router = APIRouter(prefix="/security", tags=["security"])


class BreakGlassBody(BaseModel):
    target: Literal["proxy"]
    id: UUID
    reason: str = Field(min_length=10, max_length=300)


@router.get("/keys")
async def keys(
    request: Request,
    me: CurrentUser = Depends(require("security.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    try:
        return ok(await services.key_status(db), request)
    except crypto.CryptoError as exc:
        raise AppError(503, "KMS_UNAVAILABLE", str(exc)) from exc


@router.post("/keys/rotate")
async def rotate(
    request: Request,
    me: CurrentUser = Depends(require("security.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Make a new key-encryption key current, then queue the rewrap of everything it protects."""
    kms = crypto.provider()
    version: int | None = None
    if isinstance(kms, crypto.VaultTransit):
        version = await kms.rotate()
    job = await jobs.enqueue(
        db, tenant_id=me.tenant_id, job_type="security.rewrap_keys", payload={}, created_by=me.id
    )
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="security.key_rotation_started",
        entity_type="tenant",
        entity_id=me.tenant_id,
        ip=client_ip(request),
        diff={"provider": kms.name, "new_version": version},
    )
    return ok(
        {
            "provider": kms.name,
            "rotated": version is not None,
            "new_version": version,
            "rewrap_job_id": job.id,
            "note": None
            if version is not None
            else "A local keyring rotates by adding a version to KMS_LOCAL_KEYS and restarting. "
            "The rewrap that was just queued moves every value to the newest version present.",
        },
        request,
    )


@router.get("/anchors")
async def anchors(
    request: Request,
    me: CurrentUser = Depends(require("security.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return ok(await services.verify_anchors(db, me.tenant_id), request)


@router.post("/anchors", status_code=201)
async def anchor(
    request: Request,
    me: CurrentUser = Depends(require("security.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    settings = get_settings()
    if not (settings.anchor_file or settings.anchor_email):
        raise AppError(409, "ANCHOR_NOT_CONFIGURED", "Set ANCHOR_FILE or ANCHOR_EMAIL to anchor the log")
    written = await services.anchor_now(db, me.tenant_id)
    return ok({"written": written, "up_to_date": not written}, request)


@router.post("/break-glass")
async def break_glass(
    body: BreakGlassBody,
    request: Request,
    me: CurrentUser = Depends(require("security.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Reveal a sealed secret to a person. Allowed, but never quiet: it needs a
    fresh sign-in and a written reason, lands in the audit log, and emails every
    Super Admin, the person who did it included."""
    await rate_limit.hit(f"break-glass:{me.id}", 5, 3600)
    proxy = await db.get(Proxy, body.id)
    if proxy is None:
        raise not_found("Proxy")
    value = await crypto.decrypt(proxy.url_enc, proxy_aad(proxy.id))
    target = f"proxy address for '{proxy.label}'"
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="security.break_glass",
        entity_type=body.target,
        entity_id=proxy.id,
        ip=client_ip(request),
        diff={"reason": body.reason, "target": target},
    )
    now = datetime.now(UTC)
    for address, name in await email.super_admins(db):
        await email.queue(
            db,
            tenant_id=me.tenant_id,
            to_email=address,
            to_name=name,
            template="break_glass",
            context={
                "actor": me.user.full_name or me.user.email,
                "when": now.strftime("%d %b %Y, %H:%M UTC"),
                "target": target,
                "reason": body.reason,
                "audit_log_url": f"{get_settings().admin_origin}/audit-log",
            },
            related_type=body.target,
            related_id=proxy.id,
        )
    return ok({"value": value, "target": target, "alerted": True}, request)
