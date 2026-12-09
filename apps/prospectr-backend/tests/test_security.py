"""FR-SEC-003, FR-OPS-003, FR-OPS-004: row-level security and the immutable audit log."""

from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.db.session import SessionFactory, transaction
from app.shared.ssrf import BlockedTarget, assert_public_url, normalize_url
from tests.conftest import Admin

TENANT_TABLES = [
    "users", "webauthn_credentials", "recovery_codes", "invites", "sessions", "organizations",
    "jobs", "lead_audits", "evidence", "inbound_inquiries", "consent_log", "suppressions",
    "provenance", "site_events", "audit_log", "tenants",
    "tenant_domains", "usage_counters", "user_devices", "audit_pages", "ad_checks", "email_messages",
    "redirects", "not_found_hits", "experiments", "uploads", "proxies", "audit_anchors", "dsar_requests",
]  # fmt: skip


async def test_app_role_cannot_bypass_row_level_security() -> None:
    async with SessionFactory() as db:
        role = (
            await db.execute(text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user"))
        ).one()
        assert role == (False, False)


async def test_every_tenant_table_has_forced_row_level_security() -> None:
    async with SessionFactory() as db:
        rows = (
            await db.execute(
                text(
                    "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class "
                    "WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'"
                )
            )
        ).all()
    state = {r.relname: (r.relrowsecurity, r.relforcerowsecurity) for r in rows}
    for table in TENANT_TABLES:
        assert state[table] == (True, True), table
    # Anything new must be listed here or deliberately exempted below.
    # The last two hold no tenant data: a breaker is keyed by dependency, politeness by host.
    exempt = {
        "alembic_version",
        "auth_challenges",
        "rate_limits",
        "workers",
        "circuit_breakers",
        "host_politeness",
    }
    assert set(state) - set(TENANT_TABLES) == exempt


async def test_with_no_tenant_set_nothing_is_visible(super_admin: Admin) -> None:
    async with transaction() as db:
        for table in TENANT_TABLES:
            count = (await db.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one()
            assert count == 0, table


async def test_one_tenant_cannot_read_or_write_another(super_admin: Admin) -> None:
    async with transaction(context="system") as db:
        other = (
            await db.execute(
                text("INSERT INTO tenants (name, slug) VALUES ('Other', :s) RETURNING id"),
                {"s": f"other-{uuid4().hex[:8]}"},
            )
        ).scalar_one()
    async with transaction(tenant_id=other) as db:
        await db.execute(
            text("INSERT INTO suppressions (tenant_id, identifier_hash, identifier_hint, reason) "
                 "VALUES (:t, 'h', 'x', 'manual')"), {"t": other},
        )  # fmt: skip

    mine = (await super_admin.get("/auth/me")).json()["data"]["tenant"]["id"]
    async with transaction(tenant_id=mine) as db:
        assert (
            await db.execute(text("SELECT count(*) FROM suppressions WHERE identifier_hash = 'h'"))
        ).scalar_one() == 0
        assert (await db.execute(text("SELECT count(*) FROM tenants"))).scalar_one() == 1
        updated = await db.execute(
            text("UPDATE suppressions SET reason = 'legal' WHERE identifier_hash = 'h'")
        )
        assert updated.rowcount == 0  # type: ignore[attr-defined]

    # Writing a row that claims another tenant is refused outright.
    with pytest.raises(DBAPIError, match="row-level security"):
        async with transaction(tenant_id=mine) as db:
            await db.execute(
                text("INSERT INTO suppressions (tenant_id, identifier_hash, identifier_hint, reason) "
                     "VALUES (:t, 'h2', 'x', 'manual')"), {"t": other},
            )  # fmt: skip


async def test_public_role_can_insert_inquiries_and_nothing_else(super_admin: Admin) -> None:
    tenant = (await super_admin.get("/auth/me")).json()["data"]["tenant"]["id"]
    async with transaction(tenant_id=tenant) as db:
        await db.execute(text("SET LOCAL ROLE prospectr_public"))
        await db.execute(
            text("INSERT INTO inbound_inquiries (tenant_id, name, email, consent) "
                 "VALUES (:t, 'A', 'a@example.com', true)"), {"t": tenant},
        )  # fmt: skip
    for statement in (
        "SELECT * FROM inbound_inquiries",
        "UPDATE inbound_inquiries SET status = 'spam'",
        "DELETE FROM inbound_inquiries",
        "SELECT * FROM users",
        "INSERT INTO jobs (tenant_id, type) VALUES (app_tenant(), 'x')",
    ):
        with pytest.raises(DBAPIError, match="permission denied"):
            async with transaction(tenant_id=tenant) as db:
                await db.execute(text("SET LOCAL ROLE prospectr_public"))
                await db.execute(text(statement))


async def test_audit_log_rejects_update_delete_and_truncate(super_admin: Admin) -> None:
    tenant = (await super_admin.get("/auth/me")).json()["data"]["tenant"]["id"]
    for statement in (
        "UPDATE audit_log SET action = 'tampered'",
        "DELETE FROM audit_log",
        "TRUNCATE audit_log",
    ):
        with pytest.raises(DBAPIError, match="permission denied|append-only"):
            async with transaction(tenant_id=tenant) as db:
                await db.execute(text(statement))


async def test_even_the_owner_role_cannot_rewrite_the_audit_log() -> None:
    import psycopg

    from tests.conftest import OWNER

    with psycopg.connect(f"{OWNER}/prospectr_test", autocommit=True) as conn:
        for statement in (
            "UPDATE audit_log SET action = 'x'",
            "DELETE FROM audit_log",
            "TRUNCATE audit_log",
        ):
            with pytest.raises(psycopg.errors.InsufficientPrivilege, match="append-only"):
                conn.execute(statement)


async def test_audit_log_chain_verifies_and_detects_tampering(super_admin: Admin) -> None:
    await super_admin.post("/suppressions", {"identifier": "chain@example.com"})
    result = (await super_admin.get("/audit-log/verify")).json()["data"]
    assert result["intact"] is True and result["entries"] >= 3

    entries = (await super_admin.get("/audit-log")).json()["data"]
    assert entries[0]["prev_hash"] == entries[1]["hash"], "each entry carries the previous hash"
    assert {"auth.login", "suppression.added"} <= {e["action"] for e in entries}

    # Forge a change the only way possible: as the owner, with the guard trigger off.
    import psycopg

    from tests.conftest import OWNER

    tenant = (await super_admin.get("/auth/me")).json()["data"]["tenant"]["id"]
    with psycopg.connect(f"{OWNER}/prospectr_test", autocommit=True) as conn:
        conn.execute("ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_change")
        try:
            conn.execute(
                "UPDATE audit_log SET actor_label = 'someone else' WHERE tenant_id = %s AND seq = 2",
                (tenant,),
            )
            tampered = (await super_admin.get("/audit-log/verify")).json()["data"]
            assert tampered["intact"] is False and tampered["first_broken_seq"] == 2
        finally:
            conn.execute(
                "UPDATE audit_log SET actor_label = %s WHERE tenant_id = %s AND seq = 2",
                (entries[-2]["actor"] if len(entries) > 1 else "", tenant),
            )
            conn.execute("ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_change")


async def test_non_admins_see_only_their_own_audit_entries(super_admin: Admin) -> None:
    from tests.conftest import invite

    sdr = await invite(super_admin, "sdr")
    await sdr.post("/suppressions", {"identifier": "mine@example.com"})
    entries = (await sdr.get("/audit-log")).json()["data"]
    assert entries and all(e["actor"] == sdr.email for e in entries)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/", "http://localhost/", "http://10.0.0.5/", "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "ftp://example.com/",
        "file:///etc/passwd", "http://example.com:5544/", "http://user:pw@example.com/",
        "http://2130706433/", "intranet",
    ],
)  # fmt: skip
def test_non_public_targets_are_refused_before_any_request(url: str) -> None:
    with pytest.raises(BlockedTarget):
        normalize_url(url)


async def test_hostnames_that_resolve_internally_are_refused() -> None:
    with pytest.raises(BlockedTarget):
        await assert_public_url("http://localhost.localdomain/")
    assert normalize_url("Example.com") == "https://example.com/"
