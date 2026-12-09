"""Tools for the public site: redirects, 404 monitoring, A/B experiments (FR-WEB-012, 016)."""

import math
import re
from datetime import UTC, datetime
from typing import Any, Literal
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import Experiment, NotFoundHit, Redirect
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.shared.deps import CurrentUser, client_ip, get_db, ok, require

router = APIRouter(prefix="/site", tags=["site"])

_PATH = re.compile(r"^/[\w\-./%~]*$")
_KEY = re.compile(r"^[a-z0-9][a-z0-9_-]{1,39}$")


def _clean_path(value: str) -> str:
    path = value.strip().split("?")[0].split("#")[0]
    if len(path) > 1:
        path = path.rstrip("/")
    if not _PATH.match(path) or path.startswith("/api"):
        raise ValueError("Use a path on this site, like /old-page")
    return path


def _clean_target(value: str) -> str:
    """A redirect may point at a path here, or at this site's own origin. Never elsewhere:
    an open redirect on a trusted domain is a phishing tool."""
    target = value.strip()
    if target.startswith("/") and not target.startswith("//"):
        return target
    site = urlsplit(get_settings().site_origin)
    parts = urlsplit(target)
    if parts.scheme in ("http", "https") and parts.netloc == site.netloc:
        return target
    raise ValueError("Point the redirect at a path on this site")


class RedirectBody(BaseModel):
    from_path: str = Field(max_length=300)
    to_url: str = Field(max_length=500)
    status: Literal[301, 302] = 301
    note: str = Field(default="", max_length=200)

    _from = field_validator("from_path")(_clean_path)
    _to = field_validator("to_url")(_clean_target)


class RedirectPatch(BaseModel):
    to_url: str | None = Field(default=None, max_length=500)
    status: Literal[301, 302] | None = None
    active: bool | None = None
    note: str | None = Field(default=None, max_length=200)

    @field_validator("to_url")
    @classmethod
    def _to(cls, value: str | None) -> str | None:
        return _clean_target(value) if value is not None else None


class Variant(BaseModel):
    key: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,29}$")
    weight: int = Field(ge=0, le=100)


class ExperimentBody(BaseModel):
    key: str
    name: str = Field(min_length=2, max_length=120)
    hypothesis: str = Field(default="", max_length=500)
    variants: list[Variant] = Field(min_length=2, max_length=4)

    @field_validator("key")
    @classmethod
    def _key(cls, value: str) -> str:
        if not _KEY.match(value):
            raise ValueError("Use lowercase letters, digits, hyphens or underscores")
        return value

    @field_validator("variants")
    @classmethod
    def _variants(cls, value: list[Variant]) -> list[Variant]:
        if len({v.key for v in value}) != len(value):
            raise ValueError("Each variant needs its own key")
        if sum(v.weight for v in value) <= 0:
            raise ValueError("At least one variant needs a weight above zero")
        return value


# ---- redirects ----


def _redirect(r: Redirect) -> dict[str, Any]:
    return {
        "id": r.id,
        "from_path": r.from_path,
        "to_url": r.to_url,
        "status": r.status,
        "active": r.active,
        "note": r.note,
        "created_at": r.created_at,
    }


@router.get("/redirects")
async def list_redirects(
    request: Request, me: CurrentUser = Depends(require("site.manage")), db: AsyncSession = Depends(get_db)
) -> Any:
    rows = (await db.execute(select(Redirect).order_by(Redirect.from_path))).scalars().all()
    return ok([_redirect(r) for r in rows], request)


@router.post("/redirects", status_code=201)
async def add_redirect(
    body: RedirectBody,
    request: Request,
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if body.to_url.split("?")[0].rstrip("/") == body.from_path:
        raise AppError(422, "REDIRECT_LOOP", "A page cannot redirect to itself")
    # A chain (A to B, B to C) costs the visitor a round trip and can close into a loop.
    chained = (
        await db.execute(
            select(Redirect.id).where(Redirect.from_path == body.to_url, Redirect.active.is_(True))
        )
    ).first()
    if chained:
        raise AppError(422, "REDIRECT_CHAIN", "That target is itself redirected. Point at the final page.")
    row = Redirect(tenant_id=me.tenant_id, created_by=me.id, **body.model_dump())
    db.add(row)
    try:
        async with db.begin_nested():
            await db.flush()
    except IntegrityError as exc:
        raise AppError(409, "REDIRECT_EXISTS", "That path already has a redirect") from exc
    # The broken link this fixes is no longer outstanding.
    await db.execute(
        text("UPDATE not_found_hits SET resolved_at = now() WHERE path = :p AND resolved_at IS NULL"),
        {"p": body.from_path},
    )
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="redirect.created",
        entity_type="redirect",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"from": row.from_path, "to": row.to_url, "status": row.status},
    )
    return ok(_redirect(row), request)


@router.patch("/redirects/{redirect_id}")
async def change_redirect(
    redirect_id: UUID,
    body: RedirectPatch,
    request: Request,
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(Redirect, redirect_id, with_for_update=True)
    if row is None:
        raise not_found("Redirect")
    changes = {k: v for k, v in body.model_dump(exclude_none=True).items() if getattr(row, k) != v}
    for key, value in changes.items():
        setattr(row, key, value)
    if changes:
        await audit_log.record(
            db,
            tenant_id=me.tenant_id,
            actor=me.user,
            action="redirect.updated",
            entity_type="redirect",
            entity_id=row.id,
            ip=client_ip(request),
            diff=changes,
        )
    return ok(_redirect(row), request)


@router.delete("/redirects/{redirect_id}")
async def remove_redirect(
    redirect_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(Redirect, redirect_id)
    if row is None:
        raise not_found("Redirect")
    await db.execute(delete(Redirect).where(Redirect.id == redirect_id))
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="redirect.deleted",
        entity_type="redirect",
        entity_id=redirect_id,
        ip=client_ip(request),
        diff={"from": row.from_path, "to": row.to_url},
    )
    return ok({"removed": True}, request)


# ---- 404 monitoring ----


@router.get("/not-found")
async def list_not_found(
    request: Request,
    resolved: bool = False,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    query = select(NotFoundHit).where(
        NotFoundHit.resolved_at.is_not(None) if resolved else NotFoundHit.resolved_at.is_(None)
    )
    total = (await db.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (
        (
            await db.execute(
                query.order_by(NotFoundHit.hits.desc(), NotFoundHit.last_seen_at.desc())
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
                "path": r.path,
                "hits": r.hits,
                "last_referrer": r.last_referrer,
                "first_seen_at": r.first_seen_at,
                "last_seen_at": r.last_seen_at,
                "resolved_at": r.resolved_at,
            }
            for r in rows
        ],
        request,
        total=total,
        page=page,
        page_size=page_size,
    )


class PathBody(BaseModel):
    path: str = Field(min_length=1, max_length=300)


@router.post("/not-found/resolve")
async def resolve_not_found(
    body: PathBody,
    request: Request,
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Dismiss a path that needs no redirect (a scanner probing for /wp-admin, say).
    It comes back on its own if real visitors hit it again."""
    result = await db.execute(
        text("UPDATE not_found_hits SET resolved_at = now() WHERE path = :p AND resolved_at IS NULL"),
        {"p": body.path},
    )
    if not result.rowcount:  # type: ignore[attr-defined]
        raise not_found("Path")
    return ok({"resolved": True}, request)


# ---- experiments ----


def _experiment(e: Experiment) -> dict[str, Any]:
    return {
        "id": e.id,
        "key": e.key,
        "name": e.name,
        "hypothesis": e.hypothesis,
        "status": e.status,
        "variants": e.variants,
        "started_at": e.started_at,
        "stopped_at": e.stopped_at,
        "created_at": e.created_at,
    }


def significance(control: tuple[int, int], variant: tuple[int, int]) -> dict[str, Any]:
    """Two-proportion z-test against the control, two-sided.

    Each pair is (visitors, converted). The p-value is the chance of a gap this
    large if the variants truly performed the same; below 0.05 is the usual bar.
    Under 100 visitors an arm the answer is withheld, because a z-test on a
    handful of people says nothing worth acting on.
    """
    (n1, c1), (n2, c2) = control, variant
    if min(n1, n2) < 100:
        return {"p_value": None, "significant": False, "lift_pct": None, "enough_data": False}
    p1, p2 = c1 / n1, c2 / n2
    pooled = (c1 + c2) / (n1 + n2)
    spread = math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2))
    p_value = 1.0 if spread == 0 else math.erfc(abs(p2 - p1) / spread / math.sqrt(2))
    return {
        "p_value": round(p_value, 4),
        "significant": p_value < 0.05,
        "lift_pct": round((p2 - p1) / p1 * 100, 1) if p1 else None,
        "enough_data": True,
    }


async def results_for(db: AsyncSession, experiment: Experiment) -> list[dict[str, Any]]:
    """Per variant: distinct visitors exposed, and how many of those went on to convert."""
    rows = (
        await db.execute(
            text(
                """
                WITH exposed AS (
                  SELECT visitor_id, min(props->>'variant') AS variant, min(ts) AS first_seen
                  FROM site_events
                  WHERE name = 'experiment_exposure' AND props->>'experiment' = :key
                    AND visitor_id IS NOT NULL
                  GROUP BY visitor_id
                  -- A visitor seen in two variants has no clean arm, so is left out of both.
                  HAVING count(DISTINCT props->>'variant') = 1
                )
                SELECT e.variant, count(*) AS visitors, count(c.visitor_id) AS converted
                FROM exposed e
                LEFT JOIN LATERAL (
                  SELECT s.visitor_id FROM site_events s
                  WHERE s.visitor_id = e.visitor_id AND s.name = 'experiment_conversion'
                    AND s.props->>'experiment' = :key AND s.ts >= e.first_seen
                  LIMIT 1
                ) c ON true
                GROUP BY e.variant
                """
            ),
            {"key": experiment.key},
        )
    ).all()
    seen = {r.variant: (int(r.visitors), int(r.converted)) for r in rows}
    keys = [v["key"] for v in experiment.variants]
    control = seen.get(keys[0], (0, 0))
    out: list[dict[str, Any]] = []
    for index, key in enumerate(keys):
        visitors, converted = seen.get(key, (0, 0))
        row: dict[str, Any] = {
            "variant": key,
            "is_control": index == 0,
            "visitors": visitors,
            "converted": converted,
            "rate_pct": round(converted / visitors * 100, 2) if visitors else None,
        }
        if index:
            row |= significance(control, (visitors, converted))
        out.append(row)
    return out


@router.get("/experiments")
async def list_experiments(
    request: Request, me: CurrentUser = Depends(require("site.manage")), db: AsyncSession = Depends(get_db)
) -> Any:
    rows = (await db.execute(select(Experiment).order_by(Experiment.created_at.desc()))).scalars().all()
    return ok([{**_experiment(e), "results": await results_for(db, e)} for e in rows], request)


@router.post("/experiments", status_code=201)
async def create_experiment(
    body: ExperimentBody,
    request: Request,
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = Experiment(
        tenant_id=me.tenant_id,
        key=body.key,
        name=body.name.strip(),
        hypothesis=body.hypothesis.strip(),
        variants=[v.model_dump() for v in body.variants],
        created_by=me.id,
    )
    db.add(row)
    try:
        async with db.begin_nested():
            await db.flush()
    except IntegrityError as exc:
        raise AppError(409, "EXPERIMENT_EXISTS", "An experiment already uses that key") from exc
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="experiment.created",
        entity_type="experiment",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"key": row.key, "variants": row.variants},
    )
    return ok({**_experiment(row), "results": await results_for(db, row)}, request)


@router.post("/experiments/{experiment_id}/{action}")
async def run_experiment(
    experiment_id: UUID,
    action: Literal["start", "stop"],
    request: Request,
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(Experiment, experiment_id, with_for_update=True)
    if row is None:
        raise not_found("Experiment")
    before = row.status
    if action == "start":
        if row.status == "running":
            raise AppError(409, "ALREADY_RUNNING", "This experiment is already running")
        row.status, row.stopped_at = "running", None
        row.started_at = row.started_at or datetime.now(UTC)
    else:
        if row.status != "running":
            raise AppError(409, "NOT_RUNNING", "This experiment is not running")
        row.status, row.stopped_at = "stopped", datetime.now(UTC)
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action=f"experiment.{action}",
        entity_type="experiment",
        entity_id=row.id,
        ip=client_ip(request),
        diff={"status": {"from": before, "to": row.status}},
    )
    return ok({**_experiment(row), "results": await results_for(db, row)}, request)


@router.delete("/experiments/{experiment_id}")
async def remove_experiment(
    experiment_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("site.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await db.get(Experiment, experiment_id)
    if row is None:
        raise not_found("Experiment")
    if row.status == "running":
        raise AppError(409, "STILL_RUNNING", "Stop the experiment before deleting it")
    await db.execute(delete(Experiment).where(Experiment.id == experiment_id))
    await audit_log.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="experiment.deleted",
        entity_type="experiment",
        entity_id=experiment_id,
        ip=client_ip(request),
        diff={"key": row.key},
    )
    return ok({"removed": True}, request)
