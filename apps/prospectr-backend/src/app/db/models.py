"""ORM mappings. The schema itself lives in migrations/, written as SQL."""

from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, LargeBinary, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.sql import func


class Base(DeclarativeBase):
    type_annotation_map = {
        dict[str, Any]: JSONB,
        list[Any]: JSONB,
        str: Text,
        datetime: DateTime(timezone=True),
        dict[str, Any] | None: JSONB,
    }


def pk() -> Mapped[UUID]:
    return mapped_column(primary_key=True, default=uuid4)


def tenant_fk() -> Mapped[UUID]:
    return mapped_column(ForeignKey("tenants.id"))


def created() -> Mapped[datetime]:
    return mapped_column(server_default=func.now())


class Tenant(Base):
    __tablename__ = "tenants"
    id: Mapped[UUID] = pk()
    name: Mapped[str]
    slug: Mapped[str]
    branding: Mapped[dict[str, Any]] = mapped_column(default=dict)
    plan: Mapped[str] = mapped_column(default="internal")
    plan_status: Mapped[str] = mapped_column(default="active")
    limits: Mapped[dict[str, Any]] = mapped_column(default=dict)
    billing: Mapped[dict[str, Any]] = mapped_column(default=dict)
    created_at: Mapped[datetime] = created()


class TenantDomain(Base):
    __tablename__ = "tenant_domains"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    domain: Mapped[str]
    kind: Mapped[str]
    verify_token: Mapped[str]
    verified_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = created()


class UsageCounter(Base):
    __tablename__ = "usage_counters"
    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("tenants.id"), primary_key=True)
    metric: Mapped[str] = mapped_column(primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    count: Mapped[int] = mapped_column(BigInteger, default=0)


class User(Base):
    __tablename__ = "users"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    email: Mapped[str]
    full_name: Mapped[str] = mapped_column(default="")
    role: Mapped[str]
    status: Mapped[str] = mapped_column(default="invited")
    totp_secret_enc: Mapped[str | None]
    totp_confirmed_at: Mapped[datetime | None]
    failed_totp_count: Mapped[int] = mapped_column(default=0)
    locked_until: Mapped[datetime | None]
    last_login_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = created()


class WebAuthnCredential(Base):
    __tablename__ = "webauthn_credentials"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    credential_id: Mapped[bytes] = mapped_column(LargeBinary)
    public_key: Mapped[bytes] = mapped_column(LargeBinary)
    sign_count: Mapped[int] = mapped_column(BigInteger, default=0)
    name: Mapped[str] = mapped_column(default="Passkey")
    created_at: Mapped[datetime] = created()
    last_used_at: Mapped[datetime | None]


class RecoveryCode(Base):
    __tablename__ = "recovery_codes"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    code_hash: Mapped[str]
    used_at: Mapped[datetime | None]


class Invite(Base):
    __tablename__ = "invites"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    token_hash: Mapped[str]
    invited_by: Mapped[UUID | None]
    expires_at: Mapped[datetime]
    accepted_at: Mapped[datetime | None]
    revoked_at: Mapped[datetime | None]
    created_at: Mapped[datetime] = created()


class Session(Base):
    __tablename__ = "sessions"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    token_hash: Mapped[str]
    csrf_hash: Mapped[str]
    method: Mapped[str]
    ip: Mapped[str | None]
    user_agent: Mapped[str | None]
    created_at: Mapped[datetime] = created()
    last_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())
    auth_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    device_hash: Mapped[str | None]


class UserDevice(Base):
    __tablename__ = "user_devices"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    device_hash: Mapped[str]
    user_agent: Mapped[str | None]
    first_seen_at: Mapped[datetime] = created()
    last_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())


class AuthChallenge(Base):
    __tablename__ = "auth_challenges"
    id: Mapped[UUID] = pk()
    purpose: Mapped[str]
    challenge: Mapped[bytes] = mapped_column(LargeBinary)
    user_id: Mapped[UUID | None]
    expires_at: Mapped[datetime]


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    name: Mapped[str]
    niche: Mapped[str | None]
    address: Mapped[str | None]
    phone: Mapped[str | None]
    domain: Mapped[str | None]
    tier: Mapped[str | None]
    source: Mapped[str | None]
    created_at: Mapped[datetime] = created()


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    type: Mapped[str]
    payload: Mapped[dict[str, Any]] = mapped_column(default=dict)
    status: Mapped[str] = mapped_column(default="queued")
    attempts: Mapped[int] = mapped_column(default=0)
    max_attempts: Mapped[int] = mapped_column(default=3)
    run_at: Mapped[datetime] = mapped_column(server_default=func.now())
    worker_id: Mapped[str | None]
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]
    last_error: Mapped[str | None]
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()
    errors: Mapped[list[Any]] = mapped_column(default=list)
    dead_lettered_at: Mapped[datetime | None]


class Worker(Base):
    __tablename__ = "workers"
    id: Mapped[str] = mapped_column(primary_key=True)
    hostname: Mapped[str]
    pid: Mapped[int]
    started_at: Mapped[datetime] = created()
    last_heartbeat_at: Mapped[datetime] = mapped_column(server_default=func.now())
    current_job_id: Mapped[UUID | None]
    jobs_done: Mapped[int] = mapped_column(default=0)


class LeadAudit(Base):
    __tablename__ = "lead_audits"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    org_id: Mapped[UUID | None]
    kind: Mapped[str]
    url: Mapped[str]
    final_url: Mapped[str | None]
    niche: Mapped[str | None]
    status: Mapped[str] = mapped_column(default="queued")
    progress: Mapped[list[Any]] = mapped_column(default=list)
    score: Mapped[int | None]
    flaws: Mapped[list[Any]] = mapped_column(default=list)
    stack: Mapped[list[Any]] = mapped_column(default=list)
    metrics: Mapped[dict[str, Any]] = mapped_column(default=dict)
    pages: Mapped[list[Any]] = mapped_column(default=list)
    rule_version: Mapped[str | None]
    public_token: Mapped[str | None]
    unlocked_at: Mapped[datetime | None]
    requested_ip: Mapped[str | None]
    job_id: Mapped[UUID | None]
    error: Mapped[str | None]
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()
    run_at: Mapped[datetime | None]
    rule_packs: Mapped[list[Any]] = mapped_column(default=list)
    inputs: Mapped[dict[str, Any]] = mapped_column(default=dict)
    revenue_leak: Mapped[dict[str, Any] | None]
    checkpoint: Mapped[dict[str, Any]] = mapped_column(default=dict)


class AuditPage(Base):
    __tablename__ = "audit_pages"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    audit_id: Mapped[UUID] = mapped_column(ForeignKey("lead_audits.id"))
    url: Mapped[str]
    status: Mapped[int | None]
    ms: Mapped[int | None]
    facts: Mapped[dict[str, Any]] = mapped_column(default=dict)
    fetched_at: Mapped[datetime] = created()


class AdCheck(Base):
    __tablename__ = "ad_checks"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    url: Mapped[str]
    domain: Mapped[str]
    status: Mapped[str] = mapped_column(default="queued")
    google_ads: Mapped[bool | None]
    meta_pixel: Mapped[bool | None]
    local_services_badge: Mapped[bool | None]
    signals: Mapped[list[Any]] = mapped_column(default=list)
    error: Mapped[str | None]
    job_id: Mapped[UUID | None]
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()
    checked_at: Mapped[datetime | None]


class Evidence(Base):
    __tablename__ = "evidence"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    audit_id: Mapped[UUID] = mapped_column(ForeignKey("lead_audits.id"))
    type: Mapped[str]
    storage_key: Mapped[str]
    sha256: Mapped[str]
    content_type: Mapped[str]
    meta: Mapped[dict[str, Any]] = mapped_column(default=dict)
    captured_at: Mapped[datetime] = created()


class Inquiry(Base):
    __tablename__ = "inbound_inquiries"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    name: Mapped[str]
    email: Mapped[str]
    phone: Mapped[str | None]
    niche: Mapped[str | None]
    url: Mapped[str | None]
    notes: Mapped[str | None]
    source: Mapped[str] = mapped_column(default="contact_form")
    utm: Mapped[dict[str, Any]] = mapped_column(default=dict)
    consent: Mapped[bool]
    status: Mapped[str] = mapped_column(default="new")
    assigned_to: Mapped[UUID | None]
    first_response_at: Mapped[datetime | None]
    audit_id: Mapped[UUID | None]
    ip: Mapped[str | None]
    created_at: Mapped[datetime] = created()
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now())
    page_path: Mapped[str | None]


class ConsentLog(Base):
    __tablename__ = "consent_log"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    subject: Mapped[str]
    purpose: Mapped[str]
    status: Mapped[str]
    source: Mapped[str]
    ip: Mapped[str | None]
    ts: Mapped[datetime] = created()
    region: Mapped[str | None]
    policy: Mapped[str | None]
    gpc: Mapped[bool | None]


class Suppression(Base):
    __tablename__ = "suppressions"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    identifier_hash: Mapped[str]
    identifier_hint: Mapped[str]
    scope: Mapped[str] = mapped_column(default="global")
    reason: Mapped[str]
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()


class SiteEvent(Base):
    __tablename__ = "site_events"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    name: Mapped[str]
    path: Mapped[str | None]
    utm: Mapped[dict[str, Any]] = mapped_column(default=dict)
    ts: Mapped[datetime] = created()
    visitor_id: Mapped[str | None]
    props: Mapped[dict[str, Any]] = mapped_column(default=dict)


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    tenant_id: Mapped[UUID] = tenant_fk()
    # seq, ts, prev_hash and hash are assigned by the audit_log_chain trigger.
    seq: Mapped[int] = mapped_column(BigInteger, default=0)
    actor_user_id: Mapped[UUID | None]
    actor_label: Mapped[str]
    action: Mapped[str]
    entity_type: Mapped[str]
    entity_id: Mapped[str] = mapped_column(default="")
    ip: Mapped[str | None]
    ts: Mapped[datetime] = mapped_column(server_default=func.now())
    diff: Mapped[dict[str, Any]] = mapped_column(default=dict)
    prev_hash: Mapped[str] = mapped_column(default="")
    hash: Mapped[str] = mapped_column(default="")


class EmailMessage(Base):
    __tablename__ = "email_messages"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    to_email: Mapped[str]
    to_name: Mapped[str] = mapped_column(default="")
    template: Mapped[str]
    category: Mapped[str]
    subject: Mapped[str]
    html: Mapped[str]
    body_text: Mapped[str]
    status: Mapped[str] = mapped_column(default="queued")
    provider: Mapped[str | None]
    provider_message_id: Mapped[str | None]
    error: Mapped[str | None]
    events: Mapped[list[Any]] = mapped_column(default=list)
    related_type: Mapped[str | None]
    related_id: Mapped[str | None]
    created_at: Mapped[datetime] = created()
    sent_at: Mapped[datetime | None]


class Redirect(Base):
    __tablename__ = "redirects"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    from_path: Mapped[str]
    to_url: Mapped[str]
    status: Mapped[int] = mapped_column(default=301)
    active: Mapped[bool] = mapped_column(default=True)
    note: Mapped[str] = mapped_column(default="")
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()


class NotFoundHit(Base):
    __tablename__ = "not_found_hits"
    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("tenants.id"), primary_key=True)
    path: Mapped[str] = mapped_column(primary_key=True)
    hits: Mapped[int] = mapped_column(BigInteger, default=1)
    last_referrer: Mapped[str | None]
    first_seen_at: Mapped[datetime] = created()
    last_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())
    resolved_at: Mapped[datetime | None]


class Experiment(Base):
    __tablename__ = "experiments"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    key: Mapped[str]
    name: Mapped[str]
    hypothesis: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="draft")
    variants: Mapped[list[Any]]
    started_at: Mapped[datetime | None]
    stopped_at: Mapped[datetime | None]
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()


class Upload(Base):
    __tablename__ = "uploads"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    inquiry_id: Mapped[UUID | None]
    name: Mapped[str]
    size: Mapped[int] = mapped_column(BigInteger)
    content_type: Mapped[str]
    sha256: Mapped[str]
    storage_key: Mapped[str]
    scan_status: Mapped[str]
    scan_detail: Mapped[str] = mapped_column(default="")
    scanners: Mapped[list[Any]] = mapped_column(default=list)
    ip: Mapped[str | None]
    created_at: Mapped[datetime] = created()


class Proxy(Base):
    __tablename__ = "proxies"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    label: Mapped[str]
    url_enc: Mapped[str]
    host_hint: Mapped[str]
    enabled: Mapped[bool] = mapped_column(default=True)
    healthy: Mapped[bool | None]
    latency_ms: Mapped[int | None]
    consecutive_failures: Mapped[int] = mapped_column(default=0)
    last_error: Mapped[str | None]
    last_checked_at: Mapped[datetime | None]
    last_ok_at: Mapped[datetime | None]
    last_used_at: Mapped[datetime | None]
    created_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()


class AuditAnchor(Base):
    __tablename__ = "audit_anchors"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    seq: Mapped[int] = mapped_column(BigInteger)
    head_hash: Mapped[str]
    provider: Mapped[str]
    reference: Mapped[str] = mapped_column(default="")
    anchored_at: Mapped[datetime] = created()


class DsarRequest(Base):
    __tablename__ = "dsar_requests"
    id: Mapped[UUID] = pk()
    tenant_id: Mapped[UUID] = tenant_fk()
    kind: Mapped[str]
    subject_hash: Mapped[str]
    subject_hint: Mapped[str]
    summary: Mapped[dict[str, Any]] = mapped_column(default=dict)
    handled_by: Mapped[UUID | None]
    created_at: Mapped[datetime] = created()
