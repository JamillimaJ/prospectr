"""The requirements finished in the completion pass: envelope crypto, device binding,
Brevo email, dead letters, DSAR, site tools, ad-spend detection, rule packs, upload scanning."""

import json
from uuid import UUID, uuid4

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import text

from app.db.models import Job
from app.db.session import transaction
from app.modules.ads import services as ads
from app.modules.audits.engine import packs
from app.modules.email import services as email
from app.modules.jobs import services as jobs
from app.modules.site.routes import significance
from app.shared import bot, crypto, scan
from app.worker.runner import WorkerProcess
from tests.conftest import API, Admin

# ---- FR-SEC-008: envelope encryption ----


async def test_envelope_binds_a_value_to_its_record_and_survives_rotation() -> None:
    old = crypto.LocalKeyring({1: b"a" * 32})
    crypto.use_provider(old)
    try:
        sealed = await crypto.encrypt("totp-secret", "user.totp_secret:1")
        assert sealed.startswith("pe1.local.") and "totp-secret" not in sealed
        assert await crypto.decrypt(sealed, "user.totp_secret:1") == "totp-secret"
        # Copied onto another record, the same ciphertext must not open.
        with pytest.raises(crypto.CryptoError):
            await crypto.decrypt(sealed, "user.totp_secret:2")

        crypto.use_provider(crypto.LocalKeyring({1: b"a" * 32, 2: b"b" * 32}))
        assert await crypto.needs_rewrap(sealed)
        rewrapped = await crypto.rewrap(sealed, "user.totp_secret:1")
        assert not await crypto.needs_rewrap(rewrapped)
        # Rotation rewraps the data key only: nonce and ciphertext are untouched.
        assert rewrapped.split(".")[3:] == sealed.split(".")[3:]
        # With the old key retired, the rewrapped value still opens and the stale one does not.
        crypto.use_provider(crypto.LocalKeyring({2: b"b" * 32}))
        assert await crypto.decrypt(rewrapped, "user.totp_secret:1") == "totp-secret"
        with pytest.raises(crypto.CryptoError):
            await crypto.decrypt(sealed, "user.totp_secret:1")
    finally:
        crypto.use_provider(crypto.LocalKeyring.from_settings())


async def test_totp_secret_is_stored_as_an_envelope(super_admin: Admin) -> None:
    async with transaction(context="auth") as db:
        stored = (
            await db.execute(
                text("SELECT totp_secret_enc FROM users WHERE email = :e"), {"e": super_admin.email}
            )
        ).scalar_one()
    assert stored.startswith("pe1.") and super_admin.secret not in stored


# ---- FR-SEC-010: device binding ----


async def test_a_session_cookie_is_useless_on_another_device(super_admin: Admin) -> None:
    cookies = super_admin.client.cookies
    assert cookies.get("prospectr_device")
    me = await super_admin.get("/auth/me")
    assert me.status_code == 200
    tenant = UUID(me.json()["data"]["tenant"]["id"])

    from tests.conftest import new_client

    async with new_client() as thief:
        thief.cookies.set("prospectr_session", cookies.get("prospectr_session") or "")
        assert (await thief.get(f"{API}/auth/me")).status_code == 401
    # The stolen cookie was revoked outright, so the real browser is signed out too,
    # and the attempt is on the record.
    assert (await super_admin.get("/auth/me")).status_code == 401
    async with transaction(tenant_id=tenant) as db:
        logged = (
            await db.execute(
                text(
                    "SELECT count(*) FROM audit_log WHERE actor_label = :e "
                    "AND action = 'auth.session_device_mismatch'"
                ),
                {"e": super_admin.email},
            )
        ).scalar_one()
    assert logged == 1


# ---- email through Brevo ----


async def _run_jobs(job_type: str) -> None:
    worker = WorkerProcess()
    async with transaction(context="worker") as db:
        await db.execute(
            text("UPDATE jobs SET status = 'cancelled' WHERE status = 'queued' AND type <> :t"),
            {"t": job_type},
        )
    while await worker.run_one():
        pass


async def test_invite_email_goes_to_brevo_and_the_webhook_suppresses_a_bounce(
    super_admin: Admin, anon: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.config.settings import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "brevo_api_key", "test-key")
    monkeypatch.setattr(settings, "email_from_address", "hello@example.com")
    monkeypatch.setattr(settings, "public_company_name", "Company X")
    monkeypatch.setattr(settings, "brevo_webhook_secret", "hook-secret")
    sent: list[dict[str, object]] = []

    def brevo(request: httpx.Request) -> httpx.Response:
        assert request.headers["api-key"] == "test-key"
        sent.append(json.loads(request.content))
        return httpx.Response(201, json={"messageId": f"<{uuid4().hex}@brevo>"})

    monkeypatch.setattr(email, "transport", httpx.MockTransport(brevo))
    address = f"new-{uuid4().hex[:8]}@example.com"
    invited = await super_admin.post("/users/invite", {"email": address, "role": "sdr"})
    assert invited.status_code == 201 and invited.json()["data"]["emailed"] is True
    await _run_jobs("email.send")

    ours = [m for m in sent if m["to"] == [{"email": address}]]
    assert len(ours) == 1 and "accept-invite?token=" in str(ours[0]["htmlContent"])
    assert ours[0]["sender"] == {"email": "hello@example.com", "name": "Company X"}

    async with transaction(context="system") as db:
        row = (
            await db.execute(
                text("SELECT status, provider_message_id FROM email_messages WHERE to_email = :e"),
                {"e": address},
            )
        ).one()
    assert row.status == "sent"

    wrong = await anon.post(f"{API}/public/webhooks/brevo/nope", json={"event": "hard_bounce"})
    assert wrong.status_code == 404
    bounced = await anon.post(
        f"{API}/public/webhooks/brevo/hook-secret",
        json={
            "event": "hard_bounce",
            "message-id": row.provider_message_id,
            "email": address,
            "reason": "no such user",
        },
    )
    assert bounced.status_code == 200, bounced.text
    outbox = (await super_admin.get("/email/messages?status=bounced")).json()["data"]
    assert any(m["template"] == "invite" for m in outbox)
    check = await super_admin.get(f"/suppressions/check?identifier={address}")
    assert check.json()["data"]["suppressed"] is True


# ---- FR-PLT-005: dead letters ----


async def test_a_job_that_keeps_failing_is_dead_lettered_with_its_history(super_admin: Admin) -> None:
    @jobs.handler("test.always_fails", timeout=5)
    async def _fails(job: Job) -> None:
        raise RuntimeError("boom")

    me = (await super_admin.get("/auth/me")).json()["data"]
    async with transaction(tenant_id=UUID(me["tenant"]["id"])) as db:
        job = await jobs.enqueue(
            db, tenant_id=UUID(me["tenant"]["id"]), job_type="test.always_fails", payload={}, max_attempts=2
        )
    worker = WorkerProcess()
    for _ in range(2):
        async with transaction(context="worker") as db:
            await db.execute(text("UPDATE jobs SET run_at = now() WHERE id = :i"), {"i": job.id})
            await db.execute(
                text("UPDATE jobs SET status = 'cancelled' WHERE status = 'queued' AND id <> :i"),
                {"i": job.id},
            )
        assert await worker.run_one()

    dead = (await super_admin.get("/jobs?dead=true&type=test.always_fails")).json()["data"]
    assert len(dead) == 1 and dead[0]["dead_lettered_at"]
    assert [e["attempt"] for e in dead[0]["errors"]] == [1, 2]
    assert "boom" in dead[0]["errors"][0]["error"]
    # The team is told by email.
    async with transaction(context="system") as db:
        alerts = (
            await db.execute(
                text(
                    "SELECT count(*) FROM email_messages WHERE template = 'dead_letter' AND related_id = :i"
                ),
                {"i": str(job.id)},
            )
        ).scalar_one()
    assert alerts >= 1

    requeued = await super_admin.post("/jobs/dead-letters/requeue?type=test.always_fails")
    assert requeued.json()["data"]["requeued"] == 1
    again = (await super_admin.get("/jobs?type=test.always_fails")).json()["data"][0]
    assert again["status"] == "queued" and again["attempts"] == 0 and len(again["errors"]) == 2


async def test_a_deferred_job_does_not_spend_an_attempt(super_admin: Admin) -> None:
    @jobs.handler("test.defers", timeout=5)
    async def _defers(job: Job) -> None:
        raise jobs.Defer(600, "cap reached")

    tenant = UUID((await super_admin.get("/auth/me")).json()["data"]["tenant"]["id"])
    async with transaction(tenant_id=tenant) as db:
        job = await jobs.enqueue(db, tenant_id=tenant, job_type="test.defers", payload={})
    async with transaction(context="worker") as db:
        await db.execute(
            text("UPDATE jobs SET status = 'cancelled' WHERE status = 'queued' AND id <> :i"), {"i": job.id}
        )
    assert await WorkerProcess().run_one()
    row = (await super_admin.get("/jobs?type=test.defers")).json()["data"][0]
    assert row["status"] == "queued" and row["attempts"] == 0 and row["last_error"] == "deferred: cap reached"


# ---- FR-CMPL-002: data-subject requests ----


async def test_a_person_can_be_found_exported_and_erased(super_admin: Admin, anon: AsyncClient) -> None:
    address = f"subject-{uuid4().hex[:8]}@clinic-example.com"
    sent = await anon.post(
        f"{API}/public/inquiries",
        json={
            "name": "Erin Subject",
            "email": address,
            "phone": "555 0199",
            "notes": "private",
            "consent": True,
        },
    )
    assert sent.status_code == 201, sent.text

    found = (await super_admin.post("/dsar/search", {"email": address})).json()["data"]
    assert found["counts"]["inquiries"] == 1 and found["inquiries"][0]["name"] == "Erin Subject"
    export = await super_admin.post("/dsar/export", {"email": address})
    assert export.headers["content-disposition"].startswith("attachment") and address in export.text

    refused = await super_admin.post("/dsar/delete", {"email": address, "confirm": "someone@else.com"})
    assert refused.status_code == 422
    erased = await super_admin.post("/dsar/delete", {"email": address, "confirm": address})
    assert erased.status_code == 200 and erased.json()["data"]["erased"]["inquiries"] == 1

    after = (await super_admin.post("/dsar/search", {"email": address})).json()["data"]
    assert after["counts"]["inquiries"] == 0 and after["suppressed"] is True
    inbox = (await super_admin.get("/inquiries?q=Erin")).json()["data"]
    assert inbox == []
    kinds = [r["kind"] for r in (await super_admin.get("/dsar/requests")).json()["data"]]
    assert "delete" in kinds and "export" in kinds


# ---- FR-WEB-012, 016: redirects, 404s, experiments ----


async def test_redirects_refuse_open_redirects_and_resolve_the_404(
    super_admin: Admin, anon: AsyncClient
) -> None:
    path = f"/old-{uuid4().hex[:6]}"
    assert (await anon.post(f"{API}/public/not-found", json={"path": path})).status_code == 201
    listed = (await super_admin.get("/site/not-found")).json()["data"]
    assert any(r["path"] == path for r in listed)

    evil = await super_admin.post("/site/redirects", {"from_path": path, "to_url": "https://evil.example/x"})
    assert evil.status_code == 422
    made = await super_admin.post("/site/redirects", {"from_path": path, "to_url": "/services"})
    assert made.status_code == 201, made.text
    public = (await anon.get(f"{API}/public/redirects")).json()["data"]
    assert {"from_path": path, "to": "/services", "status": 301} in public
    assert not any(r["path"] == path for r in (await super_admin.get("/site/not-found")).json()["data"])


def test_experiment_significance_needs_enough_data_and_a_real_gap() -> None:
    assert significance((40, 4), (40, 12))["enough_data"] is False
    flat = significance((1000, 100), (1000, 104))
    assert flat["enough_data"] and not flat["significant"]
    clear = significance((1000, 100), (1000, 150))
    assert clear["significant"] and clear["lift_pct"] == 50.0 and clear["p_value"] < 0.01


# ---- FR-DSC-007: ad-spend detector ----


async def test_ad_spend_detector_reads_the_page_and_its_tag_manager_container() -> None:
    page = """<html><head><script>(function(w,d,s,l,i){})(window,document,'script','dataLayer','GTM-ABC1234');</script>
    <script>fbq('init', '123456789012345');</script></head><body>We are Google Guaranteed.</body></html>"""

    def site(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.host == "www.googletagmanager.com":
            return httpx.Response(200, text="var c={'vtp_conversionId':'AW-1234567890'};")
        return httpx.Response(200, text=page)

    async with httpx.AsyncClient(transport=httpx.MockTransport(site)) as client:
        found = await ads.inspect("https://plumber-example.com/", client)
    assert found["google_ads"] and found["meta_pixel"] and found["local_services_badge"]
    by_id = {s["id"]: s for s in found["signals"]}
    assert by_id["ads-conversion-id"]["found_in"] == "Tag Manager container GTM-ABC1234"
    assert "123456789012345" in by_id["pixel-init"]["evidence"]

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(200, text="<p>Hi</p>"))
    ) as client:
        nothing = await ads.inspect("https://quiet-example.com/", client)
    assert not (nothing["google_ads"] or nothing["meta_pixel"] or nothing["local_services_badge"])


# ---- FR-FOR-007, 008, 016: rule packs ----


def test_rule_packs_load_with_unique_ids_and_niche_packs() -> None:
    all_packs = packs.all_packs()
    keys = {p.key for p in all_packs}
    assert {"core", "dental", "home_services"} <= keys
    ids = [r.id for p in all_packs for r in p.rules]
    assert len(ids) == len(set(ids)), "a rule ID appears in two packs"
    assert all(p.version for p in all_packs)


# ---- FR-WEB-033: bot detection and upload scanning ----


def test_form_tokens_reject_scripts_forgeries_and_instant_submissions() -> None:
    browser = "Mozilla/5.0 Chrome/131.0"
    token = bot.issue()
    issued = int(token.split(".")[0])
    assert bot.suspicion(token, browser, now=issued + 30) is None
    assert bot.suspicion(token, "curl/8.5.0", now=issued + 30) == "scripted client"
    assert bot.suspicion("", browser) == "missing token"
    assert bot.suspicion(token[:-1] + ("0" if token[-1] != "0" else "1"), browser) == "forged token"
    assert bot.suspicion(token, browser, now=issued + 10**6) == "expired token"


async def test_upload_scanning_refuses_disguised_and_dangerous_files() -> None:
    pdf = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF"
    assert (await scan.scan("brief.pdf", pdf)).clean
    scripted = b"%PDF-1.4\n1 0 obj<</S/JavaScript/JS(app.alert(1))>>endobj\n%%EOF"
    assert not (await scan.scan("brief.pdf", scripted)).clean
    # An executable renamed to look like a picture.
    assert not (await scan.scan("photo.png", b"MZ\x90\x00" + b"\x00" * 64)).clean
    eicar = rb"X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
    assert not (await scan.scan("notes.txt", eicar)).clean
