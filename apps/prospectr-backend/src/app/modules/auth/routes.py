"""Auth endpoints. Everything under /auth/invites and /auth/*/login is unauthenticated."""

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import RecoveryCode, Session, User, WebAuthnCredential
from app.db.session import set_context
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit
from app.modules.auth import services
from app.shared import rate_limit
from app.shared.deps import (
    CSRF_COOKIE,
    DEVICE_COOKIE,
    SESSION_COOKIE,
    CurrentUser,
    client_ip,
    current_user,
    get_db,
    ok,
    recent_auth,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class NameBody(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)


class PasskeyVerifyBody(BaseModel):
    challenge_id: UUID
    credential: dict[str, Any]
    name: str = Field(default="Passkey", max_length=60)


class InvitePasskeyBody(PasskeyVerifyBody):
    full_name: str = Field(min_length=1, max_length=120)


class InviteTotpBody(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    code: str = Field(min_length=6, max_length=7)


class TotpLoginBody(BaseModel):
    # A plain string on purpose. This field only looks an account up, and judging its
    # format here would lock out anyone whose address the validator dislikes while
    # telling a stranger which addresses could exist.
    email: str = Field(min_length=3, max_length=254)
    code: str = Field(min_length=6, max_length=20)


class CodeBody(BaseModel):
    code: str = Field(min_length=6, max_length=20)


def _set_cookies(response: Response, started: services.Started) -> None:
    settings = get_settings()
    max_age = settings.session_absolute_hours * 3600
    common: dict[str, Any] = {
        "max_age": max_age,
        "secure": settings.cookie_secure,
        "samesite": "strict",
        "path": "/",
    }
    response.set_cookie(SESSION_COOKIE, started.token, httponly=True, **common)
    # Readable by the admin app, which echoes it in X-CSRF-Token.
    response.set_cookie(CSRF_COOKIE, started.csrf, httponly=False, **common)
    # The device cookie outlives sessions on purpose: it is how a browser is
    # recognised next time, and the session is bound to it (FR-SEC-010).
    response.set_cookie(
        DEVICE_COOKIE,
        started.device,
        httponly=True,
        **{**common, "max_age": settings.device_cookie_days * 86400},
    )


def _clear_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")


async def _limit_login(request: Request, subject: str = "") -> None:
    await rate_limit.hit(f"login-ip:{client_ip(request)}", 30, 900)
    if subject:
        await rate_limit.hit(f"login-subject:{subject}", 6, 900)


# ---- invites (the only way an account becomes active) ----


@router.get("/invites/{token}")
async def read_invite(token: str, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    await _limit_login(request)
    _, user = await services.find_invite(db, token)
    return ok({"email": user.email, "role": user.role, "full_name": user.full_name}, request)


@router.post("/invites/{token}/passkey/options")
async def invite_passkey_options(
    token: str, body: NameBody, request: Request, db: AsyncSession = Depends(get_db)
) -> Any:
    await _limit_login(request)
    _, user = await services.find_invite(db, token)
    user.full_name = body.full_name.strip()
    return ok(await services.passkey_registration_options(db, user), request)


@router.post("/invites/{token}/passkey/verify")
async def invite_passkey_verify(
    token: str,
    body: InvitePasskeyBody,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> Any:
    await _limit_login(request)
    invite, user = await services.find_invite(db, token)
    await set_context(db, tenant_id=user.tenant_id)
    await services.passkey_register(db, user, body.challenge_id, body.credential, body.name)
    codes = await services.accept_invite(db, invite, user, body.full_name, "passkey", request)
    started = await services.start_session(db, user, "passkey", request)
    _set_cookies(response, started)
    return ok({"recovery_codes": codes}, request)


@router.post("/invites/{token}/totp/setup")
async def invite_totp_setup(token: str, request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    """Fallback for a device with no passkey support."""
    await _limit_login(request)
    _, user = await services.find_invite(db, token)
    return ok(await services.begin_totp(user), request)


@router.post("/invites/{token}/totp/verify")
async def invite_totp_verify(
    token: str,
    body: InviteTotpBody,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> Any:
    await _limit_login(request, f"invite:{token[:16]}")
    invite, user = await services.find_invite(db, token)
    await set_context(db, tenant_id=user.tenant_id)
    if not await services.check_totp(user, body.code, require_confirmed=False):
        raise AppError(400, "INVALID_CODE", "That code is not right. Check the app and try again.")
    user.totp_confirmed_at = datetime.now(UTC)
    codes = await services.accept_invite(db, invite, user, body.full_name, "totp", request)
    started = await services.start_session(db, user, "totp", request)
    _set_cookies(response, started)
    return ok({"recovery_codes": codes}, request)


# ---- sign in ----


@router.post("/passkey/login/options")
async def passkey_login_options(request: Request, db: AsyncSession = Depends(get_db)) -> Any:
    await _limit_login(request)
    return ok(await services.passkey_authentication_options(db, "login"), request)


@router.post("/passkey/login/verify")
async def passkey_login_verify(
    body: PasskeyVerifyBody,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> Any:
    await _limit_login(request)
    await set_context(db, context="auth")
    user = await services.passkey_authenticate(db, body.challenge_id, body.credential, "login")
    await set_context(db, tenant_id=user.tenant_id)
    started = await services.start_session(db, user, "passkey", request)
    _set_cookies(response, started)
    return ok({"signed_in": True}, request)


@router.post("/totp/login")
async def totp_login(
    body: TotpLoginBody, request: Request, response: Response, db: AsyncSession = Depends(get_db)
) -> Any:
    """Email plus an authenticator code, or a recovery code."""
    email = body.email.strip().lower()
    await _limit_login(request, email)
    await set_context(db, context="auth")
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if user is None or user.status != "active":
        raise services.BAD_CREDENTIALS
    await set_context(db, tenant_id=user.tenant_id)
    method = await services.verify_second_factor(db, user, body.code)
    if method is None:
        raise services.BAD_CREDENTIALS
    started = await services.start_session(db, user, method, request)
    _set_cookies(response, started)
    return ok({"signed_in": True}, request)


@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    me: CurrentUser = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    me.session.revoked_at = datetime.now(UTC)
    await db.execute(update(Session).where(Session.id == me.session.id).values(revoked_at=datetime.now(UTC)))
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.logout",
        entity_type="user",
        entity_id=me.id,
        ip=client_ip(request),
    )
    _clear_cookies(response)
    return ok({"signed_out": True}, request)


@router.get("/me")
async def me_endpoint(
    request: Request, me: CurrentUser = Depends(current_user), db: AsyncSession = Depends(get_db)
) -> Any:
    return ok(await services.user_profile(db, me.user, me.session), request)


# ---- step-up ----


@router.post("/step-up/passkey/options")
async def step_up_options(
    request: Request, me: CurrentUser = Depends(current_user), db: AsyncSession = Depends(get_db)
) -> Any:
    return ok(await services.passkey_authentication_options(db, "step_up"), request)


async def _mark_fresh(db: AsyncSession, me: CurrentUser, request: Request, method: str) -> None:
    await db.execute(update(Session).where(Session.id == me.session.id).values(auth_at=datetime.now(UTC)))
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.step_up",
        entity_type="user",
        entity_id=me.id,
        ip=client_ip(request),
        diff={"method": method},
    )


@router.post("/step-up/passkey/verify")
async def step_up_verify(
    body: PasskeyVerifyBody,
    request: Request,
    me: CurrentUser = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    user = await services.passkey_authenticate(db, body.challenge_id, body.credential, "step_up")
    if user.id != me.id:
        raise services.BAD_CREDENTIALS
    await _mark_fresh(db, me, request, "passkey")
    return ok({"fresh": True}, request)


@router.post("/step-up/totp")
async def step_up_totp(
    body: CodeBody,
    request: Request,
    me: CurrentUser = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    await rate_limit.hit(f"step-up:{me.id}", 6, 900)
    if not await services.check_totp(me.user, body.code):
        raise AppError(400, "INVALID_CODE", "That code is not right")
    await _mark_fresh(db, me, request, "totp")
    return ok({"fresh": True}, request)


# ---- managing your own factors ----


@router.get("/passkeys")
async def list_passkeys(
    request: Request, me: CurrentUser = Depends(current_user), db: AsyncSession = Depends(get_db)
) -> Any:
    rows = (
        (
            await db.execute(
                select(WebAuthnCredential)
                .where(WebAuthnCredential.user_id == me.id)
                .order_by(WebAuthnCredential.created_at)
            )
        )
        .scalars()
        .all()
    )
    return ok(
        [
            {"id": r.id, "name": r.name, "created_at": r.created_at, "last_used_at": r.last_used_at}
            for r in rows
        ],
        request,
    )


@router.post("/passkeys/options")
async def add_passkey_options(
    request: Request, me: CurrentUser = Depends(recent_auth), db: AsyncSession = Depends(get_db)
) -> Any:
    return ok(await services.passkey_registration_options(db, me.user), request)


@router.post("/passkeys/verify")
async def add_passkey_verify(
    body: PasskeyVerifyBody,
    request: Request,
    me: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    row = await services.passkey_register(db, me.user, body.challenge_id, body.credential, body.name)
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.passkey_added",
        entity_type="user",
        entity_id=me.id,
        ip=client_ip(request),
        diff={"name": row.name},
    )
    return ok({"id": row.id, "name": row.name}, request)


@router.delete("/passkeys/{passkey_id}")
async def remove_passkey(
    passkey_id: UUID,
    request: Request,
    me: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    count = (
        await db.execute(
            select(func.count()).select_from(WebAuthnCredential).where(WebAuthnCredential.user_id == me.id)
        )
    ).scalar_one()
    if count <= 1 and me.user.totp_confirmed_at is None:
        raise AppError(409, "LAST_FACTOR", "Add another passkey or an authenticator app before removing this")
    result = await db.execute(
        delete(WebAuthnCredential).where(
            WebAuthnCredential.id == passkey_id, WebAuthnCredential.user_id == me.id
        )
    )
    if not result.rowcount:  # type: ignore[attr-defined]
        raise not_found("Passkey")
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.passkey_removed",
        entity_type="user",
        entity_id=me.id,
        ip=client_ip(request),
    )
    return ok({"removed": True}, request)


@router.post("/totp/setup")
async def totp_setup(
    request: Request, me: CurrentUser = Depends(recent_auth), db: AsyncSession = Depends(get_db)
) -> Any:
    if me.user.totp_confirmed_at is not None:
        raise AppError(409, "TOTP_ENABLED", "Remove the current authenticator app first")
    return ok(await services.begin_totp(me.user), request)


@router.post("/totp/confirm")
async def totp_confirm(
    body: CodeBody,
    request: Request,
    me: CurrentUser = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if me.user.totp_confirmed_at is not None:
        raise AppError(409, "TOTP_ENABLED", "An authenticator app is already set up")
    if not await services.check_totp(me.user, body.code, require_confirmed=False):
        raise AppError(400, "INVALID_CODE", "That code is not right")
    me.user.totp_confirmed_at = datetime.now(UTC)
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.totp_enabled",
        entity_type="user",
        entity_id=me.id,
        ip=client_ip(request),
    )
    return ok({"enabled": True}, request)


@router.delete("/totp")
async def totp_remove(
    request: Request, me: CurrentUser = Depends(recent_auth), db: AsyncSession = Depends(get_db)
) -> Any:
    count = (
        await db.execute(
            select(func.count()).select_from(WebAuthnCredential).where(WebAuthnCredential.user_id == me.id)
        )
    ).scalar_one()
    if count == 0:
        raise AppError(409, "LAST_FACTOR", "Add a passkey before removing the authenticator app")
    me.user.totp_secret_enc = None
    me.user.totp_confirmed_at = None
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.totp_disabled",
        entity_type="user",
        entity_id=me.id,
        ip=client_ip(request),
    )
    return ok({"enabled": False}, request)


@router.post("/recovery-codes")
async def regenerate_recovery_codes(
    request: Request, me: CurrentUser = Depends(recent_auth), db: AsyncSession = Depends(get_db)
) -> Any:
    codes = await services.issue_recovery_codes(db, me.user)
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.recovery_codes_regenerated",
        entity_type="user",
        entity_id=me.id,
        ip=client_ip(request),
    )
    return ok({"recovery_codes": codes}, request)


@router.get("/recovery-codes")
async def recovery_code_count(
    request: Request, me: CurrentUser = Depends(current_user), db: AsyncSession = Depends(get_db)
) -> Any:
    remaining = (
        await db.execute(
            select(func.count())
            .select_from(RecoveryCode)
            .where(RecoveryCode.user_id == me.id, RecoveryCode.used_at.is_(None))
        )
    ).scalar_one()
    return ok({"remaining": remaining}, request)


# ---- sessions (FR-SEC-010: concurrent session view with remote sign-out) ----


@router.get("/sessions")
async def list_sessions(
    request: Request, me: CurrentUser = Depends(current_user), db: AsyncSession = Depends(get_db)
) -> Any:
    now = datetime.now(UTC)
    rows = (
        (
            await db.execute(
                select(Session)
                .where(Session.user_id == me.id, Session.revoked_at.is_(None), Session.expires_at > now)
                .order_by(Session.last_seen_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return ok(
        [
            {
                "id": s.id,
                "method": s.method,
                "ip": s.ip,
                "user_agent": s.user_agent,
                "created_at": s.created_at,
                "last_seen_at": s.last_seen_at,
                "current": s.id == me.session.id,
            }
            for s in rows
        ],
        request,
    )


@router.delete("/sessions/{session_id}")
async def revoke_session(
    session_id: UUID,
    request: Request,
    me: CurrentUser = Depends(current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    result = await db.execute(
        update(Session)
        .where(Session.id == session_id, Session.user_id == me.id, Session.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    if not result.rowcount:  # type: ignore[attr-defined]
        raise not_found("Session")
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="auth.session_revoked",
        entity_type="session",
        entity_id=session_id,
        ip=client_ip(request),
    )
    return ok({"revoked": True}, request)
