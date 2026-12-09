"""Request dependencies: the database transaction, the signed-in user, permission checks."""

from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import Session, Tenant, User
from app.db.session import SessionFactory, set_context, transaction
from app.error.app_error import AppError
from app.modules.audit_log import services as audit
from app.shared.permissions import permissions_for
from app.shared.security import constant_time_equal, hash_token

SESSION_COOKIE = "prospectr_session"
CSRF_COOKIE = "prospectr_csrf"
DEVICE_COOKIE = "prospectr_device"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def ok(data: Any, request: Request, **meta: Any) -> dict[str, Any]:
    """The success envelope."""
    return {"data": data, "meta": {"request_id": request.state.request_id, **meta}}


def client_ip(request: Request) -> str:
    if get_settings().trust_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def get_db() -> AsyncIterator[AsyncSession]:
    """One transaction per request. It starts with no tenant, so it sees nothing."""
    async with SessionFactory() as db, db.begin():
        await set_context(db)
        yield db


@dataclass
class CurrentUser:
    user: User
    session: Session
    permissions: frozenset[str]

    @property
    def id(self) -> UUID:
        return self.user.id

    @property
    def tenant_id(self) -> UUID:
        return self.user.tenant_id

    def can(self, permission: str) -> bool:
        return permission in self.permissions


async def _revoke_moved_session(session: Session, user: User, ip: str) -> None:
    async with transaction(tenant_id=user.tenant_id) as db:
        await db.execute(
            update(Session)
            .where(Session.id == session.id, Session.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
        await audit.record(
            db,
            tenant_id=user.tenant_id,
            actor=user,
            action="auth.session_device_mismatch",
            entity_type="session",
            entity_id=session.id,
            ip=ip,
        )


async def current_user(request: Request, db: AsyncSession = Depends(get_db)) -> CurrentUser:
    """Resolve the session cookie, enforce timeouts and CSRF, then pin the tenant."""
    unauthenticated = AppError(401, "UNAUTHENTICATED", "Sign in to continue")
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise unauthenticated

    settings = get_settings()
    now = datetime.now(UTC)
    await set_context(db, context="auth")
    row = (
        await db.execute(
            select(Session, User)
            .join(User, User.id == Session.user_id)
            .where(Session.token_hash == hash_token(token))
        )
    ).first()
    if row is None:
        raise unauthenticated
    session, user = row[0], row[1]
    idle_deadline = session.last_seen_at + timedelta(minutes=settings.session_idle_minutes)
    if session.revoked_at or now > session.expires_at or now > idle_deadline:
        raise unauthenticated
    if user.status != "active":
        raise unauthenticated
    if session.device_hash:
        device = request.cookies.get(DEVICE_COOKIE, "")
        if not device or not constant_time_equal(hash_token(device), session.device_hash):
            # The session cookie turned up without the browser it was issued to:
            # treat it as stolen. Revoking commits on its own, because this
            # request is about to fail and roll its own transaction back.
            await _revoke_moved_session(session, user, client_ip(request))
            raise unauthenticated

    if request.method not in SAFE_METHODS:
        header = request.headers.get("x-csrf-token", "")
        if not header or not constant_time_equal(hash_token(header), session.csrf_hash):
            raise AppError(403, "CSRF_FAILED", "Missing or invalid CSRF token")

    await db.execute(update(Session).where(Session.id == session.id).values(last_seen_at=now))
    # From here on the transaction sees this tenant's rows and nothing else.
    await set_context(db, tenant_id=user.tenant_id)
    request.state.actor = user
    return CurrentUser(user=user, session=session, permissions=permissions_for(user.role))


def require(*permissions: str) -> Callable[..., Awaitable[CurrentUser]]:
    """Dependency factory: the caller must hold at least one of the permissions."""

    async def checker(me: CurrentUser = Depends(current_user)) -> CurrentUser:
        if not any(me.can(p) for p in permissions):
            raise AppError(403, "FORBIDDEN", "Your role does not allow this")
        return me

    return checker


async def recent_auth(me: CurrentUser = Depends(current_user)) -> CurrentUser:
    """Step-up (FR-SEC-007): sensitive actions need a fresh proof of identity."""
    window = timedelta(minutes=get_settings().step_up_minutes)
    if datetime.now(UTC) - me.session.auth_at > window:
        raise AppError(403, "STEP_UP_REQUIRED", "Confirm it is you to continue")
    return me


async def default_tenant_id(db: AsyncSession) -> UUID:
    """Tenant that owns writes from the public website."""
    slug = get_settings().default_tenant_slug
    await set_context(db, context="auth")
    tenant_id = (await db.execute(select(Tenant.id).where(Tenant.slug == slug))).scalar_one_or_none()
    if tenant_id is None:
        raise AppError(503, "NOT_BOOTSTRAPPED", "Run `make bootstrap-admin` first")
    await set_context(db, tenant_id=tenant_id)
    return tenant_id
