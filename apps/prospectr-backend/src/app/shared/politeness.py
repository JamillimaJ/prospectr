"""One crawl-rate policy for everything that fetches other people's sites (FR-CMPL-004).

Each host has a single queue. A caller reserves the next free slot with one
UPDATE and sleeps until it arrives, so any number of workers, running any
scraper, together never exceed one request per `delay` to the same host. A
robots.txt Crawl-delay raises the delay for that host; it never lowers it.
"""

import asyncio
from datetime import UTC, datetime

from sqlalchemy import text

from app.config.settings import get_settings
from app.db.session import SessionFactory


def effective_delay_ms(crawl_delay_seconds: float | None) -> int:
    """The delay to use for a host, given what its robots.txt asks for."""
    settings = get_settings()
    asked = int((crawl_delay_seconds or 0) * 1000)
    return min(max(settings.crawl_min_delay_ms, asked), settings.crawl_max_delay_ms)


async def set_crawl_delay(host: str, crawl_delay_seconds: float | None) -> int:
    delay = effective_delay_ms(crawl_delay_seconds)
    async with SessionFactory() as db, db.begin():
        await db.execute(
            text(
                "INSERT INTO host_politeness (host, crawl_delay_ms) VALUES (:h, :d) "
                "ON CONFLICT (host) DO UPDATE SET crawl_delay_ms = :d, updated_at = now()"
            ),
            {"h": host, "d": delay},
        )
    return delay


async def reserve(host: str) -> float:
    """Book the next slot for `host`. Returns how many seconds the caller must wait."""
    floor = get_settings().crawl_min_delay_ms
    async with SessionFactory() as db, db.begin():
        slot = (
            await db.execute(
                text(
                    """
                    INSERT INTO host_politeness AS p (host, next_allowed_at, crawl_delay_ms)
                    VALUES (:h, now() + make_interval(secs => :floor / 1000.0), :floor)
                    ON CONFLICT (host) DO UPDATE SET
                      next_allowed_at = greatest(p.next_allowed_at, now())
                        + make_interval(secs => greatest(p.crawl_delay_ms, :floor) / 1000.0),
                      updated_at = now()
                    RETURNING next_allowed_at
                      - make_interval(secs => greatest(crawl_delay_ms, :floor) / 1000.0)
                    """
                ),
                {"h": host, "floor": floor},
            )
        ).scalar_one()
    wait: float = (slot - datetime.now(UTC)).total_seconds()
    return max(0.0, wait)


async def wait_turn(host: str) -> None:
    """Sleep until it is this caller's turn to contact `host`."""
    wait = await reserve(host)
    if wait > 0:
        await asyncio.sleep(wait)
