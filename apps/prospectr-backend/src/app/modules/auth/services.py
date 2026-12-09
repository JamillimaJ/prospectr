"""Sign-in: passkeys first, TOTP as fallback, recovery codes, sessions (FR-SEC-007, 010).

There is no registration path. An account exists only because a Super Admin
invited it or the bootstrap command created it (FR-SEC-002).
"""

import json
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pyotp
from fastapi import Request
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from app.config.settings import get_settings
from app.db.models import (
    AuthChallenge,
    Invite,
    RecoveryCode,
    Session,
    Tenant,
    User,
    UserDevice,
    WebAuthnCredential,
)
from app.db.session import set_context, transaction
from app.error.app_error import AppError
from app.modules.audit_log import services as audit
from app.modules.email import services as email
from app.shared import crypto
from app.shared.deps import DEVICE_COOKIE, client_ip
from app.shared.permissions import ROLE_LABELS, permissions_for
from app.shared.security import (
    hash_token,
    new_recovery_codes,
    new_token,
)

CHALLENGE_TTL = timedelta(minutes=5)
BAD_CREDENTIALS = AppError(401, "INVALID_CREDENTIALS", "That sign-in did not work")


def _now() -> datetime:
    return datetime.now(UTC)


# ---- sessions ----


@dataclass(frozen=True)
class Started:
    """What a new session hands the browser. Only hashes of these are stored."""

    token: str
    csrf: str
    device: str


async def _recognise_device(db: AsyncSession, user: User, device: str, request: Request) -> None:
    """Remember this browser for the account, and warn the owner when it is new.

    The very first device is the one the invite was accepted on, so it raises no alarm.
    """
    now = _now()
    user_agent = (request.headers.get("user-agent") or "")[:300]
    known = (
        await db.execute(select(func.count()).select_from(UserDevice).where(UserDevice.user_id == user.id))
    ).scalar_one()
    inserted = (
        await db.execute(
            insert(UserDevice)
            .values(
                tenant_id=user.tenant_id,
                user_id=user.id,
                device_hash=hash_token(device),
                user_agent=user_agent,
            )
            .on_conflict_do_update(
                index_elements=["user_id", "device_hash"],
                set_={"last_seen_at": now, "user_agent": user_agent},
            )
            .returning(UserDevice.first_seen_at, UserDevice.last_seen_at)
        )
    ).one()
    is_new = inserted.first_seen_at == inserted.last_seen_at
    if not (is_new and known):
        return
    await audit.record(
        db,
        tenant_id=user.tenant_id,
        actor=user,
        action="auth.new_device",
        entity_type="user",
        entity_id=user.id,
        ip=client_ip(request),
        diff={"user_agent": user_agent},
    )
    await email.queue(
        db,
        tenant_id=user.tenant_id,
        to_email=user.email,
        to_name=user.full_name,
        template="new_device",
        context={
            "when": now.strftime("%d %b %Y, %H:%M UTC"),
            "user_agent": user_agent or "unknown",
            "ip": client_ip(request),
            "account_url": f"{get_settings().admin_origin}/account",
        },
        related_type="user",
        related_id=user.id,
    )


async def start_session(db: AsyncSession, user: User, method: str, request: Request) -> Started:
    """Create a session bound to this browser's device cookie (FR-SEC-010)."""
    settings = get_settings()
    token, csrf = new_token(), new_token(24)
    device = request.cookies.get(DEVICE_COOKIE) or ""
    if not 32 <= len(device) <= 128:
        device = new_token()
    await _recognise_device(db, user, device, request)
    now = _now()
    db.add(
        Session(
            tenant_id=user.tenant_id,
            user_id=user.id,
            token_hash=hash_token(token),
            csrf_hash=hash_token(csrf),
            method=method,
            device_hash=hash_token(device),
            ip=client_ip(request),
            user_agent=(request.headers.get("user-agent") or "")[:300],
            last_seen_at=now,
            auth_at=now,
            expires_at=now + timedelta(hours=settings.session_absolute_hours),
        )
    )
    user.last_login_at = now
    await audit.record(
        db,
        tenant_id=user.tenant_id,
        actor=user,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        ip=client_ip(request),
        diff={"method": method},
    )
    return Started(token=token, csrf=csrf, device=device)


async def user_profile(db: AsyncSession, user: User, session: Session) -> dict[str, Any]:
    settings = get_settings()
    passkeys = (
        await db.execute(
            select(func.count()).select_from(WebAuthnCredential).where(WebAuthnCredential.user_id == user.id)
        )
    ).scalar_one()
    tenant = (await db.execute(select(Tenant).where(Tenant.id == user.tenant_id))).scalar_one()
    fresh_until = session.auth_at + timedelta(minutes=settings.step_up_minutes)
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "role_label": ROLE_LABELS[user.role],
        "permissions": sorted(permissions_for(user.role)),
        "tenant": {"id": tenant.id, "name": tenant.name},
        "has_totp": user.totp_confirmed_at is not None,
        "passkey_count": passkeys,
        "session": {
            "id": session.id,
            "method": session.method,
            "expires_at": session.expires_at,
            "step_up_fresh_until": fresh_until,
        },
    }


# ---- challenges ----


async def _save_challenge(
    db: AsyncSession, purpose: str, challenge: bytes, user_id: UUID | None = None
) -> UUID:
    row = AuthChallenge(
        purpose=purpose, challenge=challenge, user_id=user_id, expires_at=_now() + CHALLENGE_TTL
    )
    db.add(row)
    await db.execute(delete(AuthChallenge).where(AuthChallenge.expires_at < _now()))
    await db.flush()
    return row.id


async def _take_challenge(challenge_id: UUID, purpose: str) -> AuthChallenge:
    """Challenges are single use: read it and delete it in one step.

    This commits on its own. A failed verification rolls the request back, and
    the challenge must stay spent, or the same assertion could be tried again.
    """
    async with transaction() as db:
        row = (
            await db.execute(
                delete(AuthChallenge)
                .where(AuthChallenge.id == challenge_id, AuthChallenge.purpose == purpose)
                .returning(AuthChallenge)
            )
        ).scalar_one_or_none()
    if row is None or row.expires_at < _now():
        raise AppError(400, "CHALLENGE_EXPIRED", "That request expired. Start again.")
    return row


# ---- passkeys ----


async def passkey_registration_options(db: AsyncSession, user: User) -> dict[str, Any]:
    settings = get_settings()
    existing = (
        (
            await db.execute(
                select(WebAuthnCredential.credential_id).where(WebAuthnCredential.user_id == user.id)
            )
        )
        .scalars()
        .all()
    )
    options = generate_registration_options(
        rp_id=settings.rp_id,
        rp_name=settings.rp_name,
        user_id=user.id.bytes,
        user_name=user.email,
        user_display_name=user.full_name or user.email,
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.REQUIRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=[PublicKeyCredentialDescriptor(id=c) for c in existing],
    )
    challenge_id = await _save_challenge(db, "register", options.challenge, user.id)
    return {"challenge_id": challenge_id, "options": json.loads(options_to_json(options))}


async def passkey_register(
    db: AsyncSession, user: User, challenge_id: UUID, credential: dict[str, Any], name: str
) -> WebAuthnCredential:
    settings = get_settings()
    challenge = await _take_challenge(challenge_id, "register")
    if challenge.user_id != user.id:
        raise AppError(400, "CHALLENGE_EXPIRED", "That request expired. Start again.")
    try:
        verified = verify_registration_response(
            credential=credential,
            expected_challenge=challenge.challenge,
            expected_origin=settings.admin_origin,
            expected_rp_id=settings.rp_id,
            require_user_verification=True,
        )
    except Exception as exc:
        raise AppError(400, "PASSKEY_REJECTED", "The passkey could not be verified") from exc
    row = WebAuthnCredential(
        tenant_id=user.tenant_id,
        user_id=user.id,
        credential_id=verified.credential_id,
        public_key=verified.credential_public_key,
        sign_count=verified.sign_count,
        name=name.strip()[:60] or "Passkey",
    )
    db.add(row)
    await db.flush()
    return row


async def passkey_authentication_options(db: AsyncSession, purpose: str) -> dict[str, Any]:
    """Usernameless: the authenticator offers whichever passkeys it holds for this site."""
    settings = get_settings()
    options = generate_authentication_options(
        rp_id=settings.rp_id, user_verification=UserVerificationRequirement.REQUIRED
    )
    challenge_id = await _save_challenge(db, purpose, options.challenge)
    return {"challenge_id": challenge_id, "options": json.loads(options_to_json(options))}


async def passkey_authenticate(
    db: AsyncSession, challenge_id: UUID, credential: dict[str, Any], purpose: str
) -> User:
    """Verify an assertion and return its user. The caller must be in the 'auth' context."""
    settings = get_settings()
    challenge = await _take_challenge(challenge_id, purpose)
    try:
        credential_id = base64url_to_bytes(str(credential["id"]))
    except Exception as exc:
        raise BAD_CREDENTIALS from exc
    row = (
        await db.execute(
            select(WebAuthnCredential, User)
            .join(User, User.id == WebAuthnCredential.user_id)
            .where(WebAuthnCredential.credential_id == credential_id)
        )
    ).first()
    if row is None:
        raise BAD_CREDENTIALS
    stored, user = row[0], row[1]
    if user.status != "active":
        raise BAD_CREDENTIALS
    try:
        verified = verify_authentication_response(
            credential=credential,
            expected_challenge=challenge.challenge,
            expected_origin=settings.admin_origin,
            expected_rp_id=settings.rp_id,
            credential_public_key=stored.public_key,
            credential_current_sign_count=stored.sign_count,
            require_user_verification=True,
        )
    except Exception as exc:
        raise BAD_CREDENTIALS from exc
    stored.sign_count = verified.new_sign_count
    stored.last_used_at = _now()
    return user


# ---- TOTP and recovery codes ----


def totp_uri(user: User, secret: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name=get_settings().rp_name)


def totp_aad(user_id: UUID) -> str:
    """Binds a sealed secret to its own row, so it cannot be copied onto another account."""
    return f"user.totp_secret:{user_id}"


async def begin_totp(user: User) -> dict[str, str]:
    """Store a pending secret. It only counts once a code from it is confirmed."""
    secret = pyotp.random_base32()
    user.totp_secret_enc = await crypto.encrypt(secret, totp_aad(user.id))
    user.totp_confirmed_at = None
    return {"secret": secret, "otpauth_uri": totp_uri(user, secret)}


async def check_totp(user: User, code: str, *, require_confirmed: bool = True) -> bool:
    if not user.totp_secret_enc or (require_confirmed and not user.totp_confirmed_at):
        return False
    code = code.replace(" ", "")
    if not (code.isdigit() and len(code) == 6):
        return False
    try:
        secret = await crypto.decrypt(user.totp_secret_enc, totp_aad(user.id))
    except crypto.CryptoError:
        return False
    return bool(pyotp.TOTP(secret).verify(code, valid_window=1))


async def use_recovery_code(db: AsyncSession, user: User, code: str) -> bool:
    result = await db.execute(
        update(RecoveryCode)
        .where(
            RecoveryCode.user_id == user.id,
            RecoveryCode.code_hash == hash_token(code.strip().lower()),
            RecoveryCode.used_at.is_(None),
        )
        .values(used_at=_now())
    )
    return bool(result.rowcount)  # type: ignore[attr-defined]


async def issue_recovery_codes(db: AsyncSession, user: User) -> list[str]:
    """Replace every existing code. The plain codes are shown once and never stored."""
    await db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    codes = new_recovery_codes()
    db.add_all(
        RecoveryCode(tenant_id=user.tenant_id, user_id=user.id, code_hash=hash_token(c)) for c in codes
    )
    return codes


async def verify_second_factor(db: AsyncSession, user: User, code: str) -> str | None:
    """Return the method that matched ('totp' or 'recovery_code'), or None."""
    if await check_totp(user, code):
        return "totp"
    if await use_recovery_code(db, user, code):
        return "recovery_code"
    return None


# ---- invites ----


async def find_invite(db: AsyncSession, token: str) -> tuple[Invite, User]:
    """Look an invite up by its token and pin the transaction to its tenant."""
    await set_context(db, context="auth")
    row = (
        await db.execute(
            select(Invite, User)
            .join(User, User.id == Invite.user_id)
            .where(Invite.token_hash == hash_token(token))
        )
    ).first()
    invalid = AppError(404, "INVITE_INVALID", "This invite link is no longer valid")
    if row is None:
        raise invalid
    invite, user = row[0], row[1]
    if invite.accepted_at or invite.revoked_at or invite.expires_at < _now():
        raise invalid
    if user.status != "invited":
        raise invalid
    return invite, user


async def accept_invite(
    db: AsyncSession, invite: Invite, user: User, full_name: str, method: str, request: Request
) -> list[str]:
    """Activate the account and hand back its recovery codes."""
    user.full_name = full_name.strip()[:120]
    user.status = "active"
    invite.accepted_at = _now()
    codes = await issue_recovery_codes(db, user)
    await audit.record(
        db,
        tenant_id=user.tenant_id,
        actor=user,
        action="auth.invite_accepted",
        entity_type="user",
        entity_id=user.id,
        ip=client_ip(request),
        diff={"method": method, "role": user.role},
    )
    return codes
