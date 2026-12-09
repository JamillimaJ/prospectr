"""Create audits and shape them for the admin app and the public teaser."""

from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Evidence, LeadAudit
from app.error.app_error import AppError
from app.modules.audits.engine import packs
from app.modules.audits.engine.runner import leak_for
from app.modules.jobs import services as jobs
from app.shared import limits
from app.shared.security import new_token
from app.shared.ssrf import BlockedTarget, assert_public_url, normalize_url

# What a visitor sees before giving an email (FR-WEB-005: basic results, then the gate).
TEASER_PREVIEW_FINDINGS = 2
_PUBLIC_FLAW_KEYS = ("rule_id", "severity", "category", "title", "detail", "recommendation")


async def create_audit(
    db: AsyncSession,
    *,
    tenant_id: UUID,
    raw_url: str,
    kind: str,
    niche: str | None = None,
    inputs: dict[str, Any] | None = None,
    created_by: UUID | None = None,
    requested_ip: str | None = None,
) -> LeadAudit:
    try:
        url = normalize_url(raw_url)
        await assert_public_url(url)
    except BlockedTarget as exc:
        raise AppError(422, "INVALID_URL", str(exc), [{"field": "url", "message": str(exc)}]) from exc
    await limits.assert_active(db, tenant_id)
    await limits.consume(db, tenant_id, "audits_per_day" if kind == "deep" else "teasers_per_day")

    audit = LeadAudit(
        tenant_id=tenant_id,
        kind=kind,
        url=url,
        niche=(niche or "").strip()[:80] or None,
        inputs=inputs or {},
        created_by=created_by,
        requested_ip=requested_ip,
        # 32 random bytes: the token is the only thing guarding a public result page.
        public_token=new_token() if kind == "teaser" else None,
    )
    db.add(audit)
    await db.flush()
    job = await jobs.enqueue(
        db,
        tenant_id=tenant_id,
        job_type="audit.run",
        payload={"audit_id": str(audit.id)},
        created_by=created_by,
        max_attempts=2,
    )
    audit.job_id = job.id
    return audit


def set_inputs(audit: LeadAudit, inputs: dict[str, Any]) -> None:
    """Replace assumed figures with the business's own and recompute the range."""
    audit.inputs = inputs
    if audit.status == "completed":
        audit.revenue_leak = leak_for(audit.flaws, audit.niche, inputs)


def summary(audit: LeadAudit) -> dict[str, Any]:
    counts: dict[str, int] = {}
    for flaw in audit.flaws:
        counts[flaw["severity"]] = counts.get(flaw["severity"], 0) + 1
    return {
        "id": audit.id,
        "kind": audit.kind,
        "url": audit.url,
        "final_url": audit.final_url,
        "niche": audit.niche,
        "status": audit.status,
        "score": audit.score,
        "flaw_counts": counts,
        "created_at": audit.created_at,
        "run_at": audit.run_at,
    }


async def detail(db: AsyncSession, audit: LeadAudit) -> dict[str, Any]:
    evidence = (await db.execute(select(Evidence).where(Evidence.audit_id == audit.id))).scalars().all()
    return {
        **summary(audit),
        "progress": audit.progress,
        "flaws": audit.flaws,
        "stack": audit.stack,
        "metrics": audit.metrics,
        "pages": audit.pages,
        "rule_version": audit.rule_version,
        "rule_packs": audit.rule_packs,
        "inputs": audit.inputs,
        "revenue_leak": audit.revenue_leak,
        "error": audit.error,
        "resumed_stages": sorted(audit.checkpoint),
        "evidence": [
            {
                "id": e.id,
                "type": e.type,
                "sha256": e.sha256,
                "content_type": e.content_type,
                "meta": e.meta,
                "captured_at": e.captured_at,
                "url": f"/api/v1/audits/{audit.id}/evidence/{e.id}",
            }
            for e in evidence
        ],
    }


def teaser_view(audit: LeadAudit, screenshots: list[str]) -> dict[str, Any]:
    """The public result. Findings beyond the preview stay hidden until unlocked."""
    unlocked = audit.unlocked_at is not None
    flaws = audit.flaws if unlocked else audit.flaws[:TEASER_PREVIEW_FINDINGS]
    public_flaws = [{k: f.get(k, "") for k in _PUBLIC_FLAW_KEYS} for f in flaws]
    mobile = audit.metrics.get("mobile", {}) if audit.status == "completed" else {}
    leak: dict[str, Any] | None = None
    if audit.revenue_leak:
        leak = (
            {
                k: audit.revenue_leak[k]
                for k in ("currency", "monthly_low", "monthly_high", "assumptions", "basis")
            }
            if unlocked
            else {"locked": True}
        )
    error = None
    if audit.status == "failed":
        blocked = audit.metrics.get("robots_blocked")
        error = audit.error if blocked else "We could not finish this check. Please try again."
    return {
        "status": audit.status,
        "url": audit.url,
        "final_url": audit.final_url,
        "progress": audit.progress,
        "score": audit.score,
        "total_flaws": len(audit.flaws),
        "flaws": public_flaws,
        "unlocked": unlocked,
        "stack": audit.stack if unlocked else [],
        "vitals": {"lcp_ms": mobile.get("lcp_ms"), "cls": mobile.get("cls"), "inp_ms": mobile.get("inp_ms")},
        "vitals_profile": mobile.get("profile"),
        "revenue_leak": leak,
        "niche": audit.niche,
        "rule_packs": audit.rule_packs,
        "screenshots": screenshots,
        "rule_version": audit.rule_version,
        "error": error,
    }


def rule_pack_summary() -> dict[str, Any]:
    all_packs = packs.all_packs()
    return {
        "rule_packs": [
            {"key": p.key, "name": p.name, "version": p.version, "rules": len(p.rules), "niches": p.niches}
            for p in all_packs
        ],
        "checks_in_rule_pack": sum(len(p.rules) for p in all_packs),
        "rule_version": packs.version_label(list(all_packs)),
    }
