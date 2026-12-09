"""Ad-spend detector (FR-DSC-007): does this business pay for Google Ads, Meta ads or Local Services?

Every answer is a pattern found in the page's own source, or in the Google Tag
Manager container the page loads, and each match is kept as a signal with the
text that triggered it. Nothing is inferred: no signal means "not detected",
which is weaker than "does not advertise", and the result says so.

The Local Services badge lives on Google's results page, which is not ours to
crawl. What can be seen from the site is whether the business displays the
Google Guaranteed or Google Screened mark, and that is what is reported.
"""

import re
from datetime import UTC, datetime
from typing import Any
from urllib import robotparser
from urllib.parse import urljoin, urlsplit
from uuid import UUID

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import AdCheck, Job
from app.db.session import transaction
from app.error.app_error import AppError
from app.modules.jobs import services as jobs
from app.shared import limits, politeness
from app.shared.ssrf import BlockedTarget, assert_public_url, guarded_client, normalize_url

MAX_BYTES = 1_500_000
MAX_REDIRECTS = 5

# (signal id, what it proves, pattern). Order is the order signals are reported in.
PATTERNS: dict[str, list[tuple[str, str, re.Pattern[str]]]] = {
    "google_ads": [
        ("ads-conversion-id", "A Google Ads account ID is configured", re.compile(r"\bAW-\d{8,12}\b")),
        (
            "ads-conversion-script",
            "The Google Ads conversion script is loaded",
            re.compile(r"googleadservices\.com/pagead/conversion", re.I),
        ),
        (
            "ads-remarketing",
            "Google Ads remarketing is loaded",
            re.compile(r"googleads\.g\.doubleclick\.net/pagead/viewthroughconversion", re.I),
        ),
        (
            "ads-legacy-conversion",
            "A legacy Google Ads conversion snippet",
            re.compile(r"google_conversion_id\s*="),
        ),
        (
            "ads-gclid-handling",
            "The page handles Google Ads click IDs",
            re.compile(r"\b_gcl_aw\b|[?&]gclid="),
        ),
    ],
    "meta_pixel": [
        (
            "pixel-script",
            "The Meta Pixel script is loaded",
            re.compile(r"connect\.facebook\.net/[\w-]+/fbevents\.js", re.I),
        ),
        (
            "pixel-init",
            "A Meta Pixel is initialised",
            re.compile(r"""fbq\(\s*['"]init['"]\s*,\s*['"]\d{6,20}['"]"""),
        ),
        (
            "pixel-noscript",
            "The Meta Pixel fallback image",
            re.compile(r"facebook\.com/tr\?[^\"'\s>]*\bid=\d{6,20}", re.I),
        ),
    ],
    "local_services_badge": [
        (
            "lsa-guaranteed",
            "The site shows the Google Guaranteed mark",
            re.compile(r"google[\s_-]*guaranteed?", re.I),
        ),
        (
            "lsa-screened",
            "The site shows the Google Screened mark",
            re.compile(r"google[\s_-]*screened", re.I),
        ),
        (
            "lsa-link",
            "The site links to its Local Services profile",
            re.compile(r"google\.com/localservices/", re.I),
        ),
    ],
}
_GTM = re.compile(r"\bGTM-[A-Z0-9]{4,10}\b")


def _snippet(text: str, match: re.Match[str]) -> str:
    start, end = max(match.start() - 40, 0), min(match.end() + 40, len(text))
    return " ".join(text[start:end].split())[:200]


def detect(source: str, where: str) -> list[dict[str, str]]:
    """Every pattern that matches, once each, with the text around the match."""
    signals: list[dict[str, str]] = []
    for network, patterns in PATTERNS.items():
        for signal_id, meaning, pattern in patterns:
            match = pattern.search(source)
            if match:
                signals.append(
                    {
                        "network": network,
                        "id": signal_id,
                        "meaning": meaning,
                        "found_in": where,
                        "evidence": _snippet(source, match),
                    }
                )
    return signals


def summarise(signals: list[dict[str, str]]) -> dict[str, bool]:
    found = {s["network"] for s in signals}
    return {network: network in found for network in PATTERNS}


async def _get(client: httpx.AsyncClient, url: str) -> tuple[str, str]:
    """Fetch a page, walking redirects one validated hop at a time. Returns (final url, body)."""
    for _ in range(MAX_REDIRECTS + 1):
        await politeness.wait_turn(urlsplit(url).hostname or "")
        async with client.stream("GET", url) as response:
            if response.is_redirect and response.headers.get("location"):
                url = urljoin(url, response.headers["location"])
                await assert_public_url(url)
                continue
            response.raise_for_status()
            chunks, size = [], 0
            async for chunk in response.aiter_bytes():
                chunks.append(chunk)
                size += len(chunk)
                if size >= MAX_BYTES:
                    break
            return url, b"".join(chunks)[:MAX_BYTES].decode(response.encoding or "utf-8", "replace")
    raise BlockedTarget("Too many redirects")


async def _allowed(client: httpx.AsyncClient, url: str, agent: str) -> bool:
    robots = robotparser.RobotFileParser()
    try:
        response = await client.get(urljoin(url, "/robots.txt"))
    except (httpx.HTTPError, BlockedTarget):
        return True
    if response.status_code >= 400:
        return True
    robots.parse(response.text.splitlines())
    return robots.can_fetch(agent, url)


async def inspect(url: str, client: httpx.AsyncClient | None = None) -> dict[str, Any]:
    """Run the detector against one address. `client` is injected by tests."""
    agent = get_settings().audit_user_agent
    own = client is None
    client = client or guarded_client(agent)
    try:
        if not await _allowed(client, url, agent):
            raise BlockedTarget("This site's robots.txt asks automated visitors to stay out")
        final_url, html = await _get(client, url)
        signals = detect(html, "page source")
        # Most small sites load their ad tags through Tag Manager, so the page alone
        # shows nothing. The container is public JavaScript; read it too.
        containers = sorted(set(_GTM.findall(html)))[:3]
        for container in containers:
            try:
                _, script = await _get(client, f"https://www.googletagmanager.com/gtm.js?id={container}")
            except (httpx.HTTPError, BlockedTarget):
                continue
            seen = {s["id"] for s in signals}
            signals += [
                s for s in detect(script, f"Tag Manager container {container}") if s["id"] not in seen
            ]
    finally:
        if own:
            await client.aclose()
    return {"final_url": final_url, "signals": signals, "containers": containers, **summarise(signals)}


async def create(db: AsyncSession, *, tenant_id: UUID, raw_url: str, created_by: UUID | None) -> AdCheck:
    try:
        url = normalize_url(raw_url)
        await assert_public_url(url)
    except BlockedTarget as exc:
        raise AppError(422, "INVALID_URL", str(exc), [{"field": "url", "message": str(exc)}]) from exc
    await limits.assert_active(db, tenant_id)
    await limits.consume(db, tenant_id, "ad_checks_per_day")
    row = AdCheck(tenant_id=tenant_id, url=url, domain=urlsplit(url).hostname or "", created_by=created_by)
    db.add(row)
    await db.flush()
    job = await jobs.enqueue(
        db,
        tenant_id=tenant_id,
        job_type="ads.check",
        payload={"check_id": str(row.id)},
        created_by=created_by,
        max_attempts=2,
    )
    row.job_id = job.id
    return row


@jobs.handler("ads.check", timeout=90)
async def check_job(job: Job) -> None:
    check_id = UUID(job.payload["check_id"])
    async with transaction(tenant_id=job.tenant_id) as db:
        row = await db.get(AdCheck, check_id)
        if row is None:
            return
        url, row.status = row.url, "running"
    try:
        found = await inspect(url)
    except (httpx.HTTPError, BlockedTarget) as exc:
        # The site's answer, not a fault of ours: record it and do not retry.
        async with transaction(tenant_id=job.tenant_id) as db:
            row = await db.get(AdCheck, check_id)
            if row is not None:
                row.status, row.error = "failed", f"{type(exc).__name__}: {exc}"[:300]
                row.checked_at = datetime.now(UTC)
        return
    async with transaction(tenant_id=job.tenant_id) as db:
        row = await db.get(AdCheck, check_id)
        if row is not None:
            row.status, row.error, row.checked_at = "completed", None, datetime.now(UTC)
            row.google_ads, row.meta_pixel = found["google_ads"], found["meta_pixel"]
            row.local_services_badge = found["local_services_badge"]
            row.signals = found["signals"]


def out(row: AdCheck) -> dict[str, Any]:
    return {
        "id": row.id,
        "url": row.url,
        "domain": row.domain,
        "status": row.status,
        "google_ads": row.google_ads,
        "meta_pixel": row.meta_pixel,
        "local_services_badge": row.local_services_badge,
        "signals": row.signals,
        "error": row.error,
        "created_at": row.created_at,
        "checked_at": row.checked_at,
    }
