"""FR-SEC-001, 002, 005, 007, 010: the gate, invites, passkeys, TOTP, sessions, roles."""

from uuid import uuid4

import pyotp
from httpx import AsyncClient

from app.cli import bootstrap_admin
from tests.conftest import API, Admin, invite, new_client
from tests.soft_authenticator import SoftAuthenticator

ADMIN_ROUTES = [
    "/auth/me", "/users", "/audit-log", "/audits", "/workers", "/jobs", "/inquiries",
    "/suppressions", "/consent-log", "/dashboard/summary",
]  # fmt: skip


async def test_every_admin_route_refuses_anonymous_callers(anon: AsyncClient) -> None:
    for route in ADMIN_ROUTES:
        response = await anon.get(API + route)
        assert response.status_code == 401, route
        assert response.json()["error"]["code"] == "UNAUTHENTICATED"


async def test_there_is_no_way_to_register(anon: AsyncClient) -> None:
    for path in ("/auth/register", "/auth/signup", "/users"):
        response = await anon.post(API + path, json={"email": "x@example.com"})
        assert response.status_code in (401, 404, 405), path
    # An unknown invite token unlocks nothing.
    assert (await anon.get(f"{API}/auth/invites/{'x' * 43}")).status_code == 404


async def test_invite_passkey_sign_in_and_sign_out() -> None:
    link = await bootstrap_admin(f"pk-{uuid4().hex[:8]}@example.com", "Passkey Owner")
    token = link.split("token=")[1]
    device = SoftAuthenticator()

    async with new_client() as client:
        options = await client.post(
            f"{API}/auth/invites/{token}/passkey/options", json={"full_name": "Passkey Owner"}
        )
        assert options.status_code == 200, options.text
        body = options.json()["data"]
        assert body["options"]["authenticatorSelection"]["userVerification"] == "required"
        verified = await client.post(
            f"{API}/auth/invites/{token}/passkey/verify",
            json={
                "challenge_id": body["challenge_id"],
                "credential": device.register(body["options"]),
                "full_name": "Passkey Owner",
                "name": "Test key",
            },
        )
        assert verified.status_code == 200, verified.text
        assert len(verified.json()["data"]["recovery_codes"]) == 8
        me = (await client.get(f"{API}/auth/me")).json()["data"]
        assert me["role"] == "super_admin" and me["passkey_count"] == 1

        # The invite is single use.
        assert (await client.get(f"{API}/auth/invites/{token}")).status_code == 404

    async with new_client() as client:
        options = (await client.post(f"{API}/auth/passkey/login/options")).json()["data"]
        login = await client.post(
            f"{API}/auth/passkey/login/verify",
            json={
                "challenge_id": options["challenge_id"],
                "credential": device.authenticate(options["options"]),
            },
        )
        assert login.status_code == 200, login.text
        assert (await client.get(f"{API}/auth/me")).status_code == 200

        admin = Admin(client, "", "")
        assert (await admin.post("/auth/logout")).status_code == 200
        assert (await client.get(f"{API}/auth/me")).status_code == 401


async def test_passkey_from_another_origin_is_rejected() -> None:
    link = await bootstrap_admin(f"pk-{uuid4().hex[:8]}@example.com", "Owner")
    token = link.split("token=")[1]
    device = SoftAuthenticator()
    async with new_client() as client:
        body = (
            await client.post(f"{API}/auth/invites/{token}/passkey/options", json={"full_name": "Owner"})
        ).json()["data"]
        await client.post(
            f"{API}/auth/invites/{token}/passkey/verify",
            json={
                "challenge_id": body["challenge_id"],
                "credential": device.register(body["options"]),
                "full_name": "Owner",
            },
        )
    async with new_client() as client:
        options = (await client.post(f"{API}/auth/passkey/login/options")).json()["data"]
        phished = device.authenticate(options["options"], origin="http://evil.example")
        response = await client.post(
            f"{API}/auth/passkey/login/verify",
            json={"challenge_id": options["challenge_id"], "credential": phished},
        )
        assert response.status_code == 401
        # The challenge was consumed by the failed attempt: it cannot be replayed.
        replay = await client.post(
            f"{API}/auth/passkey/login/verify",
            json={
                "challenge_id": options["challenge_id"],
                "credential": device.authenticate(options["options"]),
            },
        )
        assert replay.status_code == 400


async def test_totp_fallback_and_recovery_code(super_admin: Admin) -> None:
    codes = (await super_admin.post("/auth/recovery-codes")).json()["data"]["recovery_codes"]

    async with new_client() as client:
        wrong = await client.post(
            f"{API}/auth/totp/login", json={"email": super_admin.email, "code": "000000"}
        )
        assert wrong.status_code == 401
        good = await client.post(
            f"{API}/auth/totp/login", json={"email": super_admin.email, "code": super_admin.code()}
        )
        assert good.status_code == 200

    async with new_client() as client:
        first = await client.post(
            f"{API}/auth/totp/login", json={"email": super_admin.email, "code": codes[0]}
        )
        assert first.status_code == 200
    async with new_client() as client:
        again = await client.post(
            f"{API}/auth/totp/login", json={"email": super_admin.email, "code": codes[0]}
        )
        assert again.status_code == 401, "a recovery code works once"


async def test_sign_in_attempts_are_rate_limited(super_admin: Admin) -> None:
    async with new_client() as client:
        statuses = [
            (
                await client.post(
                    f"{API}/auth/totp/login", json={"email": super_admin.email, "code": "000000"}
                )
            ).status_code
            for _ in range(8)
        ]
    assert statuses[:6] == [401] * 6
    assert statuses[6:] == [429, 429]


async def test_mutations_need_the_csrf_token(super_admin: Admin) -> None:
    response = await super_admin.client.post(f"{API}/auth/logout")
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "CSRF_FAILED"


async def test_roles_get_only_their_own_permissions(super_admin: Admin) -> None:
    operator = await invite(super_admin, "scraper_operator")
    sdr = await invite(super_admin, "sdr")
    delivery = await invite(super_admin, "delivery")

    assert (await operator.get("/users")).status_code == 403
    assert (await operator.get("/workers")).status_code == 200
    assert (await operator.get("/suppressions")).status_code == 403
    assert (await operator.post("/audits", {"url": "localhost"})).status_code == 422  # allowed, bad URL

    assert (await sdr.get("/users")).status_code == 403
    assert (await sdr.get("/inquiries")).status_code == 200
    assert (await sdr.post("/suppressions", {"identifier": "a@b.com"})).status_code == 201
    assert (await sdr.get("/audit-log/verify")).status_code == 403

    assert (await delivery.get("/inquiries")).status_code == 200
    assert (await delivery.get("/audits")).status_code == 403
    assert (await delivery.get("/audit-log")).status_code == 403


async def test_changing_a_role_ends_that_persons_sessions(super_admin: Admin) -> None:
    sdr = await invite(super_admin, "sdr")
    users = (await super_admin.get("/users")).json()["data"]
    target = next(u for u in users if u["email"] == sdr.email)

    changed = await super_admin.patch(f"/users/{target['id']}", {"role": "delivery"})
    assert changed.status_code == 200 and changed.json()["data"]["role"] == "delivery"
    assert (await sdr.get("/auth/me")).status_code == 401

    disabled = await super_admin.patch(f"/users/{target['id']}", {"status": "disabled"})
    assert disabled.status_code == 200
    async with new_client() as client:
        login = await client.post(f"{API}/auth/totp/login", json={"email": sdr.email, "code": sdr.code()})
        assert login.status_code == 401


async def test_sensitive_actions_need_a_fresh_sign_in(super_admin: Admin) -> None:
    from sqlalchemy import text

    from app.db.session import transaction

    async with transaction(context="auth") as db:
        await db.execute(
            text(
                "UPDATE sessions SET auth_at = now() - interval '1 hour' "
                "WHERE user_id = (SELECT id FROM users WHERE email = :e)"
            ),
            {"e": super_admin.email},
        )
    body = {"email": f"late-{uuid4().hex[:6]}@example.com", "role": "sdr"}
    stale = await super_admin.post("/users/invite", body)
    assert stale.status_code == 403 and stale.json()["error"]["code"] == "STEP_UP_REQUIRED"

    assert (await super_admin.post("/auth/step-up/totp", {"code": super_admin.code()})).status_code == 200
    assert (await super_admin.post("/users/invite", body)).status_code == 201


async def test_the_last_super_admin_cannot_be_removed(super_admin: Admin) -> None:
    me = (await super_admin.get("/auth/me")).json()["data"]
    response = await super_admin.patch(f"/users/{me['id']}", {"role": "sdr"})
    assert response.status_code == 409


async def test_totp_secret_is_stored_encrypted(super_admin: Admin) -> None:
    from sqlalchemy import text

    from app.db.session import transaction

    async with transaction(context="auth") as db:
        stored = (
            await db.execute(
                text("SELECT totp_secret_enc FROM users WHERE email = :e"), {"e": super_admin.email}
            )
        ).scalar_one()
    assert super_admin.secret not in stored
    assert pyotp.TOTP(super_admin.secret).verify(super_admin.code())


async def test_second_bootstrap_for_an_active_admin_is_refused(super_admin: Admin) -> None:
    import pytest

    with pytest.raises(SystemExit):
        await bootstrap_admin(super_admin.email, "Again")


async def test_bootstrap_refuses_an_address_the_invite_api_would_refuse() -> None:
    import pytest

    with pytest.raises(SystemExit):
        await bootstrap_admin("owner@prospectr.local", "Owner")


async def test_code_sign_in_does_not_judge_the_address_format(anon: AsyncClient) -> None:
    # An odd-looking address is simply an unknown account: same answer as a wrong code.
    response = await anon.post(
        "/api/v1/auth/totp/login", json={"email": "who@intranet.local", "code": "000000"}
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"


async def test_validation_messages_are_written_for_people(super_admin: Admin) -> None:
    response = await super_admin.post("/users/invite", json={"email": "nope", "role": "sdr"})
    assert response.status_code == 422
    assert response.json()["error"]["details"] == [
        {"field": "email", "message": "Enter a valid email address."}
    ]
