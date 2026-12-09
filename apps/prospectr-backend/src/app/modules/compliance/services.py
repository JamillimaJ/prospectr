"""Suppression and data-subject tooling (FR-CMPL-002).

A person can ask what is held about them, have it corrected, or have it erased.
`find_subject` gathers every record tied to an email address; `erase_subject`
removes the personal part of each one while keeping what the law requires to
be kept: proof that consent was given or withdrawn, and the audit trail, both
stripped of the address itself.

The audit log is append-only and is never edited here. It stays lawful to keep
because entries only ever hold a masked address ("j***@example.com").
"""

import asyncio
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import Text, cast, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import ConsentLog, EmailMessage, Inquiry, LeadAudit, Suppression, Upload
from app.shared.security import hash_identifier, mask_email


def hint_for(identifier: str) -> str:
    """Enough to recognise an entry without storing the address itself."""
    value = identifier.strip().lower()
    if "@" in value:
        return mask_email(value)
    return value if "." in value and not value.replace("+", "").isdigit() else f"***{value[-3:]}"


async def suppress(
    db: AsyncSession, *, tenant_id: Any, identifier: str, reason: str, created_by: Any = None
) -> bool:
    """Add to the do-not-contact list. Idempotent. Returns True when newly added."""
    result = await db.execute(
        insert(Suppression)
        .values(
            tenant_id=tenant_id,
            identifier_hash=hash_identifier(identifier),
            identifier_hint=hint_for(identifier),
            reason=reason,
            created_by=created_by,
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "identifier_hash", "scope"])
    )
    return bool(result.rowcount)  # type: ignore[attr-defined]


async def is_suppressed(db: AsyncSession, identifier: str) -> bool:
    """The check every outbound channel must make before contacting anyone."""
    value = identifier.strip().lower()
    hashes = [hash_identifier(value)]
    if "@" in value:
        hashes.append(hash_identifier(value.split("@", 1)[1]))  # a suppressed domain
    found = await db.execute(select(Suppression.id).where(Suppression.identifier_hash.in_(hashes)).limit(1))
    return found.first() is not None


def _inquiry(row: Inquiry) -> dict[str, Any]:
    return {
        "id": row.id,
        "name": row.name,
        "email": row.email,
        "phone": row.phone,
        "niche": row.niche,
        "url": row.url,
        "notes": row.notes,
        "source": row.source,
        "page_path": row.page_path,
        "utm": row.utm,
        "consent": row.consent,
        "status": row.status,
        "ip": row.ip,
        "created_at": row.created_at,
    }


async def find_subject(db: AsyncSession, email: str) -> dict[str, Any]:
    """Everything held about one email address in the current workspace."""
    email = email.strip().lower()
    inquiries = (
        (await db.execute(select(Inquiry).where(Inquiry.email == email).order_by(Inquiry.created_at)))
        .scalars()
        .all()
    )
    inquiry_ids = [i.id for i in inquiries]
    uploads = (
        (await db.execute(select(Upload).where(Upload.inquiry_id.in_(inquiry_ids)))).scalars().all()
        if inquiry_ids
        else []
    )
    audit_ids = [i.audit_id for i in inquiries if i.audit_id]
    audits = (
        (await db.execute(select(LeadAudit).where(LeadAudit.id.in_(audit_ids)))).scalars().all()
        if audit_ids
        else []
    )
    consents = (
        (await db.execute(select(ConsentLog).where(ConsentLog.subject == email).order_by(ConsentLog.ts)))
        .scalars()
        .all()
    )
    emails = (
        (
            await db.execute(
                select(EmailMessage).where(EmailMessage.to_email == email).order_by(EmailMessage.created_at)
            )
        )
        .scalars()
        .all()
    )
    return {
        "subject": email,
        "suppressed": await is_suppressed(db, email),
        "inquiries": [_inquiry(i) for i in inquiries],
        "uploads": [
            {
                "id": u.id,
                "inquiry_id": u.inquiry_id,
                "name": u.name,
                "size": u.size,
                "created_at": u.created_at,
            }
            for u in uploads
        ],
        "audits": [
            {
                "id": a.id,
                "url": a.url,
                "score": a.score,
                "created_at": a.created_at,
                "requested_ip": a.requested_ip,
            }
            for a in audits
        ],
        "consents": [
            {"purpose": c.purpose, "status": c.status, "source": c.source, "ts": c.ts, "region": c.region}
            for c in consents
        ],
        "emails": [
            {
                "id": m.id,
                "template": m.template,
                "subject": m.subject,
                "status": m.status,
                "created_at": m.created_at,
            }
            for m in emails
        ],
    }


def counts(found: dict[str, Any]) -> dict[str, int]:
    return {k: len(found[k]) for k in ("inquiries", "uploads", "audits", "consents", "emails")}


async def erase_subject(
    db: AsyncSession, *, tenant_id: UUID, email: str, also_suppress: bool
) -> dict[str, int]:
    """Erase one person's data. Returns how many records of each kind were changed."""
    email = email.strip().lower()
    found = await find_subject(db, email)
    digest = hash_identifier(email)
    inquiry_ids = [i["id"] for i in found["inquiries"]]

    # Uploaded files leave the disk first: a row with no file is harmless, the reverse is not.
    if inquiry_ids:
        uploads = (await db.execute(select(Upload).where(Upload.inquiry_id.in_(inquiry_ids)))).scalars().all()
        for upload in uploads:
            # Content-addressed storage: only remove the file when no other upload shares it.
            shared = (
                await db.execute(
                    select(Upload.id).where(Upload.sha256 == upload.sha256, Upload.id != upload.id).limit(1)
                )
            ).first()
            if shared is None:
                stored = Path(get_settings().upload_dir, upload.storage_key)
                await asyncio.to_thread(stored.unlink, missing_ok=True)
        await db.execute(delete(Upload).where(Upload.inquiry_id.in_(inquiry_ids)))
        await db.execute(
            update(Inquiry)
            .where(Inquiry.id.in_(inquiry_ids))
            .values(
                name="[erased]",
                # Unique per inquiry and undeliverable by design (RFC 2606).
                email=func.concat("erased-", cast(Inquiry.id, Text), "@erased.invalid"),
                phone=None,
                url=None,
                notes=None,
                ip=None,
                utm={},
                page_path=None,
            )
        )
    audit_ids = [a["id"] for a in found["audits"]]
    if audit_ids:
        await db.execute(update(LeadAudit).where(LeadAudit.id.in_(audit_ids)).values(requested_ip=None))
    # Proof of consent survives, tied to a hash instead of the address.
    await db.execute(
        update(ConsentLog).where(ConsentLog.subject == email).values(subject=f"sha256:{digest}", ip=None)
    )
    await db.execute(
        update(EmailMessage)
        .where(EmailMessage.to_email == email)
        .values(
            to_email=f"erased-{digest[:16]}@erased.invalid",
            to_name="",
            html="",
            body_text="",
            subject="[erased]",
        )
    )
    if also_suppress:
        await suppress(db, tenant_id=tenant_id, identifier=email, reason="legal")
    return counts(found)
