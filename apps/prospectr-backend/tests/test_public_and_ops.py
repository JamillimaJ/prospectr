"""FR-WEB-005, 007, 033, FR-CRM-007, FR-OPS-002, FR-CMP-011: the public site and operations."""

from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import text

from app.db.models import Job
from app.db.session import transaction
from app.modules.audits.engine.html_facts import fingerprint, parse_html
from app.modules.audits.engine.runner import Finding, score_for
from app.modules.jobs import services as jobs
from tests.conftest import API, Admin

INQUIRY = {
    "name": "Dana Clinic",
    "email": "dana@clinic-example.com",
    "phone": "555 0100",
    "niche": "dental",
    "url": "clinic-example.com",
    "notes": "We miss a lot of calls.",
    "consent": True,
    "utm": {"utm_source": "google", "utm_campaign": "dental", "tracking_id": "dropped"},
}


async def test_inquiry_reaches_the_admin_inbox_with_attribution(
    super_admin: Admin, anon: AsyncClient
) -> None:
    sent = await anon.post(f"{API}/public/inquiries", json=INQUIRY)
    assert sent.status_code == 201, sent.text

    listed = (await super_admin.get("/inquiries", params={"q": "dana@clinic"})).json()
    row = listed["data"][0]
    assert row["status"] == "new" and row["source"] == "contact_form"
    assert row["utm"] == {"utm_source": "google", "utm_campaign": "dental"}
    assert row["sla"]["responded"] is False

    updated = await super_admin.patch(f"/inquiries/{row['id']}", {"status": "contacted"})
    assert updated.json()["data"]["sla"]["responded"] is True
    actions = [e["action"] for e in (await super_admin.get("/audit-log")).json()["data"]]
    assert "inquiry.updated" in actions


async def test_inquiry_validation_and_abuse_controls(super_admin: Admin, anon: AsyncClient) -> None:
    no_consent = await anon.post(f"{API}/public/inquiries", json={**INQUIRY, "consent": False})
    assert no_consent.status_code == 422

    disposable = await anon.post(f"{API}/public/inquiries", json={**INQUIRY, "email": "x@mailinator.com"})
    assert disposable.status_code == 422

    before = (await super_admin.get("/inquiries")).json()["meta"]["total"]
    bot = await anon.post(
        f"{API}/public/inquiries", json={**INQUIRY, "company_website": "http://spam.example"}
    )
    assert bot.status_code == 201, "a bot is told it worked"
    assert (await super_admin.get("/inquiries")).json()["meta"]["total"] == before

    statuses = [(await anon.post(f"{API}/public/inquiries", json=INQUIRY)).status_code for _ in range(10)]
    assert 429 in statuses


async def test_teaser_refuses_internal_targets(super_admin: Admin, anon: AsyncClient) -> None:
    for url in ("http://127.0.0.1:5544", "localhost", "http://169.254.169.254/"):
        response = await anon.post(f"{API}/public/teaser", json={"url": url})
        assert response.status_code == 422, url
        assert response.json()["error"]["code"] == "INVALID_URL"


async def test_teaser_is_rate_limited_per_visitor(super_admin: Admin, anon: AsyncClient) -> None:
    statuses = [
        (await anon.post(f"{API}/public/teaser", json={"url": "localhost"})).status_code for _ in range(7)
    ]
    assert statuses[:5] == [422] * 5 and statuses[5:] == [429, 429]


async def test_teaser_token_is_unguessable_and_gated(super_admin: Admin, anon: AsyncClient) -> None:
    started = await anon.post(f"{API}/public/teaser", json={"url": "example.com"})
    assert started.status_code == 201, started.text
    token = started.json()["data"]["token"]
    assert len(token) >= 43

    view = (await anon.get(f"{API}/public/teaser/{token}")).json()["data"]
    assert view["status"] == "queued" and view["unlocked"] is False
    assert (await anon.get(f"{API}/public/teaser/{'a' * 43}")).status_code == 404

    early = await anon.post(
        f"{API}/public/teaser/{token}/unlock",
        json={"email": "o@clinic-example.com", "consent": True},
    )
    assert early.status_code == 409, "nothing to unlock until the check has finished"

    # Finish it by hand, with three findings, then check the gate.
    flaws = [
        {"rule_id": f"R{i}", "severity": "high", "category": "mobile", "title": f"T{i}",
         "detail": "d", "evidence": {"secret": 1}}
        for i in range(3)
    ]  # fmt: skip
    tenant = (await super_admin.get("/auth/me")).json()["data"]["tenant"]["id"]
    async with transaction(tenant_id=UUID(tenant)) as db:
        await db.execute(
            text("UPDATE lead_audits SET status = 'completed', score = 55, flaws = cast(:f as jsonb) "
                 "WHERE public_token = :t"),
            {"f": __import__("json").dumps(flaws), "t": token},
        )  # fmt: skip

    locked = (await anon.get(f"{API}/public/teaser/{token}")).json()["data"]
    assert locked["total_flaws"] == 3 and len(locked["flaws"]) == 2
    assert "evidence" not in locked["flaws"][0]

    unlocked = await anon.post(
        f"{API}/public/teaser/{token}/unlock",
        json={"email": "o@clinic-example.com", "consent": True},
    )
    assert unlocked.status_code == 200 and len(unlocked.json()["data"]["flaws"]) == 3

    inbox = (await super_admin.get("/inquiries", params={"q": "o@clinic-example"})).json()["data"]
    assert inbox[0]["source"] == "teaser" and inbox[0]["audit_id"]
    consent = (await super_admin.get("/consent-log")).json()["data"]
    assert any(c["purpose"] == "audit_report" for c in consent)


async def test_unsubscribe_is_permanent_and_idempotent(super_admin: Admin, anon: AsyncClient) -> None:
    for _ in range(2):
        response = await anon.post(f"{API}/public/unsubscribe", json={"email": "Stop@Example.com"})
        assert response.status_code == 200
    check = await super_admin.get("/suppressions/check", params={"identifier": "stop@example.com"})
    assert check.json()["data"]["suppressed"] is True
    rows = (await super_admin.get("/suppressions")).json()["data"]
    hits = [r for r in rows if r["identifier_hint"] == "s***@example.com"]
    assert len(hits) == 1 and hits[0]["reason"] == "unsubscribe"
    assert "stop@example.com" not in str(rows), "only a hash and a masked hint are stored"


async def test_job_queue_claims_once_and_admin_can_cancel_and_retry(super_admin: Admin) -> None:
    tenant = UUID((await super_admin.get("/auth/me")).json()["data"]["tenant"]["id"])
    async with transaction(tenant_id=tenant) as db:
        await db.execute(text("UPDATE jobs SET status = 'cancelled' WHERE status = 'queued'"))
        job = await jobs.enqueue(db, tenant_id=tenant, job_type="test.noop", payload={})

    async with transaction(context="worker") as db:
        first = await jobs.claim(db, "worker-a")
        assert isinstance(first, Job) and first.id == job.id and first.attempts == 1
    async with transaction(context="worker") as db:
        while (other := await jobs.claim(db, "worker-b")) is not None:
            assert other.id != job.id, "a running job is never handed out twice"

    monitor = (await super_admin.get("/workers")).json()["data"]
    assert monitor["queue"]["counts"]["running"] >= 1

    assert (await super_admin.post(f"/jobs/{job.id}/retry")).status_code == 409
    cancelled = await super_admin.post(f"/jobs/{job.id}/cancel")
    assert cancelled.json()["data"]["status"] == "cancelled"
    retried = await super_admin.post(f"/jobs/{job.id}/retry")
    assert retried.json()["data"]["status"] == "queued" and retried.json()["data"]["attempts"] == 0
    await super_admin.post(f"/jobs/{job.id}/cancel")


async def test_dashboard_summary_shape(super_admin: Admin) -> None:
    data = (await super_admin.get("/dashboard/summary")).json()["data"]
    assert len(data["trend"]) == 14
    assert {"inquiries", "audits", "jobs", "team", "activity"} <= set(data)


def test_score_is_a_pure_function_of_the_findings() -> None:
    def finding(severity: str) -> Finding:
        return Finding("r", severity, "seo", "t", "d")

    assert score_for([]) == 100
    assert score_for([finding("critical"), finding("high"), finding("medium"), finding("low")]) == 49
    assert score_for([finding("critical")] * 6) == 0


def test_html_facts_and_fingerprints() -> None:
    html = """<html><head><title> Bright  Smile </title>
      <meta name="viewport" content="width=device-width"><meta name="description" content="Dentist">
      <script type="application/ld+json">{"@graph":[{"@type":"Dentist"}]}</script>
      <script src="/wp-content/themes/x/jquery-1.12.4.min.js"></script>
      <script>fbq('init','1')</script></head>
      <body><a href="tel:+15550100">Call</a><a href="/contact">Contact</a>
      <a href="https://calendly.com/x">Book</a><form></form><img src="http://x.test/a.png"></body></html>"""
    facts = parse_html(html)
    assert facts.title == "Bright Smile" and facts.forms == 1
    assert facts.json_ld_types == ["Dentist"] and facts.tel_links == ["tel:+15550100"]
    assert facts.internal_links("https://smile.test/") == ["https://smile.test/contact"]
    stack = {s["name"]: s for s in fingerprint(html, facts.generator)}
    assert {"WordPress", "jQuery", "Meta Pixel", "Calendly"} <= set(stack)
    assert stack["jQuery"]["version"] == "1.12.4"
