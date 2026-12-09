"""Team management: invite, change role, disable (FR-SEC-002, FR-SEC-005). Super Admin only."""

from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import Invite, Session, User
from app.db.session import set_context
from app.error.app_error import AppError, not_found
from app.modules.audit_log import services as audit
from app.modules.email import services as mail
from app.shared.deps import CurrentUser, client_ip, get_db, ok, recent_auth, require
from app.shared.permissions import ROLE_LABELS
from app.shared.security import hash_token, new_token

router = APIRouter(tags=["users"])

Role = Literal["super_admin", "scraper_operator", "sdr", "delivery"]


class InviteBody(BaseModel):
    email: EmailStr
    role: Role
    full_name: str = Field(default="", max_length=120)


class UserPatch(BaseModel):
    role: Role | None = None
    status: Literal["active", "disabled"] | None = None


def invite_link(token: str) -> str:
    return f"{get_settings().admin_origin}/accept-invite?token={token}"


async def create_invite(db: AsyncSession, user: User, invited_by: UUID | None) -> tuple[Invite, str]:
    """Issue a fresh single-use link for a user who has not activated yet."""
    token = new_token()
    await db.execute(
        update(Invite)
        .where(Invite.user_id == user.id, Invite.accepted_at.is_(None), Invite.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    invite = Invite(
        tenant_id=user.tenant_id,
        user_id=user.id,
        token_hash=hash_token(token),
        invited_by=invited_by,
        expires_at=datetime.now(UTC) + timedelta(hours=get_settings().invite_ttl_hours),
    )
    db.add(invite)
    await db.flush()
    return invite, token


async def send_invite(db: AsyncSession, user: User, token: str, inviter: User) -> None:
    """Email the single-use link. The inviter also sees it once, in case mail is not set up."""
    await mail.queue(
        db,
        tenant_id=user.tenant_id,
        to_email=user.email,
        to_name=user.full_name,
        template="invite",
        context={
            "inviter": inviter.full_name or inviter.email,
            "role": ROLE_LABELS[user.role],
            "ttl_hours": get_settings().invite_ttl_hours,
            "link": invite_link(token),
        },
        related_type="user",
        related_id=user.id,
    )


def _user_out(user: User, pending_invite_expires: datetime | None = None) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "role_label": ROLE_LABELS[user.role],
        "status": user.status,
        "has_totp": user.totp_confirmed_at is not None,
        "last_login_at": user.last_login_at,
        "created_at": user.created_at,
        "invite_expires_at": pending_invite_expires,
    }


@router.get("/users")
async def list_users(
    request: Request,
    me: CurrentUser = Depends(require("users.manage")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    pending = (
        select(Invite.user_id, func.max(Invite.expires_at).label("expires_at"))
        .where(Invite.accepted_at.is_(None), Invite.revoked_at.is_(None))
        .group_by(Invite.user_id)
        .subquery()
    )
    rows = (
        await db.execute(
            select(User, pending.c.expires_at)
            .outerjoin(pending, pending.c.user_id == User.id)
            .order_by(User.created_at)
        )
    ).all()
    return ok([_user_out(u, expires) for u, expires in rows], request)


@router.post("/users/invite", status_code=201)
async def invite_user(
    body: InviteBody,
    request: Request,
    me: CurrentUser = Depends(require("users.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    email = body.email.lower()
    # Emails are unique across tenants, so the check must look past this tenant.
    await set_context(db, context="auth")
    exists = (await db.execute(select(User.id).where(User.email == email))).scalar_one_or_none()
    await set_context(db, tenant_id=me.tenant_id)
    if exists:
        raise AppError(409, "EMAIL_TAKEN", "Someone with that email already has an account")
    user = User(tenant_id=me.tenant_id, email=email, full_name=body.full_name.strip(), role=body.role)
    db.add(user)
    await db.flush()
    _, token = await create_invite(db, user, me.id)
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="user.invited",
        entity_type="user",
        entity_id=user.id,
        ip=client_ip(request),
        diff={"email": email, "role": body.role},
    )
    await send_invite(db, user, token, me.user)
    return ok(
        {"user": _user_out(user), "invite_link": invite_link(token), "emailed": mail.configured()}, request
    )


@router.post("/users/{user_id}/reinvite")
async def reinvite_user(
    user_id: UUID,
    request: Request,
    me: CurrentUser = Depends(require("users.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise not_found("User")
    if user.status != "invited":
        raise AppError(409, "ALREADY_ACTIVE", "This person has already accepted their invite")
    _, token = await create_invite(db, user, me.id)
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="user.reinvited",
        entity_type="user",
        entity_id=user.id,
        ip=client_ip(request),
    )
    await send_invite(db, user, token, me.user)
    return ok(
        {"user": _user_out(user), "invite_link": invite_link(token), "emailed": mail.configured()}, request
    )


@router.patch("/users/{user_id}")
async def update_user(
    user_id: UUID,
    body: UserPatch,
    request: Request,
    me: CurrentUser = Depends(require("users.manage")),
    _fresh: CurrentUser = Depends(recent_auth),
    db: AsyncSession = Depends(get_db),
) -> Any:
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise not_found("User")
    if user.id == me.id:
        raise AppError(409, "SELF_CHANGE", "Ask another Super Admin to change your own account")

    changes: dict[str, Any] = {}
    if body.role and body.role != user.role:
        changes["role"] = {"from": user.role, "to": body.role}
    if body.status and body.status != user.status:
        if user.status == "invited":
            raise AppError(409, "NOT_ACTIVE", "This person has not accepted their invite yet")
        changes["status"] = {"from": user.status, "to": body.status}
    if not changes:
        return ok(_user_out(user), request)

    # Never leave the tenant without an active Super Admin.
    demoting = user.role == "super_admin" and (
        "role" in changes or changes.get("status", {}).get("to") == "disabled"
    )
    if demoting and user.status == "active":
        others = (
            await db.execute(
                select(func.count())
                .select_from(User)
                .where(User.role == "super_admin", User.status == "active", User.id != user.id)
            )
        ).scalar_one()
        if others == 0:
            raise AppError(409, "LAST_SUPER_ADMIN", "There must be at least one Super Admin")

    if "role" in changes:
        user.role = changes["role"]["to"]
    if "status" in changes:
        user.status = changes["status"]["to"]
    # A changed role or a disabled account must not keep working on an old session.
    await db.execute(
        update(Session)
        .where(Session.user_id == user.id, Session.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    await audit.record(
        db,
        tenant_id=me.tenant_id,
        actor=me.user,
        action="user.updated",
        entity_type="user",
        entity_id=user.id,
        ip=client_ip(request),
        diff=changes,
    )
    return ok(_user_out(user), request)
