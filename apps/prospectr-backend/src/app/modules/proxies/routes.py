"""Proxy pool management for the worker monitor (FR-OPS-002)."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Proxy
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.modules.proxies import services
from app.shared import crypto
from app.shared.deps import CurrentUser, client_ip, get_db, ok, recent_auth, require

router = APIRouter(prefix="/proxies", tags=["proxies"])


class ProxyBody(BaseModel):
    label: str = Field(min_length=1, max_length=60)
    url: str = Field(min_length=8, max_length=500)


class ProxyPatch(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=60)
    enabled: bool | None = None


def _out(p: Proxy) -> dict[str, Any]:
    return {
        "id": p.id,
        "label": p.label,
        "host_hint": p.host_hint,
        "enabled": p.enabled,
        "healthy": p.healthy,
        "latency_ms": p.latency_ms,
        "consecutive_failures": p.consecutive_failures,
        "last_error": p.last_error,
        "last_checked_at": p.last_checked_at,
        "last_ok_at": p.last_ok_at,
        "last_used_at": p.last_used_at,
    }


@router.get("")
async def list_proxies(
    request: Request,
    me: CurrentUser = Depends(require("workers.view", "workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    rows = (await db.execute(select(Proxy).order_by(Proxy.created_at))).scalars().all()
    return ok([_out(p) for p in rows], request)


@router.post("", status_code=201)
async def add_proxy(
    body: ProxyBody,
    request: Request,
    me: CurrentUser = Depends(require("workers.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    try:
        services.parse(body.url)
    except ValueError as exc:
        raise AppError(422, "INVALID_PROXY", str(exc), [{"field": "url", "message": str(exc)}]) from exc
    row = Proxy(
        tenant_id=me.tenant_id,
        label=body.label.strip(),
        url_enc="",
        host_hint=services.host_hint(body.url),
        created_by=me.id,
    )
    db.add(row)
    await db.flush()
    # Sealed against its own row ID, so the ciphertext is useless anywhere else.
    row.url_enc = await crypto.encrypt(body.url.strip(), services.aad(row.id))
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="proxy.added",
        entity_type="proxy",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"label": row.label, "host": row.host_hint},
    )
    return ok(_out(row), request)


@router.patch("/{proxy_id}")
async def change_proxy(
    proxy_id: UUID,
    body: ProxyPatch,
    request: Request,
    me: CurrentUser = Depends(require("workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(Proxy, proxy_id, with_for_update=True)
    if row is None:
        raise not_found("Proxy")
    changes = {k: v for k, v in body.model_dump(exclude_none=True).items() if getattr(row, k) != v}
    for key, value in changes.items():
        setattr(row, key, value)
    if changes.get("enabled"):
        # Re-enabling is the operator's failover control: give it a clean slate.
        row.healthy, row.consecutive_failures, row.last_error = None, 0, None
    if changes:
        await audit_log.record(
            db,
            tenant_id=me.tenant_id,
            actor=me.user,
            action="proxy.updated",
            entity_type="proxy",
            entity_id=row.id,
            ip=client_ip(request),
            diff=changes,
        )
    return ok(_out(row), request)


@router.post("/{proxy_id}/check")
async def check_proxy(
    proxy_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("workers.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(Proxy, proxy_id, with_for_update=True)
    if row is None:
        raise not_found("Proxy")
    result = await services.check_one(db, row)
    return ok({**_out(row), "check": result}, request)


@router.delete("/{proxy_id}")
async def remove_proxy(
    proxy_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("workers.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(Proxy, proxy_id)
    if row is None:
        raise not_found("Proxy")
    await db.execute(delete(Proxy).where(Proxy.id == proxy_id))
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="proxy.removed",
        entity_type="proxy",
        entity_id=proxy_id,
        ip=client_ip(request),
        diff={"label": row.label, "host": row.host_hint},
    )
    return ok({"removed": True}, request)
