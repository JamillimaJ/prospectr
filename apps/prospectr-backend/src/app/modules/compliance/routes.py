"""Suppression list, consent history and data-subject requests (module 21, FR-CMPL-002)."""

import json
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ConsentLog, DsarRequest, Inquiry, Suppression
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.modules.compliance.services import (
    counts,
    erase_subject,
    find_subject,
    hint_for,
    is_suppressed,
    suppress,
)
from app.shared.deps import CurrentUser, client_ip, get_db, ok, recent_auth, require
from app.shared.security import hash_identifier, mask_email

router = APIRouter(tags=["compliance"])


class SuppressionBody(BaseModel):
    identifier: str = Field(min_length=3, max_length=320, description="Email, domain or phone")
    reason: Literal["unsubscribe", "complaint", "bounce", "manual", "legal"] = "manual"


class SubjectBody(BaseModel):
    email: EmailStr


class CorrectBody(BaseModel):
    email: EmailStr
    inquiry_id: UUID
    name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    new_email: EmailStr | None = None


class EraseBody(BaseModel):
    email: EmailStr
    # The person typed the address again to confirm: erasure cannot be undone.
    confirm: str
    also_suppress: bool = True


@router.get("/suppressions")
async def list_suppressions(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    me: CurrentUser = Depends(require("suppression.view", "suppression.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    total = (await db.execute(select(func.count()).select_from(Suppression))).scalar_one()
    rows = (
        (
            await db.execute(
                select(Suppression)
                .order_by(Suppression.created_at.desc())
                .limit(page_size)
                .offset((page - 1) * page_size)
            )
        )
        .scalars()
        .all()
    )
    return ok(
        [
            {
                "id": r.id,
                "identifier_hint": r.identifier_hint,
                "scope": r.scope,
                "reason": r.reason,
                "created_at": r.created_at,
            }
            for r in rows
        ],
        request,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("/suppressions", status_code=201)
async def add_suppression(
    body: SuppressionBody,
    request: Request,
    me: CurrentUser = Depends(require("suppression.add", "suppression.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    added = await suppress(
        db, tenant_id=me.tenant_id, identifier=body.identifier, reason=body.reason, created_by=me.id
    )
    if added:
        await audit_log.record(
            db,
            tenant_id=me.tenant_id,
            actor=me.user,
            action="suppression.added",
            entity_type="suppression",
            ip=client_ip(request),
            diff={"identifier": hint_for(body.identifier), "reason": body.reason},
        )
    return ok({"added": added, "identifier_hint": hint_for(body.identifier)}, request)


@router.get("/suppressions/check")
async def check_suppression(
    identifier: str,
    request: Request,
    me: CurrentUser = Depends(require("suppression.view", "suppression.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return ok({"suppressed": await is_suppressed(db, identifier)}, request)


@router.get("/consent-log")
async def consent_log(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    me: CurrentUser = Depends(require("consent.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    total = (await db.execute(select(func.count()).select_from(ConsentLog))).scalar_one()
    rows = (
        (
            await db.execute(
                select(ConsentLog)
                .order_by(ConsentLog.ts.desc())
                .limit(page_size)
                .offset((page - 1) * page_size)
            )
        )
        .scalars()
        .all()
    )
    return ok(
        [
            {
                "id": r.id,
                "subject": r.subject,
                "purpose": r.purpose,
                "status": r.status,
                "source": r.source,
                "region": r.region,
                "policy": r.policy,
                "gpc": r.gpc,
                "ts": r.ts,
            }
            for r in rows
        ],
        request,
        total=total,
        page=page,
        page_size=page_size,
    )


# ---- data-subject requests: access, correction, erasure ----


async def _log_dsar(
    db: AsyncSession, me: CurrentUser, request: Request, kind: str, email: str, summary: dict[str, Any]
) -> DsarRequest:
    row = DsarRequest(
        tenant_id=me.tenant_id,
        kind=kind,
        subject_hash=hash_identifier(email),
        subject_hint=mask_email(email),
        summary=summary,
        handled_by=me.id,
    )
    db.add(row)
    await db.flush()
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action=f"dsar.{kind}",
        entity_type="dsar_request",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"subject": mask_email(email), **summary},
    )
    return row


@router.get("/dsar/requests")
async def dsar_history(
    request: Request,
    me: CurrentUser = Depends(require("dsar.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    rows = (
        (await db.execute(select(DsarRequest).order_by(DsarRequest.created_at.desc()).limit(100)))
        .scalars()
        .all()
    )
    return ok(
        [
            {
                "id": r.id,
                "kind": r.kind,
                "subject_hint": r.subject_hint,
                "summary": r.summary,
                "created_at": r.created_at,
            }
            for r in rows
        ],
        request,
    )


@router.post("/dsar/search")
async def dsar_search(
    body: SubjectBody,
    request: Request,
    me: CurrentUser = Depends(require("dsar.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Everything held about one address. Looking is itself recorded."""
    found = await find_subject(db, body.email)
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="dsar.search",
        entity_type="dsar_request",
        ip=client_ip(request),
        diff={"subject": mask_email(body.email), **counts(found)},
    )
    return ok({**found, "counts": counts(found)}, request)


@router.post("/dsar/export")
async def dsar_export(
    body: SubjectBody,
    request: Request,
    me: CurrentUser = Depends(require("dsar.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """The access request: one JSON file to hand to the person."""
    found = await find_subject(db, body.email)
    await _log_dsar(db, me, request, "export", body.email, counts(found))
    document = {"exported_at": datetime.now(UTC).isoformat(), **found}
    stamp = datetime.now(UTC).strftime("%Y%m%d")
    return Response(
        json.dumps(document, default=str, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="personal-data-{stamp}.json"'},
    )


@router.post("/dsar/correct")
async def dsar_correct(
    body: CorrectBody,
    request: Request,
    me: CurrentUser = Depends(require("dsar.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """The rectification request: fix the contact details on one inquiry."""
    inquiry = await db.get(Inquiry, body.inquiry_id, with_for_update=True)
    if inquiry is None or inquiry.email != body.email.lower():
        raise not_found("Inquiry")
    changed: list[str] = []
    if body.name is not None and body.name.strip() != inquiry.name:
        inquiry.name = body.name.strip()
        changed.append("name")
    if body.phone is not None and (body.phone.strip() or None) != inquiry.phone:
        inquiry.phone = body.phone.strip() or None
        changed.append("phone")
    if body.new_email is not None and body.new_email.lower() != inquiry.email:
        inquiry.email = body.new_email.lower()
        changed.append("email")
    if not changed:
        raise AppError(422, "NOTHING_TO_CHANGE", "Nothing in that request differs from what is held")
    inquiry.updated_at = datetime.now(UTC)
    # Field names only: the old and new values are personal data and stay out of the log.
    await _log_dsar(
        db, me, request, "correct", body.email, {"inquiry_id": str(inquiry.id), "fields": changed}
    )
    return ok({"corrected": changed}, request)


@router.post("/dsar/delete")
async def dsar_delete(
    body: EraseBody,
    request: Request,
    me: CurrentUser = Depends(require("dsar.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """The erasure request. Consent proof and the audit trail survive without the address."""
    if body.confirm.strip().lower() != body.email.lower():
        raise AppError(
            422,
            "CONFIRMATION_MISMATCH",
            "Type the address again to confirm",
            [{"field": "confirm", "message": "This does not match the address"}],
        )
    erased = await erase_subject(
        db, tenant_id=me.tenant_id, email=body.email, also_suppress=body.also_suppress
    )
    await _log_dsar(db, me, request, "delete", body.email, {**erased, "suppressed": body.also_suppress})
    return ok({"erased": erased, "suppressed": body.also_suppress}, request)
