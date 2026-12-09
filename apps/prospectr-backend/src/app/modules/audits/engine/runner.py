"""The deterministic audit (module 6). No model is involved anywhere in this file.

The run has two halves. The first measures: it fetches, handshakes, crawls and
drives a browser, and writes what it saw into a flat dictionary of facts. The
second judges: the rule packs are evaluated against those facts and nothing
else. A finding therefore always names the rule that produced it and carries the
measurements it rests on (FR-CMPL-005), and the score is plain arithmetic over
the findings.

Measuring is resumable (FR-FOR-022). Each stage hands its result to a
checkpoint, and each crawled page is saved on its own, so a run that dies half
way picks up where it stopped instead of asking the site for the same pages
again.
"""

import asyncio
import re
import ssl
import time
from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any
from urllib import robotparser
from urllib.parse import urljoin, urlsplit

import httpx

from app.config.settings import get_settings
from app.modules.audits.engine import browser, leak, packs
from app.modules.audits.engine.html_facts import HtmlFacts, fingerprint, parse_html
from app.shared import politeness
from app.shared.ssrf import BlockedTarget, guarded_client, resolve_public

MAX_REDIRECTS = 8
MAX_BODY = 2_000_000
MAX_PAGE_BODY = 400_000
SEVERITY_WEIGHT = {"critical": 25, "high": 15, "medium": 8, "low": 3}
KEY_PAGE_HINTS = (
    "contact",
    "about",
    "service",
    "book",
    "appointment",
    "pricing",
    "schedule",
    "patient",
    "area",
)
BOOKING_HINTS = ("book", "appointment", "schedule", "reserve")
LOCAL_SCHEMA_TYPES = {
    "LocalBusiness",
    "Dentist",
    "Plumber",
    "HVACBusiness",
    "Restaurant",
    "AutoRepair",
    "RealEstateAgent",
    "HealthClub",
    "Store",
    "LegalService",
    "MedicalBusiness",
    "ProfessionalService",
    "Organization",
}
# Pages read beyond the home page. The free check stays small to finish in time.
PAGES_DEEP, PAGES_TEASER = 9, 3
# Seconds kept back for the browser when the crawl is deciding whether to go on.
BROWSER_RESERVE_DEEP, BROWSER_RESERVE_TEASER = 60.0, 15.0

Progress = Callable[[str, str], Awaitable[None]]
ClientFactory = Callable[[], AbstractAsyncContextManager[httpx.AsyncClient]]
Capturer = Callable[..., Awaitable[list[browser.Capture]]]
Waiter = Callable[[str], Awaitable[None]]


class RobotsDisallowed(Exception):
    """The site's robots.txt asks automated visitors to stay out (FR-CMPL-004)."""


@dataclass
class Finding:
    rule_id: str
    severity: str  # critical | high | medium | low
    category: str  # availability | security | performance | mobile | seo | conversion
    title: str
    detail: str
    recommendation: str = ""
    pack: str = ""
    evidence: dict[str, Any] = field(default_factory=dict)
    # Share of enquiries this issue plausibly costs, [cautious, hopeful], from its rule.
    leak: list[float] | None = None


@dataclass
class Checkpoint:
    """What a run has already done. This one lives in memory; the job handler
    supplies one backed by the database."""

    stages: dict[str, Any] = field(default_factory=dict)
    pages: dict[str, dict[str, Any]] = field(default_factory=dict)

    async def save(self, stage: str, data: Any) -> None:
        self.stages[stage] = data

    async def save_page(self, url: str, data: dict[str, Any]) -> None:
        self.pages[url] = data


@dataclass
class AuditResult:
    url: str
    final_url: str | None = None
    reachable: bool = False
    score: int = 0
    findings: list[Finding] = field(default_factory=list)
    stack: list[dict[str, str]] = field(default_factory=list)
    metrics: dict[str, Any] = field(default_factory=dict)
    pages: list[dict[str, Any]] = field(default_factory=list)
    captures: list[browser.Capture] = field(default_factory=list)
    facts: dict[str, Any] = field(default_factory=dict)
    rule_packs: list[str] = field(default_factory=list)
    rule_version: str = ""
    revenue_leak: dict[str, Any] | None = None
    home_html: str = ""

    def findings_json(self) -> list[dict[str, Any]]:
        order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
        return [asdict(f) for f in sorted(self.findings, key=lambda f: order[f.severity])]


def score_for(findings: list[Finding]) -> int:
    """100 minus the weight of each finding, floored at 0."""
    return max(0, 100 - sum(SEVERITY_WEIGHT[f.severity] for f in findings))


async def _noop(step: str, status: str) -> None:
    return None


async def _fetch_chain(
    client: httpx.AsyncClient, url: str, *, max_body: int = MAX_BODY
) -> tuple[list[dict[str, Any]], int | None, str, str, str | None]:
    """Walk redirects by hand. Returns (hops, status, final url, body, error)."""
    hops: list[dict[str, Any]] = []
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        started = time.perf_counter()
        try:
            async with client.stream("GET", current) as response:
                ttfb = round((time.perf_counter() - started) * 1000)
                hops.append({"url": current, "status": response.status_code, "ms": ttfb})
                if response.is_redirect and response.headers.get("location"):
                    current = urljoin(current, response.headers["location"])
                    continue
                chunks: list[bytes] = []
                size = 0
                async for chunk in response.aiter_bytes():
                    chunks.append(chunk)
                    size += len(chunk)
                    if size > max_body:
                        break
                body = b"".join(chunks)[:max_body].decode(response.encoding or "utf-8", "replace")
                return hops, response.status_code, str(response.url), body, None
        except BlockedTarget as exc:
            return hops, None, current, "", f"blocked: {exc}"
        except httpx.TimeoutException:
            hops.append({"url": current, "status": None, "ms": None})
            return hops, None, current, "", "timeout"
        except httpx.HTTPError as exc:
            hops.append({"url": current, "status": None, "ms": None})
            return hops, None, current, "", type(exc).__name__
    return hops, None, current, "", "too many redirects"


async def _tls_facts(host: str) -> dict[str, Any]:
    """Handshake with full verification and read the certificate's expiry."""
    try:
        address = await resolve_public(host)
    except BlockedTarget as exc:
        return {"ok": False, "error": str(exc)}
    context = ssl.create_default_context()
    try:
        async with asyncio.timeout(8):
            _, writer = await asyncio.open_connection(address, 443, ssl=context, server_hostname=host)
    except ssl.SSLCertVerificationError as exc:
        return {"ok": False, "error": exc.verify_message or "certificate not trusted"}
    except (OSError, TimeoutError) as exc:
        return {"ok": False, "error": f"no HTTPS: {type(exc).__name__}"}
    try:
        cert = writer.get_extra_info("peercert") or {}
        version = writer.get_extra_info("ssl_object").version()
    finally:
        writer.close()
    facts: dict[str, Any] = {"ok": True, "protocol": version}
    if cert.get("notAfter"):
        expires = datetime.fromtimestamp(ssl.cert_time_to_seconds(cert["notAfter"]), UTC)
        facts["expires_at"] = expires.isoformat()
        facts["days_left"] = (expires - datetime.now(UTC)).days
    return facts


async def _robots(client: httpx.AsyncClient, base: str) -> tuple[robotparser.RobotFileParser, bool]:
    parser = robotparser.RobotFileParser()
    try:
        response = await client.get(urljoin(base, "/robots.txt"))
    except (httpx.HTTPError, BlockedTarget):
        parser.parse([])
        return parser, False
    if response.status_code == 200 and "text" in response.headers.get("content-type", "text"):
        parser.parse(response.text.splitlines())
        return parser, True
    parser.parse([])
    return parser, False


async def _status_of(client: httpx.AsyncClient, url: str) -> int | None:
    try:
        return (await client.get(url, follow_redirects=False)).status_code
    except (httpx.HTTPError, BlockedTarget):
        return None


def _crawl_delay(robots: robotparser.RobotFileParser, agent: str) -> float | None:
    try:
        delay = robots.crawl_delay(agent)
    except Exception:
        return None
    return float(delay) if delay else None


def build_facts(
    *,
    fetch: dict[str, Any],
    tls: dict[str, Any] | None,
    home: HtmlFacts | None,
    html: str,
    stack: list[dict[str, str]],
    site: dict[str, Any],
    pages: list[dict[str, Any]],
    captures: list[browser.Capture],
    rule_packs: list[packs.Pack],
) -> dict[str, Any]:
    """Flatten everything measured into the names the rule packs refer to."""
    hops = fetch["hops"]
    final_url = fetch["final_url"]
    reached = fetch["status"] is not None
    facts: dict[str, Any] = {
        "reach.ok": reached,
        "reach.error": fetch.get("error") or "no answer",
        "reach.status": fetch["status"],
        "reach.redirects": max(0, len(hops) - 1),
        "reach.chain": hops,
        "reach.ttfb_ms": hops[-1]["ms"] if hops and reached else None,
        "reach.final_url": final_url,
        "reach.final_https": final_url.startswith("https://") if reached else None,
    }
    if tls is not None:
        days = tls.get("days_left")
        facts |= {
            "tls.ok": tls["ok"],
            "tls.error": tls.get("error"),
            "tls.days_left": days,
            "tls.days_expired": -days if days is not None and days < 0 else None,
            "tls.expires_at": tls.get("expires_at"),
        }
    if home is not None:
        insecure = [
            u for u in home.scripts + home.stylesheets + home.images + home.iframes if u.startswith("http://")
        ]
        jquery = next((s for s in stack if s["name"] == "jQuery" and "version" in s), None)
        major = jquery["version"].split(".")[0] if jquery else ""
        facts |= {
            "html.parsed": True,
            "html.title": home.title,
            "html.description": home.meta.get("description", "").strip(),
            "html.has_viewport": "viewport" in home.meta,
            "html.forms": home.forms,
            "html.tel_links": len(home.tel_links),
            "html.mixed_content": len(insecure) if final_url.startswith("https://") else 0,
            "html.mixed_examples": insecure[:5],
            "html.local_schema": bool(LOCAL_SCHEMA_TYPES.intersection(home.json_ld_types)),
            "html.schema_types": home.json_ld_types[:8],
            "stack.names": [s["name"] for s in stack],
            "stack.booking": len([s for s in stack if s["category"] == "booking"]),
            "stack.jquery_version": jquery["version"] if jquery else None,
            "stack.jquery_major": int(major) if major.isdigit() else None,
            "links.booking": any(any(h in href.lower() for h in BOOKING_HINTS) for href in home.links),
            "site.robots": site.get("robots"),
            "site.sitemap": site.get("sitemap"),
        }
        dead = [p for p in pages if p["status"] is None or p["status"] >= 400]
        read = [p for p in pages if p["status"] is not None and p["status"] < 400]
        facts |= {
            "crawl.pages": len(pages),
            "crawl.dead": len(dead),
            "crawl.dead_examples": [{"url": p["url"], "status": p["status"]} for p in dead[:5]],
            # The home page counts as a page that was read.
            "crawl.read": len(read) + 1,
            "crawl.read_urls": [final_url, *[p["url"] for p in read]][:10],
        }
        corpus = {
            "text": " ".join([home.text, *[p.get("text", "") for p in read]]),
            "html": " ".join([html, *[p.get("html", "") for p in read]]),
            "links": "\n".join([*home.links, *[h for p in read for h in p.get("links", [])]]),
        }
        for pack in rule_packs:
            for name, pattern in pack.patterns.items():
                facts[f"pattern.{name}"] = bool(
                    re.search(pattern.regex, corpus[pattern.source], re.IGNORECASE)
                )

    mobile = next((c.metrics for c in captures if c.viewport == "mobile" and c.metrics), None)
    facts["mobile.measured"] = mobile is not None
    if mobile is not None:
        targets, small = mobile.get("tap_targets", 0), mobile.get("small_tap_targets", 0)
        lcp = mobile.get("lcp_ms")
        facts |= {
            "mobile.scroll_width": mobile.get("scroll_width"),
            "mobile.client_width": mobile.get("client_width"),
            "mobile.overflow_px": max(0, mobile.get("scroll_width", 0) - mobile.get("client_width", 0)),
            "mobile.broken_images": len(mobile.get("broken_images") or []),
            "mobile.broken_examples": (mobile.get("broken_images") or [])[:5],
            "mobile.tap_targets": targets,
            "mobile.small_tap_targets": small,
            "mobile.small_tap_share": round(small / targets, 3) if targets else 0,
            "mobile.sticky_call": mobile.get("sticky_call"),
            "vitals.lcp_ms": lcp,
            "vitals.lcp_s": lcp / 1000 if lcp else None,
            "vitals.cls": mobile.get("cls"),
            "vitals.inp_ms": mobile.get("inp_ms"),
            "vitals.interactions": mobile.get("interactions"),
            "vitals.profile": mobile.get("profile"),
        }
    return facts


def _trace_for(
    selector: str | None, hops: list[dict[str, Any]], capture: browser.Capture | None
) -> list[dict[str, Any]]:
    """The requests that back a finding: named groups, or a pattern on the address."""
    if not selector:
        return []
    entries = capture.trace if capture else []
    if selector == "document":
        return hops[-3:] or [e for e in entries if e["type"] == "document"][:3]
    if selector == "slowest":
        return sorted((e for e in entries if e.get("ms")), key=lambda e: -e["ms"])[:5]
    if selector == "failed":
        return [e for e in entries if e["status"] is None or e["status"] >= 400][:5]
    return [e for e in entries if re.search(selector, e["url"], re.IGNORECASE)][:5]


def evaluate(
    rule_packs: list[packs.Pack],
    facts: dict[str, Any],
    captures: list[browser.Capture],
) -> list[Finding]:
    """Run every rule of every pack against the facts. Pure: no I/O, no clock."""
    mobile = next((c for c in captures if c.viewport == "mobile"), None)
    proof = mobile or next(iter(captures), None)
    findings: list[Finding] = []
    replaced: set[str] = set()
    for pack in rule_packs:
        for rule in pack.rules:
            if not packs.matches(rule.when, facts):
                continue
            evidence: dict[str, Any] = {
                "facts": {name: facts.get(name) for name in rule.evidence if facts.get(name) is not None}
            }
            if rule.dom:
                html = proof.snippets.get(rule.dom) if proof else None
                evidence["dom"] = {"selector": rule.dom, "html": html}
            trace = _trace_for(rule.trace, facts.get("reach.chain") or [], proof)
            if trace:
                evidence["trace"] = trace
            if proof:
                evidence["screenshot"] = (
                    "mobile"
                    if mobile and rule.category in ("mobile", "performance", "conversion")
                    else proof.viewport
                )
            findings.append(
                Finding(
                    rule.id,
                    rule.severity,
                    rule.category,
                    rule.title,
                    packs.render(rule.detail, facts),
                    rule.recommendation,
                    pack.label,
                    evidence,
                    list(rule.leak) if rule.leak else None,
                )
            )
            replaced.update(rule.replaces)
    return [f for f in findings if f.rule_id not in replaced]


def leak_for(
    flaws: list[dict[str, Any]], niche: str | None, inputs: dict[str, Any] | None
) -> dict[str, Any] | None:
    """The revenue-leak range for a set of stored findings. Used again whenever
    an operator replaces the assumed inputs with the business's own numbers."""
    shares = [(f["leak"][0], f["leak"][1]) for f in flaws if f.get("leak")]
    return leak.estimate(shares, packs.packs_for(niche), inputs)


async def run_audit(
    url: str,
    *,
    deep: bool,
    niche: str | None = None,
    progress: Progress = _noop,
    checkpoint: Checkpoint | None = None,
    inputs: dict[str, Any] | None = None,
    deadline_seconds: float | None = None,
    proxy: dict[str, str] | None = None,
    client_factory: ClientFactory | None = None,
    capture: Capturer = browser.capture,
    wait_turn: Waiter = politeness.wait_turn,
) -> AuditResult:
    """Audit one site. `url` must already have passed ssrf.normalize_url."""
    settings = get_settings()
    agent = settings.audit_user_agent
    checkpoint = checkpoint or Checkpoint()
    rule_packs = packs.packs_for(niche)
    result = AuditResult(
        url=url, rule_packs=[p.key for p in rule_packs], rule_version=packs.version_label(rule_packs)
    )
    budget = deadline_seconds or (
        settings.deep_audit_deadline_seconds if deep else settings.teaser_deadline_seconds
    )
    deadline = time.monotonic() + budget
    host = urlsplit(url).hostname or ""
    make_client = client_factory or (lambda: guarded_client(agent))
    home: HtmlFacts | None = None
    tls: dict[str, Any] | None = None
    site: dict[str, Any] = {}
    html = ""

    async with make_client() as client:
        # ---- robots, reachability and redirects (FR-FOR-001, FR-CMPL-004) ----
        await progress("reachability", "running")
        robots, has_robots = await _robots(client, url)
        if not robots.can_fetch(agent, url):
            raise RobotsDisallowed(host)
        await politeness.set_crawl_delay(host, _crawl_delay(robots, agent))

        fetch = checkpoint.stages.get("fetch")
        if fetch is None:
            await wait_turn(host)
            hops, status, final_url, html, error = await _fetch_chain(client, url)
            if error and url.startswith("https://") and not error.startswith("blocked"):
                # Many small sites have no working HTTPS. Try plain http before giving up.
                await wait_turn(host)
                more, status, final_url, html, error = await _fetch_chain(
                    client, "http://" + url.removeprefix("https://")
                )
                hops += more
            fetch = {"hops": hops, "status": status, "final_url": final_url, "error": error, "html": html}
            await checkpoint.save("fetch", fetch)
        html = fetch["html"]
        result.metrics["redirect_chain"] = fetch["hops"]
        result.final_url = fetch["final_url"]
        result.reachable = fetch["status"] is not None
        await progress("reachability", "done")

        if result.reachable:
            final_host = urlsplit(fetch["final_url"]).hostname or host
            if final_host != host:
                robots, has_robots = await _robots(client, fetch["final_url"])
                if not robots.can_fetch(agent, fetch["final_url"]):
                    raise RobotsDisallowed(final_host)
                await politeness.set_crawl_delay(final_host, _crawl_delay(robots, agent))
            result.metrics["status"] = fetch["status"]
            result.metrics["ttfb_ms"] = fetch["hops"][-1]["ms"]

            # ---- TLS (FR-FOR-002) ----
            await progress("security", "running")
            tls = checkpoint.stages.get("tls")
            if tls is None:
                tls = await _tls_facts(final_host)
                await checkpoint.save("tls", tls)
            result.metrics["tls"] = tls
            await progress("security", "done")

            # ---- page content: stack, SEO, conversion (FR-FOR-006 to 011) ----
            await progress("content", "running")
            home = parse_html(html)
            result.home_html = html
            result.stack = fingerprint(html, home.generator)
            result.metrics["title"] = home.title[:200]
            result.metrics["html_bytes"] = len(html)

            site = checkpoint.stages.get("site") or {}
            if not site:
                await wait_turn(final_host)
                sitemap_status = await _status_of(client, urljoin(fetch["final_url"], "/sitemap.xml"))
                site = {"robots": has_robots, "sitemap": sitemap_status == 200 or bool(robots.site_maps())}
                await checkpoint.save("site", site)
            result.metrics["robots_txt"] = site["robots"]
            result.metrics["sitemap_xml"] = site["sitemap"]

            # ---- key pages (FR-AUD-002, FR-FOR-003): each page is its own idempotent task ----
            internal = home.internal_links(fetch["final_url"])
            allowed = [u for u in internal if robots.can_fetch(agent, u) and u != fetch["final_url"]]
            key = [u for u in allowed if any(h in u.lower() for h in KEY_PAGE_HINTS)]
            targets = (key + [u for u in allowed if u not in key])[: PAGES_DEEP if deep else PAGES_TEASER]
            reserve = BROWSER_RESERVE_DEEP if deep else BROWSER_RESERVE_TEASER
            for target in targets:
                page = checkpoint.pages.get(target)
                if page is None:
                    if deadline - time.monotonic() < reserve:
                        break
                    await wait_turn(final_host)
                    started = time.perf_counter()
                    _, page_status, _, body, _ = await _fetch_chain(client, target, max_body=MAX_PAGE_BODY)
                    parsed = parse_html(body) if body else HtmlFacts()
                    page = {
                        "url": target,
                        "status": page_status,
                        "ms": round((time.perf_counter() - started) * 1000),
                        "text": parsed.text[:20_000],
                        "links": parsed.links[:300],
                        "html": body[:60_000],
                    }
                    await checkpoint.save_page(target, page)
                result.pages.append(page)
            result.metrics["pages_read"] = len(result.pages) + 1
            await progress("content", "done")

    # ---- browser: screenshots, phone layout, Core Web Vitals, evidence (FR-FOR-004, 005, 014, 016) ----
    if result.reachable and result.final_url:
        await progress("screenshots", "running")
        selectors = sorted({rule.dom for pack in rule_packs for rule in pack.rules if rule.dom})
        try:
            async with asyncio.timeout(max(8.0, deadline - time.monotonic())):
                result.captures = await capture(
                    result.final_url,
                    ["mobile", "desktop"],
                    selectors=selectors,
                    deadline=deadline - 1,
                    proxy=proxy,
                )
        except TimeoutError:
            # A page that never settles is a fact about the site. Anything else (the
            # browser failing to start, say) is our fault and must fail the job loudly.
            result.metrics["browser_error"] = "timeout"
        for cap in result.captures:
            result.metrics[cap.viewport] = {**cap.metrics, "console_errors": cap.console_errors}
        await progress("screenshots", "done")

    # ---- judge: facts in, findings out ----
    result.facts = build_facts(
        fetch=fetch,
        tls=tls,
        home=home,
        html=html,
        stack=result.stack,
        site=site,
        pages=result.pages,
        captures=result.captures,
        rule_packs=rule_packs,
    )
    result.findings = evaluate(rule_packs, result.facts, result.captures)
    result.score = score_for(result.findings)
    result.revenue_leak = leak_for(result.findings_json(), niche, inputs)
    result.pages = [{"url": p["url"], "status": p["status"], "ms": p["ms"]} for p in result.pages]
    return result
