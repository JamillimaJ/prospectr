"""Operator commands. Run with `python -m app.cli <command>`.

bootstrap-admin EMAIL [NAME]   Create the default tenant and its first Super Admin,
                               then print a one-time link to set up a passkey.
                               Run it again for the same email to get a fresh link.
"""

import asyncio
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select

from app.config.settings import get_settings
from app.db.models import Tenant, User
from app.db.session import set_context, transaction
from app.modules.audit_log import services as audit
from app.modules.users.routes import create_invite, invite_link


async def bootstrap_admin(email: str, name: str) -> str:
    settings = get_settings()
    # Hold this address to the same rule as the invite API, so the first admin is
    # never an account the rest of the system would refuse to recognise.
    try:
        email = TypeAdapter(EmailStr).validate_python(email.strip()).lower()
    except ValidationError as exc:
        raise SystemExit(f"{email!r} is not a usable email address. Use a real mailbox domain.") from exc
    async with transaction(context="system") as db:
        tenant = (
            await db.execute(select(Tenant).where(Tenant.slug == settings.default_tenant_slug))
        ).scalar_one_or_none()
        if tenant is None:
            tenant = Tenant(name=settings.rp_name, slug=settings.default_tenant_slug)
            db.add(tenant)
            await db.flush()

        await set_context(db, context="auth")
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        await set_context(db, tenant_id=tenant.id)
        if user is None:
            user = User(tenant_id=tenant.id, email=email, full_name=name, role="super_admin")
            db.add(user)
            await db.flush()
        elif user.tenant_id != tenant.id or user.role != "super_admin":
            raise SystemExit(f"{email} already exists and is not a Super Admin of this tenant.")
        elif user.status != "invited":
            raise SystemExit(f"{email} is already active. Sign in, or have another Super Admin help.")
        _, token = await create_invite(db, user, None)
        await audit.record(
            db,
            tenant_id=tenant.id,
            actor_label="bootstrap command",
            action="user.bootstrap_invited",
            entity_type="user",
            entity_id=user.id,
            diff={"email": email, "role": "super_admin"},
        )
    return invite_link(token)


def main() -> None:
    args = sys.argv[1:]
    if len(args) >= 2 and args[0] == "bootstrap-admin":
        link = asyncio.run(bootstrap_admin(args[1], " ".join(args[2:])))
        print("\nOpen this link in your browser to set up your sign-in.")
        print(f"It works once and expires in {get_settings().invite_ttl_hours} hours.\n")
        print(f"  {link}\n")
        return
    print(__doc__)
    raise SystemExit(2)


if __name__ == "__main__":
    main()
