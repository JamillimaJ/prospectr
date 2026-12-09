/*
 * Runs on the server before routing, for every page request.
 *
 * 1. Redirects manager (FR-WEB-012): answers a stored 301 or 302 for an exact path
 *    match. The rules come from the API and are cached for 60 seconds. `/api` is
 *    never redirected.
 * 2. Consent regime (FR-WEB-015): works out the visitor's country and regime.
 * 3. Experiments (FR-WEB-001): assigns variants from the visitor cookie, which only
 *    exists once analytics is allowed.
 *
 * The results go into `event.locals.boot`, which entry-server.tsx prints into the page.
 */

import { createMiddleware } from "@solidjs/start/middleware";
import type { Boot } from "~/lib/boot";
import { VISITOR_COOKIE } from "~/lib/consent";
import { assignAll } from "~/lib/experiments";
import { GEO_HEADERS, policyForCountry, policyForOverride, STRICTEST, type Privacy } from "~/lib/region";
import { loadExperiments, loadRedirects, loadStats } from "~/lib/server/backend";

/** Paths that are never pages: the API proxy, build output and anything with a file extension. */
function isPageRequest(method: string, pathname: string): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  if (pathname === "/api" || pathname.startsWith("/api/")) return false;
  if (pathname.startsWith("/_") || pathname.startsWith("/@") || pathname.startsWith("/node_modules/") || pathname.startsWith("/src/")) return false;
  return !/\.[a-z0-9]{2,5}$/i.test(pathname);
}

/** `from_path` has no trailing slash except the root, so compare in that form. */
function normalise(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function decidePrivacy(request: Request, url: URL): Privacy {
  const gpc = request.headers.get("sec-gpc") === "1";

  // Development only: lets a tester see each regime without a VPN.
  if (import.meta.env.DEV) {
    const forced = policyForOverride(url.searchParams.get("region"));
    if (forced) return { ...forced, gpc };
  }

  // A geo header is only as trustworthy as the proxy that sets it. Unless the
  // deployment says its edge overwrites these headers, anyone could send one.
  if (process.env.TRUST_GEO_HEADERS === "true") {
    for (const name of GEO_HEADERS) {
      const value = request.headers.get(name);
      if (value) return { ...policyForCountry(value), gpc };
    }
  }
  return { ...STRICTEST, gpc };
}

export default createMiddleware({
  onRequest: async (event) => {
    const url = new URL(event.request.url);
    if (!isPageRequest(event.request.method, url.pathname)) return;

    const rules = await loadRedirects();
    const rule = rules?.get(normalise(url.pathname));
    if (rule && normalise(rule.to.split(/[?#]/)[0] ?? "") !== normalise(url.pathname)) {
      // Carry the visitor's query string over unless the target sets its own.
      const location = rule.to.includes("?") || url.search === "" ? rule.to : rule.to + url.search;
      return new Response(null, { status: rule.status, headers: { location, "cache-control": "no-store" } });
    }

    const [experiments, stats] = await Promise.all([loadExperiments(), loadStats()]);
    const privacy = decidePrivacy(event.request, url);
    const visitorId = readCookie(event.request.headers.get("cookie"), VISITOR_COOKIE);
    const running = experiments ?? [];
    const boot: Boot = {
      privacy,
      experiments: running,
      // A GPC signal withdraws analytics, so a cookie left from before it is ignored.
      assignments: privacy.gpc ? {} : assignAll(visitorId && visitorId.length >= 8 && visitorId.length <= 64 ? visitorId : null, running),
      stats: stats ?? null,
    };
    event.locals.boot = boot;
  },
});
