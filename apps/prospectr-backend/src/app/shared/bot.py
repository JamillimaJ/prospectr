"""Bot detection for public forms (FR-WEB-033).

Three independent signals, all cheap for a person and awkward for a script:

1. A signed token the page fetches with JavaScript when the form mounts. A
   script that posts straight to the endpoint has none.
2. Time: the token is not valid until a couple of seconds after it was issued.
   Nobody reads and fills a form faster than that.
3. A honeypot field (checked by each route) and a short list of client
   signatures that no browser sends.

The token is stateless: an HMAC over its issue time and a nonce.
"""

import hashlib
import hmac
import secrets
import time

from fastapi import Request

from app.config.settings import get_settings
from app.error.app_error import AppError

# Clients that identify themselves as scripts. A browser never sends these.
_SCRIPTED = ("curl/", "wget/", "python-requests", "python-httpx", "go-http-client", "scrapy", "libwww")


def _secret() -> bytes:
    return hmac.new(get_settings().data_encryption_key.encode(), b"form-token", hashlib.sha256).digest()


def _sign(issued: int, nonce: str) -> str:
    return hmac.new(_secret(), f"{issued}.{nonce}".encode(), hashlib.sha256).hexdigest()[:32]


def issue() -> str:
    issued, nonce = int(time.time()), secrets.token_hex(8)
    return f"{issued}.{nonce}.{_sign(issued, nonce)}"


def suspicion(token: str, user_agent: str, *, now: float | None = None) -> str | None:
    """Return why a submission looks automated, or None when it looks human."""
    settings = get_settings()
    agent = user_agent.lower()
    if not agent or any(mark in agent for mark in _SCRIPTED):
        return "scripted client"
    parts = token.split(".")
    if len(parts) != 3 or not parts[0].isdigit():
        return "missing token"
    issued, nonce, signature = int(parts[0]), parts[1], parts[2]
    if not hmac.compare_digest(signature, _sign(issued, nonce)):
        return "forged token"
    age = (now if now is not None else time.time()) - issued
    if age < settings.form_min_seconds:
        return "submitted too fast"
    if age > settings.form_token_ttl_seconds:
        return "expired token"
    return None


def require_human(token: str, request: Request) -> None:
    reason = suspicion(token, request.headers.get("user-agent", ""))
    if reason:
        raise AppError(
            422,
            "BOT_SUSPECTED",
            "We could not confirm this came from the form. Please try again.",
            [{"reason": reason}],
        )
