"""The proxy pool (FR-OPS-002): health, selection and failover.

A proxy's address usually carries a password, so it is stored encrypted and only
ever shown as a host hint. A scheduled job probes every enabled proxy; a proxy
that fails three probes in a row is marked unhealthy and skipped until a probe
succeeds again.

The pool carries the audit browser's traffic. The plain HTTP checks stay
direct on purpose: the SSRF guard has to dial the address it validated itself,
which a proxy would take out of its hands.
"""

import time
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Job, Proxy
from app.db.session import transaction
from app.modules.jobs import services as jobs
from app.shared import crypto

# Answers 204 with an empty body: a reachability probe that reveals nothing.
CHECK_URL = "http://connectivitycheck.gstatic.com/generate_204"
UNHEALTHY_AFTER = 3
SCHEMES = ("http", "https")


def aad(proxy_id: UUID) -> str:
    return f"proxy.url:{proxy_id}"


def parse(url: str) -> dict[str, str]:
    """Validate a proxy address and split it the way Playwright wants it."""
    parts = urlsplit(url.strip())
    if parts.scheme not in SCHEMES or not parts.hostname or not parts.port:
        raise ValueError("Use scheme://[user:password@]host:port with http or https")
    settings = {"server": f"{parts.scheme}://{parts.hostname}:{parts.port}"}
    if parts.username:
        settings["username"] = parts.username
        settings["password"] = parts.password or ""
    return settings


def host_hint(url: str) -> str:
    parts = urlsplit(url.strip())
    return f"{parts.scheme}://{parts.hostname}:{parts.port}"


async def candidates(db: AsyncSession) -> list[tuple[UUID, dict[str, str]]]:
    """Enabled proxies to try, healthy and least recently used first."""
    rows = (
        (
            await db.execute(
                select(Proxy)
                .where(Proxy.enabled.is_(True), Proxy.healthy.is_not(False))
                .order_by(Proxy.last_used_at.asc().nulls_first())
            )
        )
        .scalars()
        .all()
    )
    return [(row.id, parse(await crypto.decrypt(row.url_enc, aad(row.id)))) for row in rows]


def record(proxy: Proxy, *, ok: bool, latency_ms: int | None = None, error: str | None = None) -> None:
    now = datetime.now(UTC)
    proxy.last_checked_at = now
    if ok:
        proxy.healthy, proxy.consecutive_failures, proxy.last_error = True, 0, None
        proxy.latency_ms, proxy.last_ok_at = latency_ms, now
    else:
        proxy.consecutive_failures += 1
        proxy.last_error = (error or "failed")[:300]
        if proxy.consecutive_failures >= UNHEALTHY_AFTER:
            proxy.healthy = False


async def probe(url: str, check_url: str = CHECK_URL) -> tuple[bool, int | None, str | None]:
    """Fetch the check address through the proxy. Returns (ok, latency ms, error)."""
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(proxy=url, timeout=10.0) as client:
            response = await client.get(check_url)
    except (httpx.HTTPError, OSError) as exc:
        return False, None, f"{type(exc).__name__}: {exc}"
    latency = round((time.perf_counter() - started) * 1000)
    if response.status_code >= 400:
        return False, latency, f"HTTP {response.status_code} from the check address"
    return True, latency, None


async def check_one(db: AsyncSession, proxy: Proxy, check_url: str = CHECK_URL) -> dict[str, Any]:
    ok, latency, error = await probe(await crypto.decrypt(proxy.url_enc, aad(proxy.id)), check_url)
    record(proxy, ok=ok, latency_ms=latency, error=error)
    return {"ok": ok, "latency_ms": latency, "error": error}


@jobs.handler("proxies.check", timeout=120)
async def check_proxies_job(job: Job) -> None:
    async with transaction(tenant_id=job.tenant_id) as db:
        for proxy in (await db.execute(select(Proxy).where(Proxy.enabled.is_(True)))).scalars().all():
            await check_one(db, proxy)


jobs.schedule("proxies.check", 300)
