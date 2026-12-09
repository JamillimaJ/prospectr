"""Ad-spend checks for the admin app (FR-DSC-007)."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AdCheck
from app.error.app_error import not_found
from app.modules.ads import services
from app.modules.audit_log import services as audit_log
from app.shared.deps import CurrentUser, client_ip, get_db, ok, require

router = APIRouter(prefix="/ad-checks", tags=["ads"])


class CheckBody(BaseModel):
    url: str = Field(min_length=3, max_length=500)


@router.post("", status_code=201)
async def start(
    body: CheckBody,
    request: Request,
    me: CurrentUser = Depends(require("audits.run")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await services.create(db, tenant_id=me.tenant_id, raw_url=body.url, created_by=me.id)
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="ad_check.started",
        entity_type="ad_check",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"url": row.url},
    )
    return ok(services.out(row), request)


@router.get("")
async def list_checks(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    me: CurrentUser = Depends(require("audits.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    total = (await db.execute(select(func.count()).select_from(AdCheck))).scalar_one()
    rows = (
        (
            await db.execute(
                select(AdCheck)
                .order_by(AdCheck.created_at.desc())
                .limit(page_size)
                .offset((page - 1) * page_size)
            )
        )
        .scalars()
        .all()
    )
    return ok([services.out(r) for r in rows], request, total=total, page=page, page_size=page_size)


@router.get("/{check_id}")
async def read(
    check_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("audits.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(AdCheck, check_id)
    if row is None:
        raise not_found("Ad check")
    return ok(services.out(row), request)
