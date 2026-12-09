"""Headless-browser measurements, screenshots and evidence (FR-FOR-004, 005, 014, 016).

The phone pass runs in a throttled profile, the same shape Lighthouse uses for
mobile: a CPU four times slower and a slow 4G link. Core Web Vitals measured
here are lab numbers under that profile, and reports say so.

INP needs interactions, so after the page settles the browser taps a few
controls and presses Tab, and the slowest response is reported. Link clicks and
form submits are neutralised first so the taps cannot navigate away or send
anything to the site.
"""

import time
from dataclasses import dataclass, field
from typing import Any

from playwright.async_api import Page, Request, Route, async_playwright

from app.shared.ssrf import BlockedTarget, assert_public_url

VIEWPORTS: dict[str, dict[str, Any]] = {
    "desktop": {"width": 1440, "height": 900, "mobile": False},
    "mobile": {"width": 390, "height": 844, "mobile": True},
}
MOBILE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)
# The throttled phone profile (FR-FOR-014).
CPU_SLOWDOWN = 4
NETWORK = {"latency": 150, "downloadThroughput": 1.6 * 1024 * 1024 / 8, "uploadThroughput": 750 * 1024 / 8}
PROFILE = f"lab, phone, CPU x{CPU_SLOWDOWN} slower, slow 4G (1.6 Mbps, 150 ms)"
MAX_TRACE = 300
SNIPPET_CHARS = 700

# Installed before any page script. Records interaction timings and stops taps
# from leaving the page or submitting a form.
_INIT_JS = """
(() => {
  window.__audit = { events: [] };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.interactionId) window.__audit.events.push({ ms: Math.round(e.duration), name: e.name });
      }
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  } catch {}
  document.addEventListener('click', (e) => {
    const link = e.target && e.target.closest && e.target.closest('a[href]');
    if (link) e.preventDefault();
  }, true);
  document.addEventListener('submit', (e) => e.preventDefault(), true);
})();
"""

# Runs in the page. Buffered observers return entries recorded before this ran.
_MEASURE_JS = """
async () => {
  const observe = (type) => new Promise((resolve) => {
    try {
      const entries = [];
      const po = new PerformanceObserver((list) => entries.push(...list.getEntries()));
      po.observe({ type, buffered: true });
      setTimeout(() => { po.disconnect(); resolve(entries); }, 150);
    } catch { resolve([]); }
  });
  const [lcpEntries, shifts] = await Promise.all([
    observe('largest-contentful-paint'), observe('layout-shift'),
  ]);
  const nav = performance.getEntriesByType('navigation')[0];
  const doc = document.documentElement;
  const images = [...document.images];
  const targets = [...document.querySelectorAll('a[href], button, input[type=submit], [role=button]')]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  return {
    lcp_ms: lcpEntries.length ? Math.round(lcpEntries[lcpEntries.length - 1].startTime) : null,
    cls: Number(shifts.filter((s) => !s.hadRecentInput).reduce((t, s) => t + s.value, 0).toFixed(3)),
    ttfb_ms: nav ? Math.round(nav.responseStart) : null,
    dom_content_loaded_ms: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
    load_ms: nav && nav.loadEventEnd ? Math.round(nav.loadEventEnd) : null,
    scroll_width: doc.scrollWidth,
    client_width: doc.clientWidth,
    has_viewport_meta: !!document.querySelector('meta[name=viewport]'),
    image_count: images.length,
    broken_images: images.filter((i) => i.complete && i.naturalWidth === 0 && i.currentSrc)
      .map((i) => i.currentSrc).slice(0, 10),
    tap_targets: targets.length,
    small_tap_targets: targets.filter((r) => r.width < 32 || r.height < 32).length,
  };
}
"""

# Up to three points worth tapping, preferring controls that open or toggle something.
_TARGETS_JS = """
() => {
  const picks = [];
  const seen = new Set();
  const selectors = ['[aria-expanded]', '[aria-haspopup]', 'summary',
    'button:not([type=submit]):not([disabled])',
                     '[role=button]', 'nav a[href]', 'a[href]'];
  for (const selector of selectors) {
    for (const el of document.querySelectorAll(selector)) {
      if (picks.length >= 3) return picks;
      const r = el.getBoundingClientRect();
      const visible = r.width > 8 && r.height > 8 && r.top >= 0 && r.bottom <= innerHeight
        && r.left >= 0 && r.right <= innerWidth;
      if (!visible || seen.has(el)) continue;
      seen.add(el);
      picks.push({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) });
    }
  }
  return picks;
}
"""

# After scrolling: is any phone link still on screen in a fixed or sticky box?
_STICKY_CALL_JS = """
() => [...document.querySelectorAll('a[href^="tel:"]')].some((link) => {
  const r = link.getBoundingClientRect();
  if (r.width === 0 || r.height === 0 || r.bottom < 0 || r.top > innerHeight) return false;
  for (let el = link; el && el !== document.documentElement; el = el.parentElement) {
    const position = getComputedStyle(el).position;
    if (position === 'fixed' || position === 'sticky') return true;
  }
  return false;
})
"""

_SNIPPETS_JS = """
(selectors) => Object.fromEntries(selectors.map((selector) => {
  try {
    const el = document.querySelector(selector);
    return [selector, el ? el.outerHTML : null];
  } catch { return [selector, null]; }
}))
"""


@dataclass
class Capture:
    viewport: str
    width: int
    height: int
    screenshot: bytes
    metrics: dict[str, Any]
    console_errors: int
    blocked_requests: int
    trace: list[dict[str, Any]] = field(default_factory=list)
    snippets: dict[str, str | None] = field(default_factory=dict)
    navigated: bool = True


def _collapse(html: str) -> str:
    return " ".join(html.split())[:SNIPPET_CHARS]


async def _interact(page: Page, metrics: dict[str, Any]) -> None:
    """Tap a few controls, press Tab, and record the slowest response (INP)."""
    try:
        points = await page.evaluate(_TARGETS_JS)
    except Exception:
        points = []
    done = 0
    for point in points:
        try:
            await page.touchscreen.tap(point["x"], point["y"])
            done += 1
            await page.wait_for_timeout(350)
        except Exception:  # noqa: S112 - a control that vanished is not a measurement
            continue
    try:
        await page.keyboard.press("Tab")
        done += 1
        await page.wait_for_timeout(300)
        events = await page.evaluate("() => (window.__audit ? window.__audit.events : [])")
    except Exception:
        events = []
    metrics["interactions"] = done
    if done:
        # Event Timing only reports responses of 16 ms or longer. Nothing reported
        # after real interactions means every one of them was faster than that.
        metrics["inp_ms"] = max((e["ms"] for e in events), default=16)
    try:
        await page.evaluate("() => window.scrollTo(0, Math.min(900, document.body.scrollHeight))")
        await page.wait_for_timeout(250)
        metrics["sticky_call"] = bool(await page.evaluate(_STICKY_CALL_JS))
    except Exception:
        metrics["sticky_call"] = None


async def capture(
    url: str,
    viewports: list[str],
    *,
    selectors: list[str] | None = None,
    deadline: float | None = None,
    proxy: dict[str, str] | None = None,
) -> list[Capture]:
    """Load url once per viewport. Every request the page makes passes the SSRF guard.

    `deadline` is a time.monotonic() value. A viewport is skipped when too
    little time is left for it, so the caller still gets the ones that finished.
    """
    allowed: dict[str, bool] = {}
    captures: list[Capture] = []

    def left() -> float:
        return 60.0 if deadline is None else deadline - time.monotonic()

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(
            args=["--disable-dev-shm-usage", "--no-first-run"],
            proxy=proxy,  # type: ignore[arg-type]
        )
        try:
            for name in viewports:
                if left() < 6:
                    break
                spec = VIEWPORTS[name]
                context = await browser.new_context(
                    viewport={"width": spec["width"], "height": spec["height"]},
                    is_mobile=spec["mobile"],
                    has_touch=spec["mobile"],
                    user_agent=MOBILE_UA if spec["mobile"] else None,
                    service_workers="block",
                    accept_downloads=False,
                    ignore_https_errors=True,  # TLS faults are reported by the TLS check
                )
                blocked = 0
                trace: list[dict[str, Any]] = []

                async def guard(route: Route) -> None:
                    nonlocal blocked
                    request_url = route.request.url
                    if not request_url.startswith(("http://", "https://")):
                        await route.continue_()
                        return
                    host = request_url.split("/")[2]
                    if host not in allowed:
                        try:
                            await assert_public_url(request_url)
                            allowed[host] = True
                        except BlockedTarget:
                            allowed[host] = False
                    if allowed[host]:
                        await route.continue_()
                    else:
                        blocked += 1
                        await route.abort("blockedbyclient")

                await context.route("**/*", guard)
                await context.add_init_script(_INIT_JS)
                page = await context.new_page()
                errors = 0

                def on_console(message: Any) -> None:
                    nonlocal errors
                    if message.type == "error":
                        errors += 1

                def record(
                    request: Request, status: int | None, error: str | None, log: list[dict[str, Any]]
                ) -> None:
                    if len(log) >= MAX_TRACE or not request.url.startswith("http"):
                        return
                    end = request.timing.get("responseEnd", -1)
                    log.append(
                        {
                            "url": request.url[:300],
                            "method": request.method,
                            "type": request.resource_type,
                            "status": status,
                            "ms": round(end) if end and end > 0 else None,
                            **({"error": error} if error else {}),
                        }
                    )

                async def on_finished(request: Request, log: list[dict[str, Any]] = trace) -> None:
                    response = await request.response()
                    record(request, response.status if response else None, None, log)

                def on_failed(request: Request, log: list[dict[str, Any]] = trace) -> None:
                    record(request, None, request.failure or "failed", log)

                page.on("console", on_console)
                page.on("requestfinished", on_finished)
                page.on("requestfailed", on_failed)

                if spec["mobile"]:
                    cdp = await context.new_cdp_session(page)
                    await cdp.send("Network.enable")
                    await cdp.send("Network.emulateNetworkConditions", {"offline": False, **NETWORK})
                    await cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU_SLOWDOWN})

                try:
                    await page.goto(url, wait_until="load", timeout=max(4.0, min(20.0, left() - 5)) * 1000)
                except Exception:  # noqa: S110 - a slow page still gets measured and captured
                    pass
                # A page that timed out waiting for "load" still arrived and is measured.
                # One that never left the blank page (dead proxy, refused connection)
                # has nothing to measure, and measuring the blank page would be a lie.
                navigated = page.url.startswith("http")
                await page.wait_for_timeout(700)
                try:
                    metrics = await page.evaluate(_MEASURE_JS) if navigated else {}
                except Exception:
                    metrics = {}
                screenshot = await page.screenshot(type="jpeg", quality=72, full_page=False)
                snippets: dict[str, str | None] = {}
                if selectors:
                    try:
                        raw = await page.evaluate(_SNIPPETS_JS, selectors)
                        snippets = {key: _collapse(value) if value else None for key, value in raw.items()}
                    except Exception:
                        snippets = {}
                if spec["mobile"] and metrics:
                    metrics["profile"] = PROFILE
                    if left() > 4:
                        await _interact(page, metrics)
                captures.append(
                    Capture(
                        name,
                        spec["width"],
                        spec["height"],
                        screenshot,
                        metrics,
                        errors,
                        blocked,
                        trace,
                        snippets,
                        navigated,
                    )
                )
                await context.close()
        finally:
            await browser.close()
    return captures
