"""Site analytics for the admin app: funnel, sources and weekly cohorts (FR-WEB-015).

Everything is counted from `site_events`, which the site only writes for
visitors who allowed analytics. A step is counted per distinct visitor, and a
visitor only counts at a step if they also reached every step before it.
"""

from typing import Any

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.shared.deps import CurrentUser, get_db, ok, require

router = APIRouter(prefix="/analytics", tags=["analytics"])

FUNNEL = [
    ("page_view", "Visited the site"),
    ("teaser_started", "Started a free check"),
    ("teaser_completed", "Saw the result"),
    ("teaser_unlocked", "Unlocked the full report"),
    ("inquiry_submitted", "Sent an inquiry"),
]


@router.get("/funnel")
async def funnel(
    request: Request,
    days: int = Query(30, ge=1, le=365),
    me: CurrentUser = Depends(require("analytics.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    rows = (
        await db.execute(
            text(
                """
                SELECT visitor_id, array_agg(DISTINCT name) AS names FROM site_events
                WHERE visitor_id IS NOT NULL AND ts > now() - make_interval(days => :days)
                GROUP BY visitor_id
                """
            ),
            {"days": days},
        )
    ).all()
    counts = [0] * len(FUNNEL)
    for row in rows:
        reached = set(row.names)
        for index, (name, _) in enumerate(FUNNEL):
            if name not in reached:
                break
            counts[index] += 1
    steps = []
    for index, (name, label) in enumerate(FUNNEL):
        previous = counts[index - 1] if index else counts[0]
        steps.append(
            {
                "event": name,
                "label": label,
                "visitors": counts[index],
                "of_previous_pct": round(counts[index] / previous * 100, 1) if previous else None,
                "of_first_pct": round(counts[index] / counts[0] * 100, 1) if counts[0] else None,
            }
        )
    totals: dict[str, int] = dict(
        (
            await db.execute(
                text(
                    "SELECT name, count(*) FROM site_events "
                    "WHERE ts > now() - make_interval(days => :days) GROUP BY name"
                ),
                {"days": days},
            )
        ).all()
    )
    return ok({"days": days, "visitors": len(rows), "steps": steps, "event_totals": totals}, request)


@router.get("/sources")
async def sources(
    request: Request,
    days: int = Query(30, ge=1, le=365),
    me: CurrentUser = Depends(require("analytics.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Where visitors and inquiries came from, by the utm_source they arrived with."""
    rows = (
        await db.execute(
            text(
                """
                WITH v AS (
                  SELECT coalesce(nullif(utm->>'utm_source', ''), 'direct / none') AS source,
                         count(DISTINCT visitor_id) AS visitors, count(*) AS events
                  FROM site_events
                  WHERE ts > now() - make_interval(days => :days) GROUP BY 1
                ), i AS (
                  SELECT coalesce(nullif(utm->>'utm_source', ''), 'direct / none') AS source,
                         count(*) AS inquiries
                  FROM inbound_inquiries
                  WHERE created_at > now() - make_interval(days => :days) GROUP BY 1
                )
                SELECT coalesce(v.source, i.source) AS source, coalesce(v.visitors, 0) AS visitors,
                       coalesce(v.events, 0) AS events, coalesce(i.inquiries, 0) AS inquiries
                FROM v FULL JOIN i ON i.source = v.source
                ORDER BY inquiries DESC, visitors DESC LIMIT 50
                """
            ),
            {"days": days},
        )
    ).all()
    return ok(
        {
            "days": days,
            "sources": [
                {"source": r.source, "visitors": r.visitors, "events": r.events, "inquiries": r.inquiries}
                for r in rows
            ],
        },
        request,
    )


@router.get("/cohorts")
async def cohorts(
    request: Request,
    weeks: int = Query(8, ge=2, le=26),
    me: CurrentUser = Depends(require("analytics.view")),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Visitors grouped by the week they first appeared, and how many came back each week after."""
    rows = (
        await db.execute(
            text(
                """
                WITH firsts AS (
                  SELECT visitor_id, date_trunc('week', min(ts)) AS cohort FROM site_events
                  WHERE visitor_id IS NOT NULL GROUP BY visitor_id
                ), active AS (
                  SELECT DISTINCT visitor_id, date_trunc('week', ts) AS week FROM site_events
                  WHERE visitor_id IS NOT NULL
                )
                SELECT f.cohort::date AS cohort,
                       (extract(epoch FROM a.week - f.cohort) / 604800)::int AS offset_weeks,
                       count(*) AS visitors
                FROM firsts f JOIN active a USING (visitor_id)
                WHERE f.cohort > date_trunc('week', now()) - make_interval(weeks => :weeks)
                GROUP BY 1, 2 ORDER BY 1, 2
                """
            ),
            {"weeks": weeks},
        )
    ).all()
    table: dict[str, dict[int, int]] = {}
    for row in rows:
        table.setdefault(row.cohort.isoformat(), {})[row.offset_weeks] = row.visitors
    out = []
    for cohort, by_week in table.items():
        size = by_week.get(0, 0)
        out.append(
            {
                "cohort_week": cohort,
                "size": size,
                "returned": [
                    {
                        "week": offset,
                        "visitors": count,
                        "pct": round(count / size * 100, 1) if size else None,
                    }
                    for offset, count in sorted(by_week.items())
                ],
            }
        )
    return ok({"weeks": weeks, "cohorts": out}, request)
