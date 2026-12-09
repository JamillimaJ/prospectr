"""Workspace settings: name, branding, domains, limits, usage, billing details (FR-PLT-001).

Billing here means the plan, its status and the details an invoice needs. No
payment provider is connected: money does not move through this module.
"""

import re
import secrets
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

import dns.asyncresolver
import dns.exception
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Tenant, TenantDomain, User
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.shared import limits
from app.shared.deps import CurrentUser, client_ip, get_db, ok, recent_auth, require

router = APIRouter(prefix="/workspace", tags=["workspace"])

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_DOMAIN = re.compile(r"^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$")
VERIFY_PREFIX = "prospectr-verify="


class Branding(BaseModel):
    primary_color: str | None = None
    logo_url: str | None = Field(default=None, max_length=500)
    support_email: EmailStr | None = None
    notify_email: EmailStr | None = None

    @field_validator("primary_color")
    @classmethod
    def _colour(cls, value: str | None) -> str | None:
        if value is not None and not _HEX.match(value):
            raise ValueError("Use a six-digit hex colour, like #0f766e")
        return value

    @field_validator("logo_url")
    @classmethod
    def _logo(cls, value: str | None) -> str | None:
        if value and not value.startswith("https://"):
            raise ValueError("The logo address must start with https://")
        return value or None


class Billing(BaseModel):
    company_name: str | None = Field(default=None, max_length=160)
    billing_email: EmailStr | None = None
    address: str | None = Field(default=None, max_length=400)
    tax_id: str | None = Field(default=None, max_length=60)


class WorkspacePatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    branding: Branding | None = None
    billing: Billing | None = None
    plan: str | None = Field(default=None, min_length=2, max_length=40)
    plan_status: Literal["trialing", "active", "past_due", "suspended", "cancelled"] | None = None
    limits: dict[str, int] | None = None

    @field_validator("limits")
    @classmethod
    def _limits(cls, value: dict[str, int] | None) -> dict[str, int] | None:
        for key, amount in (value or {}).items():
            if key not in limits.DEFAULT_LIMITS:
                raise ValueError(f"Unknown limit {key!r}")
            if not 0 <= amount <= 1_000_000:
                raise ValueError(f"{key} must be between 0 and 1,000,000")
        return value


class DomainBody(BaseModel):
    domain: str = Field(max_length=253)
    kind: Literal["site", "admin"]

    @field_validator("domain")
    @classmethod
    def _domain(cls, value: str) -> str:
        value = value.strip().lower().rstrip(".")
        if not _DOMAIN.match(value):
            raise ValueError("Enter a domain name, like www.example.com")
        return value


def _domain(d: TenantDomain) -> dict[str, Any]:
    return {
        "id": d.id,
        "domain": d.domain,
        "kind": d.kind,
        "verified_at": d.verified_at,
        "created_at": d.created_at,
        "dns_record": {
            "type": "TXT",
            "name": f"_prospectr.{d.domain}",
            "value": f"{VERIFY_PREFIX}{d.verify_token}",
        },
    }


async def _view(db: AsyncSession, tenant: Tenant) -> dict[str, Any]:
    effective = await limits.limits_for(db, tenant.id)
    seats_used = (
        await db.execute(select(func.count()).select_from(User).where(User.status != "disabled"))
    ).scalar_one()
    today = {
        key.removesuffix("_per_day"): await limits.used_today(db, tenant.id, key.removesuffix("_per_day"))
        for key in effective
        if key.endswith("_per_day")
    }
    domains = (await db.execute(select(TenantDomain).order_by(TenantDomain.created_at))).scalars().all()
    return {
        "id": tenant.id,
        "name": tenant.name,
        "slug": tenant.slug,
        "branding": tenant.branding,
        "plan": tenant.plan,
        "plan_status": tenant.plan_status,
        "billing": tenant.billing,
        "payments_connected": False,
        "limits": [
            {
                "key": key,
                "label": limits.LIMIT_LABELS[key],
                "limit": value,
                "default": limits.DEFAULT_LIMITS[key],
                "overridden": key in tenant.limits,
                "used": seats_used if key == "seats" else today[key.removesuffix("_per_day")],
            }
            for key, value in effective.items()
        ],
        "domains": [_domain(d) for d in domains],
    }


async def _tenant(db: AsyncSession, me: CurrentUser, *, lock: bool = False) -> Tenant:
    query = select(Tenant).where(Tenant.id == me.tenant_id)
    return (await db.execute(query.with_for_update() if lock else query)).scalar_one()


@router.get("")
async def read(
    request: Request,
    me: CurrentUser = Depends(require("workspace.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return ok(await _view(db, await _tenant(db, me)), request)


@router.patch("")
async def update(
    body: WorkspacePatch,
    request: Request,
    me: CurrentUser = Depends(require("workspace.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    tenant = await _tenant(db, me, lock=True)
    changed: dict[str, Any] = {}
    if body.name is not None and body.name.strip() != tenant.name:
        changed["name"] = {"from": tenant.name, "to": body.name.strip()}
        tenant.name = body.name.strip()
    for field in ("branding", "billing"):
        patch = getattr(body, field)
        if patch is None:
            continue
        # A field sent as null clears it; a field left out is untouched.
        merged = {**getattr(tenant, field), **patch.model_dump(exclude_unset=True, mode="json")}
        merged = {k: v for k, v in merged.items() if v not in (None, "")}
        if merged != getattr(tenant, field):
            setattr(tenant, field, merged)
            changed[field] = sorted(patch.model_dump(exclude_unset=True))
    if body.limits is not None and body.limits != tenant.limits:
        changed["limits"] = {"from": tenant.limits, "to": body.limits}
        tenant.limits = body.limits
    for field in ("plan", "plan_status"):
        value = getattr(body, field)
        if value is not None and value != getattr(tenant, field):
            changed[field] = {"from": getattr(tenant, field), "to": value}
            setattr(tenant, field, value)
    if changed:
        await audit_log.record(
            db,
            tenant_id=me.tenant_id,
            actor=me.user,
            action="workspace.updated",
            entity_type="tenant",
            entity_id=tenant.id,
            ip=client_ip(request),
            diff=changed,
        )
    await db.flush()
    return ok(await _view(db, tenant), request)


@router.get("/usage")
async def usage(
    request: Request,
    days: int = 30,
    me: CurrentUser = Depends(require("workspace.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return ok({"days": days, "rows": await limits.usage(db, me.tenant_id, min(max(days, 1), 366))}, request)


@router.post("/domains", status_code=201)
async def add_domain(
    body: DomainBody,
    request: Request,
    me: CurrentUser = Depends(require("workspace.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = TenantDomain(
        tenant_id=me.tenant_id, domain=body.domain, kind=body.kind, verify_token=secrets.token_hex(16)
    )
    db.add(row)
    try:
        async with db.begin_nested():
            await db.flush()
    except IntegrityError as exc:
        # Deliberately the same answer whoever holds it: a domain belongs to one workspace.
        raise AppError(409, "DOMAIN_TAKEN", "That domain is already attached to a workspace") from exc
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="workspace.domain_added",
        entity_type="tenant_domain",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"domain": row.domain, "kind": row.kind},
    )
    return ok(_domain(row), request)


async def txt_records(name: str) -> list[str]:
    """The TXT values published at a name. Tests replace this."""
    try:
        answer = await dns.asyncresolver.resolve(name, "TXT", lifetime=5.0)
    except dns.exception.DNSException:
        return []
    return [b"".join(record.strings).decode("utf-8", "replace") for record in answer]


@router.post("/domains/{domain_id}/verify")
async def verify_domain(
    domain_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("workspace.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Prove control of the domain by finding the workspace's token in its DNS."""
    row = await db.get(TenantDomain, domain_id, with_for_update=True)
    if row is None:
        raise not_found("Domain")
    expected = f"{VERIFY_PREFIX}{row.verify_token}"
    if expected not in await txt_records(f"_prospectr.{row.domain}"):
        raise AppError(
            409,
            "DOMAIN_NOT_VERIFIED",
            "The TXT record was not found yet. DNS changes can take up to an hour to appear.",
        )
    if row.verified_at is None:
        row.verified_at = datetime.now(UTC)
        await audit_log.record(
            db,
            tenant_id=me.tenant_id,
            actor=me.user,
            action="workspace.domain_verified",
            entity_type="tenant_domain",
            entity_id=row.id,
            ip=client_ip(request),
            diff={"domain": row.domain},
        )
    return ok(_domain(row), request)


@router.delete("/domains/{domain_id}")
async def remove_domain(
    domain_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("workspace.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(TenantDomain, domain_id)
    if row is None:
        raise not_found("Domain")
    await db.execute(delete(TenantDomain).where(TenantDomain.id == domain_id))
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="workspace.domain_removed",
        entity_type="tenant_domain",
        entity_id=domain_id,
        ip=client_ip(request),
        diff={"domain": row.domain},
    )
    return ok({"removed": True}, request)
