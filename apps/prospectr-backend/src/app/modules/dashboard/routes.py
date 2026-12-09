"""Command dashboard (FR-OPS-001). It reports what exists today and grows with each module."""

from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config.settings import get_settings
from app.db.models import AuditLog, Inquiry, Job, LeadAudit, User, Worker
from app.modules.inquiries.routes import SLA_MINUTES
from app.shared import limits
from app.shared.deps import CurrentUser, get_db, ok, require

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary")
async def summary(
    request: Request,
    me: CurrentUser = Depends(require("dashboard.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    now = datetime.now(UTC)
    week_ago = now - timedelta(days=7)

    async def count(query: Any) -> int:
        return int((await db.execute(query)).scalar_one())

    inquiries_new = await count(select(func.count()).select_from(Inquiry).where(Inquiry.status == "new"))
    inquiries_week = await count(
        select(func.count()).select_from(Inquiry).where(Inquiry.created_at >= week_ago)
    )
    sla_breached = await count(
        select(func.count())
        .select_from(Inquiry)
        .where(
            Inquiry.status == "new",
            Inquiry.created_at < now - timedelta(minutes=SLA_MINUTES),
        )
    )
    audits_week = await count(
        select(func.count()).select_from(LeadAudit).where(LeadAudit.created_at >= week_ago)
    )
    teaser_week = await count(
        select(func.count())
        .select_from(LeadAudit)
        .where(LeadAudit.created_at >= week_ago, LeadAudit.kind == "teaser")
    )
    teaser_unlocked = await count(
        select(func.count())
        .select_from(LeadAudit)
        .where(
            LeadAudit.created_at >= week_ago,
            LeadAudit.kind == "teaser",
            LeadAudit.unlocked_at.is_not(None),
        )
    )
    avg_score = (
        await db.execute(
            select(func.avg(LeadAudit.score)).where(
                LeadAudit.created_at >= week_ago, LeadAudit.status == "completed"
            )
        )
    ).scalar_one()
    job_counts = dict((await db.execute(select(Job.status, func.count()).group_by(Job.status))).all())
    workers_online = await count(
        select(func.count()).select_from(Worker).where(Worker.last_heartbeat_at > now - timedelta(seconds=45))
    )
    team = await count(select(func.count()).select_from(User).where(User.status == "active"))

    # Fourteen days of inquiries and audits, zero-filled, for the trend chart.
    trend = (
        await db.execute(
            text(
                """
                SELECT d::date AS day,
                  (SELECT count(*) FROM inbound_inquiries i WHERE i.created_at::date = d::date) AS inquiries,
                  (SELECT count(*) FROM lead_audits a WHERE a.created_at::date = d::date) AS audits
                FROM generate_series(current_date - 13, current_date, interval '1 day') d
                ORDER BY d
                """
            )
        )
    ).all()

    data: dict[str, Any] = {
        "inquiries": {
            "new": inquiries_new,
            "last_7_days": inquiries_week,
            "sla_breached": sla_breached,
            "sla_minutes": SLA_MINUTES,
        },
        "audits": {
            "last_7_days": audits_week,
            "teaser_runs": teaser_week,
            "teaser_unlocked": teaser_unlocked,
            "average_score": round(float(avg_score)) if avg_score is not None else None,
        },
        "jobs": {
            "queued": job_counts.get("queued", 0),
            "running": job_counts.get("running", 0),
            "failed": job_counts.get("failed", 0),
            "workers_online": workers_online,
            "dead_letters": await count(
                select(func.count())
                .select_from(Job)
                .where(Job.status == "failed", Job.dead_lettered_at.is_not(None))
            ),
        },
        # Send volume against the cap (FR-OPS-001). Only transactional mail exists so far.
        "email": {
            "sent_today": await limits.used_today(db, me.tenant_id, "emails"),
            "daily_cap": min(
                (await limits.limits_for(db, me.tenant_id))["emails_per_day"], get_settings().email_daily_cap
            ),
        },
        "team": {"active": team},
        "trend": [{"day": r.day.isoformat(), "inquiries": r.inquiries, "audits": r.audits} for r in trend],
        "activity": [],
    }

    if me.can("audit_log.view_all") or me.can("audit_log.view_own"):
        query = select(AuditLog).order_by(AuditLog.seq.desc()).limit(12)
        if not me.can("audit_log.view_all"):
            query = query.where(AuditLog.actor_user_id == me.id)
        rows = (await db.execute(query)).scalars().all()
        data["activity"] = [
            {
                "seq": r.seq,
                "ts": r.ts,
                "actor": r.actor_label,
                "action": r.action,
                "entity_type": r.entity_type,
            }
            for r in rows
        ]
    return ok(data, request)
