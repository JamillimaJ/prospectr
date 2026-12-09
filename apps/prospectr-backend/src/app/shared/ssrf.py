"""Server-side request forgery guard (FR-WEB-005, FR-FOR-022).

Audits fetch URLs that strangers type into a public form. Nothing here may ever
reach a private, loopback, link-local or metadata address.

The HTTP client validates at connect time: the address checked is the address
dialled, so a hostname that re-resolves to an internal IP between check and
connect (DNS rebinding) gains nothing.
"""

import asyncio
import ipaddress
import socket
from collections.abc import Iterable
from typing import Any
from urllib.parse import urlsplit

import httpcore
import httpx

ALLOWED_PORTS = {80, 443}


class BlockedTarget(Exception):
    """The URL points somewhere an audit must not go."""


def _is_public(ip: str) -> bool:
    addr = ipaddress.ip_address(ip)
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    return addr.is_global and not addr.is_multicast


async def resolve_public(host: str) -> str:
    """Resolve host and return one address, refusing unless every address is public."""
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise BlockedTarget(f"{host} does not resolve") from exc
    addresses = [str(info[4][0]) for info in infos]
    if not addresses or not all(_is_public(a) for a in addresses):
        raise BlockedTarget(f"{host} resolves to a non-public address")
    # Prefer IPv4: plenty of small-business hosts publish broken AAAA records.
    return next((a for a in addresses if ":" not in a), addresses[0])


def normalize_url(raw: str) -> str:
    """Accept 'example.com' or a full URL; return a canonical http(s) URL or raise."""
    raw = raw.strip()
    if not raw:
        raise BlockedTarget("Enter a website address")
    if "://" not in raw:
        raw = "https://" + raw
    parts = urlsplit(raw)
    if parts.scheme not in ("http", "https"):
        raise BlockedTarget("Only http and https addresses can be audited")
    host = (parts.hostname or "").lower().rstrip(".")
    if not host or "." not in host or parts.username or parts.password:
        raise BlockedTarget("That does not look like a public website address")
    try:
        port = parts.port
    except ValueError as exc:
        raise BlockedTarget("That does not look like a public website address") from exc
    if port is not None and port not in ALLOWED_PORTS:
        raise BlockedTarget("Only the standard web ports can be audited")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        raise BlockedTarget("Enter a domain name, not an IP address")
    netloc = host if port is None else f"{host}:{port}"
    path = parts.path or "/"
    query = f"?{parts.query}" if parts.query else ""
    return f"{parts.scheme}://{netloc}{path}{query}"


async def assert_public_url(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise BlockedTarget("Blocked scheme")
    if parts.port is not None and parts.port not in ALLOWED_PORTS:
        raise BlockedTarget("Blocked port")
    await resolve_public(parts.hostname)


class _GuardedBackend(httpcore.AsyncNetworkBackend):
    """Dial only addresses that passed the public-address check."""

    def __init__(self) -> None:
        self._inner = httpcore.AnyIOBackend()

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,  # noqa: ASYNC109 - httpcore defines this signature
        local_address: str | None = None,
        socket_options: Iterable[Any] | None = None,
    ) -> httpcore.AsyncNetworkStream:
        if port not in ALLOWED_PORTS:
            raise BlockedTarget("Blocked port")
        address = await resolve_public(host)
        return await self._inner.connect_tcp(
            address,
            port,
            timeout=timeout,
            local_address=local_address,
            socket_options=socket_options,
        )

    async def connect_unix_socket(self, *args: Any, **kwargs: Any) -> httpcore.AsyncNetworkStream:
        raise BlockedTarget("Unix sockets are not allowed")

    async def sleep(self, seconds: float) -> None:
        await self._inner.sleep(seconds)


def guarded_client(user_agent: str, *, verify: bool = True, timeout: float = 10.0) -> httpx.AsyncClient:
    """An httpx client that cannot connect to a non-public address.

    Redirects are never followed automatically: the caller walks the chain so
    each hop is recorded and re-validated.
    """
    transport = httpx.AsyncHTTPTransport(verify=verify, retries=0)
    # httpx has no public hook for a custom network backend; its pool does.
    transport._pool = httpcore.AsyncConnectionPool(
        ssl_context=httpx.create_ssl_context(verify=verify),
        network_backend=_GuardedBackend(),
        max_connections=10,
    )
    return httpx.AsyncClient(
        transport=transport,
        follow_redirects=False,
        timeout=timeout,
        headers={"User-Agent": user_agent, "Accept-Language": "en"},
    )
