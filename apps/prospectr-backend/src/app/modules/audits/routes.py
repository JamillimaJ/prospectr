"""Single-URL deep auditor for the admin app (module 5, FR-AUD-001 to 004)."""

from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Evidence, LeadAudit
from app.error.app_error import not_found
from app.modules.audit_log import services as audit_log
from app.modules.audits import services
from app.modules.audits.handlers import evidence_path
from app.shared.deps import CurrentUser, client_ip, get_db, ok, require

router = APIRouter(prefix="/audits", tags=["audits"])


class LeakInputs(BaseModel):
    """The business's own numbers. Each one given replaces an assumed range."""

    monthly_enquiries: float | None = Field(default=None, ge=0, le=1_000_000)
    close_rate_pct: float | None = Field(default=None, ge=0, le=100)
    customer_value: float | None = Field(default=None, ge=0, le=10_000_000)


class AuditBody(BaseModel):
    url: str = Field(min_length=3, max_length=500)
    niche: str | None = Field(default=None, max_length=80)
    inputs: LeakInputs | None = None


@router.get("/meta/rule-packs")
async def rule_packs(request: Request, me: CurrentUser = Depends(require("audits.view"))) -> Any:
    """The rule packs in force, so the form can offer the niches that have one."""
    return ok(services.rule_pack_summary(), request)


@router.post("", status_code=201)
async def start_audit(
    body: AuditBody,
    request: Request,
    me: CurrentUser = Depends(require("audits.run")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    audit = await services.create_audit(
        db,
        tenant_id=me.tenant_id,
        raw_url=body.url,
        kind="deep",
        niche=body.niche,
        inputs=body.inputs.model_dump(exclude_none=True) if body.inputs else None,
        created_by=me.id,
    )
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="audit.started",
        entity_type="lead_audit",
        entity_id=audit.id,
        ip=client_ip(request),
        diff={"url": audit.url, "niche": audit.niche},
    )
    return ok(services.summary(audit), request)


@router.get("")
async def list_audits(
    request: Request,
    kind: Literal["teaser", "deep"] | None = None,
    status: str | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    me: CurrentUser = Depends(require("audits.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    query = select(LeadAudit)
    if kind:
        query = query.where(LeadAudit.kind == kind)
    if status:
        query = query.where(LeadAudit.status == status)
    if q:
        query = query.where(LeadAudit.url.ilike(f"%{q}%"))
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        (
            await db.execute(
                query.order_by(LeadAudit.created_at.desc()).limit(page_size).offset((page - 1) * page_size)
            )
        )
        .scalars()
        .all()
    )
    return ok([services.summary(a) for a in rows], request, total=total, page=page, page_size=page_size)


@router.get("/{audit_id}")
async def read_audit(
    audit_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("audits.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    audit = await db.get(LeadAudit, audit_id)
    if audit is None:
        raise not_found("Audit")
    return ok(await services.detail(db, audit), request)


@router.get("/{audit_id}/evidence/{evidence_id}")
async def read_evidence(
    audit_id: UUID,
    evidence_id: UUID,
    me: CurrentUser = Depends(require("audits.view")),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    row = (
        await db.execute(select(Evidence).where(Evidence.id == evidence_id, Evidence.audit_id == audit_id))
    ).scalar_one_or_none()
    if row is None or not evidence_path(row.storage_key).exists():
        raise not_found("Evidence")
    headers = {"Cache-Control": "private, max-age=3600", "ETag": f'"{row.sha256}"'}
    media_type = row.content_type
    if row.content_type == "text/html":
        # A stranger's page must never render inside the admin origin: send it as
        # text, as a download, so it can be read but never run.
        media_type = "text/plain; charset=utf-8"
        headers["Content-Disposition"] = f'attachment; filename="{row.type}-{row.sha256[:12]}.html.txt"'
    return FileResponse(evidence_path(row.storage_key), media_type=media_type, headers=headers)


@router.patch("/{audit_id}/inputs")
async def update_inputs(
    audit_id: UUID,
    body: LeakInputs,
    request: Request,
    me: CurrentUser = Depends(require("audits.run")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Swap assumed figures for the business's own. The findings do not change;
    only the revenue-leak range is worked out again."""
    audit = await db.get(LeadAudit, audit_id, with_for_update=True)
    if audit is None:
        raise not_found("Audit")
    before = audit.inputs
    services.set_inputs(audit, body.model_dump(exclude_none=True))
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="audit.inputs_changed",
        entity_type="lead_audit",
        entity_id=audit.id,
        ip=client_ip(request),
        diff={"inputs": {"from": before, "to": audit.inputs}},
    )
    return ok(await services.detail(db, audit), request)
