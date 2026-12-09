"""Endpoints the public website calls. No session, so every one is rate limited.

Writes that need nothing back (inquiries, consent, events) run as the insert-only
database role. The teaser has to read its own result, so it runs as the app role
inside the default tenant.
"""

import asyncio
import hashlib
import json
import re
import time
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlencode
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.responses import FileResponse, Response, StreamingResponse
from playwright.async_api import async_playwright
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as upsert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import (
    ConsentLog,
    EmailMessage,
    Evidence,
    Experiment,
    Inquiry,
    LeadAudit,
    NotFoundHit,
    Redirect,
    SiteEvent,
    Upload,
)
from app.db.session import SessionFactory, reset_role, set_context, use_public_role
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit_log
from app.modules.audits import services as audits
from app.modules.audits.handlers import evidence_path
from app.modules.compliance.services import suppress
from app.modules.email import services as email
from app.modules.inquiries.routes import SLA_MINUTES
from app.shared import bot, limits, rate_limit, scan
from app.shared.deps import client_ip, default_tenant_id, get_db, ok
from app.shared.security import constant_time_equal, mask_email

router = APIRouter(prefix="/public", tags=["public"])

# Throwaway inbox providers (FR-WEB-033). A short list catches most of the abuse.
DISPOSABLE_DOMAINS = {
    "mailinator.com",
    "guerrillamail.com",
    "10minutemail.com",
    "tempmail.com",
    "yopmail.com",
    "trashmail.com",
    "sharklasers.com",
    "getnada.com",
    "temp-mail.org",
    "dispostable.com",
}
UTM_KEYS = (
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "referrer",
    "landing_page",
)
PROP_KEYS = ("experiment", "variant", "query", "value")
Niche = Literal["dental", "home_services", "gym", "retail", "other"]
STREAM_SECONDS = 90


def clean_utm(raw: dict[str, Any] | None) -> dict[str, str]:
    return {k: str(v)[:200] for k, v in (raw or {}).items() if k in UTM_KEYS and v}


def _work_email(value: str) -> str:
    if value.rsplit("@", 1)[-1].lower() in DISPOSABLE_DOMAINS:
        raise ValueError("Please use your work email address")
    return value.lower()


class InquiryBody(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    niche: str | None = Field(default=None, max_length=80)
    url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=4000)
    consent: bool
    utm: dict[str, Any] | None = None
    source: Literal["contact_form", "roi_calculator", "service_page", "industry_page", "page"] = (
        "contact_form"
    )
    page_path: str | None = Field(default=None, max_length=300)
    attachment_ids: list[UUID] = Field(default_factory=list, max_length=3)
    form_token: str = Field(default="", max_length=120)
    # Honeypot: hidden from people, irresistible to bots.
    company_website: str = Field(default="", max_length=200)

    _email = field_validator("email")(_work_email)


class TeaserBody(BaseModel):
    url: str = Field(min_length=3, max_length=500)
    niche: Niche | None = None
    form_token: str = Field(default="", max_length=120)
    company_website: str = Field(default="", max_length=200)


class UnlockBody(BaseModel):
    email: EmailStr
    name: str = Field(default="", max_length=120)
    consent: bool
    utm: dict[str, Any] | None = None
    form_token: str = Field(default="", max_length=120)

    _email = field_validator("email")(_work_email)


class UnsubscribeBody(BaseModel):
    email: EmailStr


class ConsentBody(BaseModel):
    visitor_id: str = Field(min_length=8, max_length=64)
    choices: dict[Literal["analytics", "marketing"], bool]
    region: str | None = Field(default=None, max_length=8)
    policy: Literal["opt_in", "opt_out", "notice"] | None = None
    gpc: bool | None = None


class EventBody(BaseModel):
    name: Literal[
        "page_view",
        "teaser_started",
        "teaser_completed",
        "teaser_unlocked",
        "calculator_used",
        "inquiry_submitted",
        "cta_clicked",
        "experiment_exposure",
        "experiment_conversion",
        "search_used",
        "pdf_downloaded",
    ]
    path: str = Field(default="", max_length=300)
    utm: dict[str, Any] | None = None
    # Sent only when the visitor allowed analytics. It lets steps be joined into a funnel.
    visitor_id: str | None = Field(default=None, min_length=8, max_length=64)
    props: dict[str, Any] | None = None


class NotFoundBody(BaseModel):
    path: str = Field(min_length=1, max_length=300)
    referrer: str | None = Field(default=None, max_length=500)


def _require_consent(consent: bool) -> None:
    if not consent:
        raise AppError(
            422,
            "CONSENT_REQUIRED",
            "Please agree so we can reply to you",
            [{"field": "consent", "message": "Consent is required"}],
        )


# ---- facts the site shows ----


@router.get("/stats")
async def stats(request: Request, response: Response, db: AsyncSession = Depends(get_db)) -> Any:
    """Real figures for the site's trust panel. Nothing here is an estimate."""
    await rate_limit.hit(f"stats:{client_ip(request)}", 600)
    await default_tenant_id(db)
    completed = (
        await db.execute(select(func.count()).select_from(LeadAudit).where(LeadAudit.status == "completed"))
    ).scalar_one()
    response.headers["Cache-Control"] = "public, max-age=300"
    return ok({"audits_completed": completed, **audits.rule_pack_summary()}, request)


@router.get("/experiments")
async def running_experiments(
    request: Request, response: Response, db: AsyncSession = Depends(get_db)
) -> Any:
    await rate_limit.hit(f"site-config:{client_ip(request)}", 1200)
    await default_tenant_id(db)
    rows = (await db.execute(select(Experiment).where(Experiment.status == "running"))).scalars().all()
    response.headers["Cache-Control"] = "public, max-age=60"
    return ok([{"key": r.key, "variants": r.variants} for r in rows], request)


@router.get("/redirects")
async def active_redirects(request: Request, response: Response, db: AsyncSession = Depends(get_db)) -> Any:
    await rate_limit.hit(f"site-config:{client_ip(request)}", 1200)
    await default_tenant_id(db)
    rows = (await db.execute(select(Redirect).where(Redirect.active.is_(True)))).scalars().all()
    response.headers["Cache-Control"] = "public, max-age=60"
    return ok([{"from_path": r.from_path, "to": r.to_url, "status": r.status} for r in rows], request)


@router.post("/not-found", status_code=201)
async def report_not_found(body: NotFoundBody, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    """Count a 404 so broken links can be found and redirected (FR-WEB-012)."""
    await rate_limit.hit(f"not-found:{client_ip(request)}", 300)
    tenant_id = await default_tenant_id(db)
    path = body.path.split("?")[0].split("#")[0][:300]
    if not path.startswith("/"):
        raise AppError(422, "VALIDATION_ERROR", "Path must start with /")
    statement = upsert(NotFoundHit).values(tenant_id=tenant_id, path=path, last_referrer=body.referrer)
    await db.execute(
        statement.on_conflict_do_update(
            index_elements=["tenant_id", "path"],
            set_={
                "hits": NotFoundHit.hits + 1,
                "last_seen_at": func.now(),
                "last_referrer": func.coalesce(statement.excluded.last_referrer, NotFoundHit.last_referrer),
                "resolved_at": None,
            },
        )
    )
    return ok({"recorded": True}, request)


# ---- forms ----


@router.get("/form-token")
async def form_token(request: Request) -> Any:
    await rate_limit.hit(f"form-token:{client_ip(request)}", 600)
    settings = get_settings()
    return ok(
        {
            "token": bot.issue(),
            "min_seconds": settings.form_min_seconds,
            "expires_in": settings.form_token_ttl_seconds,
        },
        request,
    )


@router.post("/uploads", status_code=201)
async def upload(
    request: Request,
    file: UploadFile = File(...),
    form_token: str = Form(""),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Take one attachment for an inquiry. It is scanned before it is kept (FR-WEB-033)."""
    settings = get_settings()
    ip = client_ip(request)
    await rate_limit.hit(f"upload:{ip}", settings.uploads_per_ip_per_hour)
    bot.require_human(form_token, request)
    data = await file.read(settings.upload_max_bytes + 1)
    if len(data) > settings.upload_max_bytes:
        raise AppError(
            413, "FILE_TOO_LARGE", f"Files can be up to {settings.upload_max_bytes // (1024 * 1024)} MB"
        )
    name = re.sub(r"[^\w .()-]", "_", Path(file.filename or "file").name)[:120] or "file"
    verdict = await scan.scan(name, data)
    if not verdict.clean:
        code = "FILE_REJECTED" if verdict.content_type else "FILE_TYPE_NOT_ALLOWED"
        raise AppError(422, code, verdict.detail, [{"field": "file", "message": verdict.detail}])

    tenant_id = await default_tenant_id(db)
    await limits.consume(db, tenant_id, "uploads_per_day")
    digest = hashlib.sha256(data).hexdigest()
    key = f"{digest[:2]}/{digest}"
    path = Path(settings.upload_dir) / key
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    row = Upload(
        tenant_id=tenant_id,
        name=name,
        size=len(data),
        content_type=verdict.content_type,
        sha256=digest,
        storage_key=key,
        scan_status="clean",
        scanners=verdict.scanners,
        ip=ip,
    )
    db.add(row)
    await db.flush()
    return ok({"id": row.id, "name": row.name, "size": row.size, "content_type": row.content_type}, request)


@router.post("/inquiries", status_code=201)
async def submit_inquiry(body: InquiryBody, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    ip = client_ip(request)
    await rate_limit.hit(f"inquiry:{ip}", get_settings().inquiry_per_ip_per_hour)
    _require_consent(body.consent)
    if body.company_website:
        # A filled honeypot gets the same answer as success, and nothing is stored.
        return ok({"received": True}, request)
    bot.require_human(body.form_token, request)

    tenant_id = await default_tenant_id(db)
    inquiry_id = uuid4()
    name = body.name.strip()
    await use_public_role(db)
    await db.execute(
        insert(Inquiry).values(
            id=inquiry_id,
            tenant_id=tenant_id,
            name=name,
            email=body.email,
            phone=(body.phone or "").strip() or None,
            niche=(body.niche or "").strip() or None,
            url=(body.url or "").strip() or None,
            notes=(body.notes or "").strip() or None,
            source=body.source,
            page_path=(body.page_path or "").strip() or None,
            utm=clean_utm(body.utm),
            consent=True,
            ip=ip,
        )
    )
    await db.execute(
        insert(ConsentLog).values(
            id=uuid4(),
            tenant_id=tenant_id,
            subject=body.email,
            purpose="inquiry_reply",
            status="granted",
            source=body.source,
            ip=ip,
        )
    )
    # Back to the app role: linking files and queueing mail need more than INSERT.
    await reset_role(db)
    attached = 0
    if body.attachment_ids:
        linked = await db.execute(
            update(Upload)
            .where(
                Upload.id.in_(body.attachment_ids), Upload.inquiry_id.is_(None), Upload.scan_status == "clean"
            )
            .values(inquiry_id=inquiry_id)
        )
        attached = int(linked.rowcount)  # type: ignore[attr-defined]
    await email.queue(
        db,
        tenant_id=tenant_id,
        to_email=body.email,
        to_name=name,
        template="inquiry_received",
        context={"name": name},
        related_type="inbound_inquiry",
        related_id=inquiry_id,
    )
    for address, recipient in await email.team_recipients(db, tenant_id):
        await email.queue(
            db,
            tenant_id=tenant_id,
            to_email=address,
            to_name=recipient,
            template="inquiry_notify",
            context={
                "name": name,
                "email_masked": mask_email(body.email),
                "source": body.source.replace("_", " "),
                "url": (body.url or "").strip(),
                "attachments": attached,
                "sla_minutes": SLA_MINUTES,
                "link": f"{get_settings().admin_origin}/inquiries?open={inquiry_id}",
            },
            related_type="inbound_inquiry",
            related_id=inquiry_id,
        )
    return ok({"received": True, "attachments": attached}, request)


# ---- the free website check ----


@router.post("/teaser", status_code=201)
async def start_teaser(body: TeaserBody, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    """Queue a free check of one URL. Budgets are per visitor and for the whole site."""
    settings = get_settings()
    ip = client_ip(request)
    if body.company_website:
        raise AppError(422, "INVALID_URL", "That does not look like a public website address")
    await rate_limit.hit(f"teaser-ip:{ip}", settings.teaser_per_ip_per_hour)
    await rate_limit.hit("teaser-global", settings.teaser_global_per_hour)
    bot.require_human(body.form_token, request)
    tenant_id = await default_tenant_id(db)
    audit = await audits.create_audit(
        db,
        tenant_id=tenant_id,
        raw_url=body.url,
        kind="teaser",
        niche=None if body.niche in (None, "other") else body.niche,
        requested_ip=ip,
    )
    return ok({"token": audit.public_token, "status": audit.status}, request)


async def _teaser(db: AsyncSession, token: str) -> LeadAudit:
    await default_tenant_id(db)
    audit = (
        await db.execute(select(LeadAudit).where(LeadAudit.public_token == token, LeadAudit.kind == "teaser"))
    ).scalar_one_or_none()
    if audit is None:
        raise not_found("Report")
    return audit


async def _screenshots(db: AsyncSession, audit: LeadAudit, token: str) -> list[str]:
    kinds = (await db.execute(select(Evidence.type).where(Evidence.audit_id == audit.id))).scalars().all()
    return [
        f"/api/v1/public/teaser/{token}/screenshot/{k.removeprefix('screenshot_')}"
        for k in sorted(kinds)
        if k.startswith("screenshot_")
    ]


@router.get("/teaser/{token}")
async def read_teaser(token: str, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    await rate_limit.hit(f"teaser-read:{client_ip(request)}", 600)
    audit = await _teaser(db, token)
    return ok(audits.teaser_view(audit, await _screenshots(db, audit, token)), request)


@router.get("/teaser/{token}/stream")
async def stream_teaser(token: str, request: Request) -> StreamingResponse:
    """Server-sent progress (FR-WEB-005). One `update` per change, then `end`.

    Each look at the database is its own short transaction: a stream lasts up
    to ninety seconds and must not hold a connection, or a snapshot, that long.
    """
    await rate_limit.hit(f"teaser-stream:{client_ip(request)}", 120)

    async def current() -> dict[str, Any]:
        async with SessionFactory() as db, db.begin():
            await set_context(db)
            audit = await _teaser(db, token)
            return audits.teaser_view(audit, await _screenshots(db, audit, token))

    first = await current()  # An unknown token answers 404 here, before any stream starts.

    async def events() -> AsyncIterator[str]:
        view, sent, started, last_ping = first, "", time.monotonic(), time.monotonic()
        while True:
            payload = json.dumps(jsonable_encoder(view), separators=(",", ":"))
            if payload != sent:
                sent = payload
                yield f"event: update\ndata: {payload}\n\n"
            if view["status"] in ("completed", "failed") or time.monotonic() - started > STREAM_SECONDS:
                yield "event: end\ndata: {}\n\n"
                return
            if time.monotonic() - last_ping > 10:
                last_ping = time.monotonic()
                yield ": ping\n\n"
            await asyncio.sleep(0.4)
            if await request.is_disconnected():
                return
            view = await current()

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        # Proxies must pass each event on at once rather than collect them.
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )


@router.get("/teaser/{token}/screenshot/{viewport}")
async def teaser_screenshot(
    token: str,
    viewport: Literal["mobile", "desktop"],
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    await rate_limit.hit(f"teaser-read:{client_ip(request)}", 600)
    audit = await _teaser(db, token)
    row = (
        (
            await db.execute(
                select(Evidence).where(
                    Evidence.audit_id == audit.id, Evidence.type == f"screenshot_{viewport}"
                )
            )
        )
        .scalars()
        .first()
    )
    if row is None or not evidence_path(row.storage_key).exists():
        raise not_found("Screenshot")
    return FileResponse(
        evidence_path(row.storage_key),
        media_type=row.content_type,
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.post("/teaser/{token}/unlock")
async def unlock_teaser(
    token: str, body: UnlockBody, request: Request, db: AsyncSession = Depends(get_db)
) -> Any:
    """The email gate: consent, then the full report, and an inquiry for the team."""
    settings = get_settings()
    ip = client_ip(request)
    await rate_limit.hit(f"inquiry:{ip}", settings.inquiry_per_ip_per_hour)
    _require_consent(body.consent)
    bot.require_human(body.form_token, request)
    audit = await _teaser(db, token)
    if audit.status != "completed":
        raise AppError(409, "NOT_READY", "The check has not finished yet")
    if audit.unlocked_at is None:
        address = body.email.lower()
        name = body.name.strip() or address.split("@")[0]
        audit.unlocked_at = datetime.now(UTC)
        db.add(
            Inquiry(
                tenant_id=audit.tenant_id,
                name=name,
                email=address,
                url=audit.final_url or audit.url,
                notes=f"Unlocked the free audit. Score {audit.score}, {len(audit.flaws)} issue(s) found.",
                source="teaser",
                utm=clean_utm(body.utm),
                consent=True,
                audit_id=audit.id,
                ip=ip,
            )
        )
        db.add(
            ConsentLog(
                tenant_id=audit.tenant_id,
                subject=address,
                purpose="audit_report",
                status="granted",
                source="teaser",
                ip=ip,
            )
        )
        leak = audit.revenue_leak
        await email.queue(
            db,
            tenant_id=audit.tenant_id,
            to_email=address,
            to_name=name,
            template="audit_report",
            context={
                "site": (audit.final_url or audit.url).split("//")[-1].strip("/"),
                "score": audit.score,
                "findings": len(audit.flaws),
                "top_finding": audit.flaws[0]["title"] if audit.flaws else "nothing serious",
                "leak": f"{leak['currency']} {leak['monthly_low']:,} and {leak['monthly_high']:,}"
                if leak
                else "",
                "link": f"{settings.site_origin}/free-audit?t={token}",
            },
            related_type="lead_audit",
            related_id=audit.id,
        )
        await audit_log.record(
            db,
            tenant_id=audit.tenant_id,
            actor_label="public website",
            action="teaser.unlocked",
            entity_type="lead_audit",
            entity_id=audit.id,
            ip=ip,
            diff={"email": mask_email(address), "score": audit.score},
        )
    return ok(audits.teaser_view(audit, await _screenshots(db, audit, token)), request)


# ---- ROI calculator PDF (FR-WEB-006) ----


@router.get("/roi.pdf")
async def roi_pdf(request: Request) -> Response:
    """Print the site's own calculator page to PDF.

    The page is the single source of the arithmetic and the wording, so the PDF
    can never disagree with what the visitor saw. Only numeric query values are
    forwarded, and the address is always this site's calculator, so the browser
    cannot be pointed anywhere else.
    """
    await rate_limit.hit(f"roi-pdf:{client_ip(request)}", 20)
    numbers = {
        key: value
        for key, value in request.query_params.items()
        if re.fullmatch(r"[A-Za-z_]{1,30}", key) and re.fullmatch(r"-?\d{1,12}(\.\d{1,4})?", value)
    }
    url = f"{get_settings().site_origin}/tools/roi-calculator?{urlencode({**numbers, 'print': '1'})}"
    try:
        async with asyncio.timeout(25), async_playwright() as pw:
            browser = await pw.chromium.launch(args=["--disable-dev-shm-usage", "--no-first-run"])
            try:
                page = await browser.new_page()
                await page.emulate_media(media="print")
                answer = await page.goto(url, wait_until="networkidle", timeout=15_000)
                if answer is None or answer.status >= 400:
                    raise RuntimeError("the calculator page did not load")
                pdf = await page.pdf(format="A4", print_background=True, prefer_css_page_size=True)
            finally:
                await browser.close()
    except Exception as exc:
        raise AppError(
            503, "PDF_UNAVAILABLE", "The PDF could not be made just now. Please try again."
        ) from exc
    return Response(
        pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="missed-revenue-estimate.pdf"',
            "Cache-Control": "no-store",
        },
    )


# ---- consent, events, opt-out ----


@router.post("/unsubscribe")
async def unsubscribe(body: UnsubscribeBody, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    """One step, no login, permanent (FR-CMP-011). Always answers the same way."""
    ip = client_ip(request)
    await rate_limit.hit(f"unsubscribe:{ip}", 20)
    tenant_id = await default_tenant_id(db)
    address = body.email.lower()
    added = await suppress(db, tenant_id=tenant_id, identifier=address, reason="unsubscribe")
    if added:
        db.add(
            ConsentLog(
                tenant_id=tenant_id,
                subject=address,
                purpose="outreach",
                status="withdrawn",
                source="unsubscribe_page",
                ip=ip,
            )
        )
        await audit_log.record(
            db,
            tenant_id=tenant_id,
            actor_label="public website",
            action="suppression.added",
            entity_type="suppression",
            ip=ip,
            diff={"identifier": mask_email(address), "reason": "unsubscribe"},
        )
    return ok({"unsubscribed": True}, request)


@router.post("/consent", status_code=201)
async def record_consent(body: ConsentBody, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    """Log each cookie-banner choice with the regime it was made under (FR-WEB-015)."""
    ip = client_ip(request)
    await rate_limit.hit(f"consent:{ip}", 60)
    tenant_id = await default_tenant_id(db)
    await use_public_role(db)
    for purpose, granted in body.choices.items():
        await db.execute(
            insert(ConsentLog).values(
                id=uuid4(),
                tenant_id=tenant_id,
                subject=f"visitor:{body.visitor_id}",
                purpose=f"cookies_{purpose}",
                status="granted" if granted else "denied",
                source="consent_banner",
                ip=None,
                region=body.region,
                policy=body.policy,
                gpc=body.gpc,
            )
        )
    return ok({"recorded": True}, request)


@router.post("/events", status_code=201)
async def record_event(body: EventBody, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    """First-party events (FR-WEB-016). The site sends them only once analytics is allowed."""
    await rate_limit.hit(f"events:{client_ip(request)}", 600)
    tenant_id = await default_tenant_id(db)
    await use_public_role(db)
    await db.execute(
        insert(SiteEvent).values(
            id=uuid4(),
            tenant_id=tenant_id,
            name=body.name,
            path=body.path or None,
            utm=clean_utm(body.utm),
            visitor_id=body.visitor_id,
            props={k: str(v)[:80] for k, v in (body.props or {}).items() if k in PROP_KEYS and v},
        )
    )
    return ok({"recorded": True}, request)


# ---- Brevo delivery webhook ----


@router.post("/webhooks/brevo/{secret}")
async def brevo_webhook(secret: str, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    """Delivery events from Brevo: update the outbox, and stop mailing anyone who
    bounced, complained or unsubscribed. The secret in the path is the only
    credential, so an unset or wrong one answers 404 like any unknown address."""
    expected = get_settings().brevo_webhook_secret
    if not expected or not constant_time_equal(secret, expected):
        raise not_found()
    try:
        payload = await request.json()
    except ValueError as exc:
        raise AppError(400, "INVALID_JSON", "Expected a JSON body") from exc
    handled = 0
    for event in payload if isinstance(payload, list) else [payload]:
        if not isinstance(event, dict):
            continue
        name = str(event.get("event", "")).lower()
        message_id = str(event.get("message-id") or event.get("messageId") or "")
        if not name or not message_id:
            continue
        # The event names a provider message, not a tenant: look it up across
        # tenants, then pin the transaction to the one it belongs to.
        await set_context(db, context="system")
        message = (
            await db.execute(
                select(EmailMessage).where(EmailMessage.provider_message_id == message_id).with_for_update()
            )
        ).scalar_one_or_none()
        if message is None:
            continue
        await set_context(db, tenant_id=message.tenant_id)
        message.events = [*message.events, {"event": name, "at": datetime.now(UTC).isoformat()}][-50:]
        if name in email.EVENT_STATUS:
            message.status = email.EVENT_STATUS[name]
            if event.get("reason"):
                message.error = str(event["reason"])[:300]
        reason = email.EVENT_SUPPRESSES.get(name)
        if reason and await suppress(
            db, tenant_id=message.tenant_id, identifier=message.to_email, reason=reason
        ):
            await audit_log.record(
                db,
                tenant_id=message.tenant_id,
                actor_label="brevo webhook",
                action="suppression.added",
                entity_type="suppression",
                diff={"identifier": mask_email(message.to_email), "reason": reason},
            )
        handled += 1
    return ok({"handled": handled}, request)
