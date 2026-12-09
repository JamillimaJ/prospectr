"""Job handler that runs an audit and stores its findings and evidence."""

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert

from app.config.settings import get_settings
from app.db.models import AuditPage, Evidence, Job, LeadAudit, Proxy
from app.db.session import transaction
from app.modules.audits.engine import browser
from app.modules.audits.engine.runner import AuditResult, Checkpoint, RobotsDisallowed, run_audit
from app.modules.jobs.services import handler
from app.modules.proxies import services as proxies

STEPS = ["reachability", "security", "content", "screenshots"]
ROBOTS_MESSAGE = "This site's robots.txt asks automated visitors to stay out, so the audit stopped."
_EXTENSIONS = {"image/jpeg": "jpg", "application/json": "json", "text/html": "html"}


def store_evidence(data: bytes, content_type: str = "image/jpeg") -> tuple[str, str]:
    """Write to the content-addressed store. Returns (storage key, sha256)."""
    digest = hashlib.sha256(data).hexdigest()
    key = f"{digest[:2]}/{digest}.{_EXTENSIONS[content_type]}"
    path = Path(get_settings().evidence_dir) / key
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return key, digest


def evidence_path(storage_key: str) -> Path:
    return Path(get_settings().evidence_dir) / storage_key


class DbCheckpoint(Checkpoint):
    """Saves each finished stage and each crawled page as it happens (FR-FOR-022).

    The home page's HTML goes to the evidence store rather than into the row,
    and the row keeps its key: the checkpoint stays small and the snapshot is
    proof of what the audit read.
    """

    def __init__(
        self, tenant_id: UUID, audit_id: UUID, stages: dict[str, Any], pages: dict[str, Any]
    ) -> None:
        super().__init__(stages=stages, pages=pages)
        self.tenant_id, self.audit_id = tenant_id, audit_id

    @classmethod
    async def load(cls, tenant_id: UUID, audit_id: UUID, stored: dict[str, Any]) -> "DbCheckpoint":
        stages = dict(stored)
        fetch = stages.get("fetch")
        if fetch is not None:
            path = evidence_path(fetch.get("html_key", ""))
            if fetch.get("html_key") and path.exists():
                stages["fetch"] = {**fetch, "html": path.read_text(encoding="utf-8")}
            else:
                # The snapshot is gone, so that stage has to run again.
                del stages["fetch"]
        async with transaction(tenant_id=tenant_id) as db:
            rows = (await db.execute(select(AuditPage).where(AuditPage.audit_id == audit_id))).scalars().all()
        pages = {r.url: {"url": r.url, "status": r.status, "ms": r.ms, **r.facts} for r in rows}
        return cls(tenant_id, audit_id, stages, pages)

    async def save(self, stage: str, data: Any) -> None:
        await super().save(stage, data)
        stored = data
        if stage == "fetch":
            key, _ = store_evidence(data["html"].encode("utf-8"), "text/html")
            stored = {k: v for k, v in data.items() if k != "html"} | {"html_key": key}
        async with transaction(tenant_id=self.tenant_id) as db:
            audit = await db.get(LeadAudit, self.audit_id, with_for_update=True)
            if audit is not None:
                audit.checkpoint = {**audit.checkpoint, stage: stored}

    async def save_page(self, url: str, data: dict[str, Any]) -> None:
        await super().save_page(url, data)
        facts = {k: v for k, v in data.items() if k not in ("url", "status", "ms")}
        async with transaction(tenant_id=self.tenant_id) as db:
            await db.execute(
                insert(AuditPage)
                .values(
                    tenant_id=self.tenant_id,
                    audit_id=self.audit_id,
                    url=url,
                    status=data["status"],
                    ms=data["ms"],
                    facts=facts,
                )
                .on_conflict_do_nothing(index_elements=["audit_id", "url"])
            )


async def _run_with_failover(
    tenant_id: UUID, audit: dict[str, Any], checkpoint: Checkpoint, progress: Any
) -> tuple[AuditResult, str | None]:
    """Run the audit through the proxy pool, falling back proxy by proxy and then to a direct connection."""
    async with transaction(tenant_id=tenant_id) as db:
        pool = await proxies.candidates(db)
    used: str | None = None
    result: AuditResult | None = None
    for proxy_id, settings in [*pool[:2], (None, None)]:
        result = await run_audit(
            audit["url"],
            deep=audit["deep"],
            niche=audit["niche"],
            inputs=audit["inputs"],
            progress=progress,
            checkpoint=checkpoint,
            proxy=settings,
        )
        if proxy_id is None:
            break
        loaded = any(c.navigated for c in result.captures)
        async with transaction(tenant_id=tenant_id) as db:
            row = await db.get(Proxy, proxy_id)
            if row is not None:
                row.last_used_at = datetime.now(UTC)
                proxies.record(
                    row, ok=loaded, error=None if loaded else "the audit browser could not load a page"
                )
        # A site the direct checks reached but the browser could not load through
        # this proxy points at the proxy, so the next route gets a turn.
        if loaded or not result.reachable:
            used = settings["server"] if settings else None
            break
    assert result is not None
    return result, used


def _trace_document(result: AuditResult) -> bytes:
    """The HTTP trace kept as evidence: the redirect chain plus every request each browser pass made."""
    return json.dumps(
        {
            "fetch": result.metrics.get("redirect_chain", []),
            "pages": result.pages,
            **{cap.viewport: cap.trace for cap in result.captures},
        },
        separators=(",", ":"),
    ).encode("utf-8")


@handler("audit.run", timeout=240)
async def run_audit_job(job: Job) -> None:
    audit_id = UUID(job.payload["audit_id"])
    tenant_id = job.tenant_id

    async with transaction(tenant_id=tenant_id) as db:
        audit = await db.get(LeadAudit, audit_id)
        if audit is None:
            return
        spec = {"url": audit.url, "deep": audit.kind == "deep", "niche": audit.niche, "inputs": audit.inputs}
        stored_checkpoint = audit.checkpoint
        audit.status = "running"
        audit.run_at = audit.run_at or datetime.now(UTC)
        audit.progress = [{"step": s, "status": "pending"} for s in STEPS]

    state = dict.fromkeys(STEPS, "pending")

    async def progress(step: str, status: str) -> None:
        # Each update commits on its own so the person watching sees it at once.
        state[step] = status
        async with transaction(tenant_id=tenant_id) as db:
            await db.execute(
                update(LeadAudit)
                .where(LeadAudit.id == audit_id)
                .values(progress=[{"step": s, "status": state[s]} for s in STEPS])
            )

    checkpoint = await DbCheckpoint.load(tenant_id, audit_id, stored_checkpoint)
    try:
        result, proxy_used = await _run_with_failover(tenant_id, spec, checkpoint, progress)
    except RobotsDisallowed:
        # Not a fault and not worth a retry: the site said no, and that is the answer.
        async with transaction(tenant_id=tenant_id) as db:
            await db.execute(
                update(LeadAudit)
                .where(LeadAudit.id == audit_id)
                .values(status="failed", error=ROBOTS_MESSAGE, metrics={"robots_blocked": True})
            )
        return
    except Exception as exc:
        async with transaction(tenant_id=tenant_id) as db:
            await db.execute(
                update(LeadAudit)
                .where(LeadAudit.id == audit_id)
                .values(status="failed", error=f"{type(exc).__name__}: {exc}"[:500])
            )
        raise

    if proxy_used:
        result.metrics["proxy"] = proxy_used
    async with transaction(tenant_id=tenant_id) as db:
        # A retried job stores its evidence again, so clear what an earlier attempt left.
        await db.execute(delete(Evidence).where(Evidence.audit_id == audit_id))
        for cap in result.captures:
            key, digest = store_evidence(cap.screenshot)
            db.add(
                Evidence(
                    tenant_id=tenant_id,
                    audit_id=audit_id,
                    type=f"screenshot_{cap.viewport}",
                    storage_key=key,
                    sha256=digest,
                    content_type="image/jpeg",
                    meta={"width": cap.width, "height": cap.height},
                )
            )
        documents = [("http_trace", _trace_document(result), "application/json")]
        if result.home_html:
            documents.append(("html_snapshot", result.home_html.encode("utf-8"), "text/html"))
        for kind, data, content_type in documents:
            key, digest = store_evidence(data, content_type)
            db.add(
                Evidence(
                    tenant_id=tenant_id,
                    audit_id=audit_id,
                    type=kind,
                    storage_key=key,
                    sha256=digest,
                    content_type=content_type,
                    meta={"bytes": len(data), "profile": browser.PROFILE if kind == "http_trace" else None},
                )
            )
        await db.execute(
            update(LeadAudit)
            .where(LeadAudit.id == audit_id)
            .values(
                status="completed",
                final_url=result.final_url,
                score=result.score,
                flaws=result.findings_json(),
                stack=result.stack,
                metrics=result.metrics,
                pages=result.pages,
                rule_version=result.rule_version,
                rule_packs=result.rule_packs,
                revenue_leak=result.revenue_leak,
                progress=[{"step": s, "status": "done"} for s in STEPS],
                error=None,
            )
        )
