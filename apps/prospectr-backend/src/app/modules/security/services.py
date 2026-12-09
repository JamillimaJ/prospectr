"""Key rotation and audit-log anchoring (FR-SEC-008, FR-OPS-004).

Rotation: a new key-encryption key is made current (in Vault by `rotate`, in a
local keyring by adding a version to KMS_LOCAL_KEYS), then `security.rewrap_keys`
walks every sealed value and brings its data key under the current key. The
job runs on a schedule, so a rotation finishes itself without anyone watching.

Anchoring: once a day the newest audit-log entry's number and hash are copied
somewhere the application's database role cannot rewrite: an append-only file
on another volume, an email to a mailbox outside the system, or both. Anyone
holding an anchor can prove later that the log up to that entry is unchanged.
"""

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import AuditAnchor, Job, Proxy, Tenant, User
from app.db.session import transaction
from app.modules.audit_log import services as audit_log
from app.modules.auth.services import totp_aad
from app.modules.email import services as email
from app.modules.jobs import services as jobs
from app.modules.proxies.services import aad as proxy_aad
from app.shared import crypto

DAY = 86_400


async def key_status(db: AsyncSession) -> dict[str, Any]:
    """Which provider holds the key-encryption key, and how many values still wait for rewrap."""
    kms = crypto.provider()
    current: int | None
    if isinstance(kms, crypto.VaultTransit):
        current = await kms.latest_version()
    else:
        current = getattr(kms, "current", None)
    sealed: list[str] = [
        *(await db.execute(select(User.totp_secret_enc).where(User.totp_secret_enc.is_not(None)))).scalars(),
        *(await db.execute(select(Proxy.url_enc))).scalars(),
    ]
    stale = 0
    for value in sealed:
        stale += await crypto.needs_rewrap(value)
    return {
        "provider": kms.name,
        "current_key_version": current,
        "can_rotate_here": isinstance(kms, crypto.VaultTransit),
        "sealed_values": len(sealed),
        "awaiting_rewrap": stale,
    }


async def rewrap_all(db: AsyncSession) -> dict[str, int]:
    """Bring every sealed value in the current workspace under the current key."""
    done = {"users": 0, "proxies": 0}
    users = (await db.execute(select(User).where(User.totp_secret_enc.is_not(None)))).scalars().all()
    for user in users:
        if user.totp_secret_enc and await crypto.needs_rewrap(user.totp_secret_enc):
            user.totp_secret_enc = await crypto.rewrap(user.totp_secret_enc, totp_aad(user.id))
            done["users"] += 1
    for proxy in (await db.execute(select(Proxy))).scalars().all():
        if await crypto.needs_rewrap(proxy.url_enc):
            proxy.url_enc = await crypto.rewrap(proxy.url_enc, proxy_aad(proxy.id))
            done["proxies"] += 1
    return done


@jobs.handler("security.rewrap_keys", timeout=300)
async def rewrap_keys_job(job: Job) -> None:
    async with transaction(tenant_id=job.tenant_id) as db:
        done = await rewrap_all(db)
        if sum(done.values()):
            await audit_log.record(
                db,
                tenant_id=job.tenant_id,
                actor_label="key rotation",
                action="security.keys_rewrapped",
                entity_type="tenant",
                entity_id=job.tenant_id,
                diff=done,
            )


def _append_anchor_file(path: Path, line: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(line, separators=(",", ":")) + "\n")


async def anchor_now(db: AsyncSession, tenant_id: UUID) -> list[dict[str, Any]]:
    """Copy the chain head out to every configured anchor. Returns what was written."""
    settings = get_settings()
    head = (await db.execute(text("SELECT seq, hash FROM audit_log ORDER BY seq DESC LIMIT 1"))).one_or_none()
    if head is None:
        return []
    last = (
        await db.execute(select(AuditAnchor.seq).order_by(AuditAnchor.seq.desc()).limit(1))
    ).scalar_one_or_none()
    if last is not None and last >= head.seq:
        return []  # Nothing new has been written since the last anchor.
    tenant = (await db.execute(select(Tenant).where(Tenant.id == tenant_id))).scalar_one()
    now = datetime.now(UTC)
    written: list[dict[str, Any]] = []
    if settings.anchor_file:
        _append_anchor_file(
            Path(settings.anchor_file),
            {
                "tenant": str(tenant_id),
                "workspace": tenant.slug,
                "seq": head.seq,
                "hash": head.hash,
                "at": now.isoformat(),
            },
        )
        written.append({"provider": "file", "reference": settings.anchor_file})
    if settings.anchor_email:
        message = await email.queue(
            db,
            tenant_id=tenant_id,
            to_email=settings.anchor_email,
            template="audit_anchor",
            context={
                "day": now.strftime("%Y-%m-%d"),
                "seq": head.seq,
                "head_hash": head.hash,
                "workspace": tenant.name,
                "when": now.strftime("%d %b %Y, %H:%M UTC"),
            },
            related_type="audit_anchor",
        )
        written.append({"provider": "email", "reference": str(message.id)})
    for item in written:
        db.add(
            AuditAnchor(
                tenant_id=tenant_id,
                seq=head.seq,
                head_hash=head.hash,
                provider=item["provider"],
                reference=item["reference"],
            )
        )
    return written


@jobs.handler("audit_log.anchor", timeout=60)
async def anchor_job(job: Job) -> None:
    async with transaction(tenant_id=job.tenant_id) as db:
        await anchor_now(db, job.tenant_id)


async def verify_anchors(db: AsyncSession, tenant_id: UUID) -> dict[str, Any]:
    """Check each anchor against the log as it stands, and the file against the database."""
    settings = get_settings()
    rows = (
        await db.execute(
            text(
                """
                SELECT a.id, a.seq, a.head_hash, a.provider, a.reference, a.anchored_at,
                       l.hash AS current_hash
                FROM audit_anchors a LEFT JOIN audit_log l ON l.seq = a.seq
                ORDER BY a.seq DESC, a.provider LIMIT 200
                """
            )
        )
    ).all()
    anchors = [
        {
            "id": r.id,
            "seq": r.seq,
            "head_hash": r.head_hash,
            "provider": r.provider,
            "reference": r.reference,
            "anchored_at": r.anchored_at,
            "matches_log": r.current_hash == r.head_hash,
        }
        for r in rows
    ]
    # The file is the independent copy: compare what it says with the log itself.
    file_checked, file_mismatches = 0, 0
    path = Path(settings.anchor_file) if settings.anchor_file else None
    if path and path.exists():
        for raw in path.read_text(encoding="utf-8").splitlines():
            try:
                line = json.loads(raw)
            except ValueError:
                file_mismatches += 1
                continue
            if line.get("tenant") != str(tenant_id):
                continue
            file_checked += 1
            current = (
                await db.execute(text("SELECT hash FROM audit_log WHERE seq = :s"), {"s": line.get("seq")})
            ).scalar_one_or_none()
            if current != line.get("hash"):
                file_mismatches += 1
    return {
        "configured": {"file": bool(settings.anchor_file), "email": bool(settings.anchor_email)},
        "anchors": anchors,
        "all_match": all(a["matches_log"] for a in anchors) and file_mismatches == 0,
        "file": {"lines_checked": file_checked, "mismatches": file_mismatches},
    }


jobs.schedule("security.rewrap_keys", DAY)
jobs.schedule("audit_log.anchor", DAY)
