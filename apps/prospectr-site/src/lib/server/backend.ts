/*
 * Server-side reads from the API, used by the middleware. Never imported by browser code.
 *
 * Each list is cached in memory and served stale while it refreshes, so a slow or
 * restarting API never holds a page up: after the first answer, a request waits for
 * nothing. Before the first answer it waits at most COLD_WAIT_MS and then goes on
 * without the data. Every caller treats "no data" as normal.
 */

import type { ExperimentDef, PublicStats } from "../boot";

const API_ORIGIN = (process.env.PROSPECTR_API_ORIGIN ?? "http://127.0.0.1:8010").replace(/\/+$/, "");
const BASE = `${API_ORIGIN}/api/v1/public`;

const FETCH_TIMEOUT_MS = 2500;
const COLD_WAIT_MS = 400;
/** After a failure, wait this long before asking again, so a dead API is not hammered. */
const RETRY_AFTER_FAILURE_MS = 5000;

export interface RedirectRule {
  from_path: string;
  to: string;
  status: 301 | 302;
}

interface Slot<T> {
  value: T | null;
  /** Epoch ms of the last successful load. */
  loadedAt: number;
  /** Epoch ms before which no new attempt is made. */
  notBefore: number;
  inflight: Promise<T | null> | null;
}

function createCached<T>(path: string, ttlMs: number, validate: (data: unknown) => T | null): () => Promise<T | null> {
  const slot: Slot<T> = { value: null, loadedAt: 0, notBefore: 0, inflight: null };

  function refresh(): Promise<T | null> {
    slot.inflight ??= fetch(BASE + path, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const value = validate(((await res.json()) as { data?: unknown }).data);
        if (value === null) throw new Error("unexpected shape");
        slot.value = value;
        slot.loadedAt = Date.now();
        return value;
      })
      .catch(() => {
        slot.notBefore = Date.now() + RETRY_AFTER_FAILURE_MS;
        return slot.value;
      })
      .finally(() => {
        slot.inflight = null;
      });
    return slot.inflight;
  }

  return async () => {
    const now = Date.now();
    const fresh = slot.loadedAt > 0 && now - slot.loadedAt < ttlMs;
    if (fresh || now < slot.notBefore) return slot.value;
    const loading = refresh();
    // Something to show already: hand it over and let the refresh finish in the background.
    if (slot.loadedAt > 0) return slot.value;
    return Promise.race([loading, new Promise<null>((resolve) => setTimeout(() => resolve(null), COLD_WAIT_MS))]);
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export const loadStats = createCached<PublicStats>("/stats", 5 * 60_000, (data) => {
  if (!isRecord(data) || typeof data.audits_completed !== "number" || typeof data.checks_in_rule_pack !== "number") return null;
  return {
    audits_completed: data.audits_completed,
    checks_in_rule_pack: data.checks_in_rule_pack,
    rule_version: typeof data.rule_version === "string" ? data.rule_version : "",
    rule_packs: Array.isArray(data.rule_packs)
      ? data.rule_packs.filter(isRecord).map((p) => ({ key: String(p.key ?? ""), name: String(p.name ?? ""), version: String(p.version ?? ""), rules: Number(p.rules ?? 0) }))
      : [],
  };
});

export const loadExperiments = createCached<ExperimentDef[]>("/experiments", 60_000, (data) => {
  if (!Array.isArray(data)) return null;
  const out: ExperimentDef[] = [];
  for (const item of data) {
    if (!isRecord(item) || typeof item.key !== "string" || !Array.isArray(item.variants)) continue;
    const variants = item.variants
      .filter(isRecord)
      .filter((v) => typeof v.key === "string" && typeof v.weight === "number" && v.weight >= 0)
      .map((v) => ({ key: v.key as string, weight: v.weight as number }));
    if (variants.length > 0) out.push({ key: item.key, variants });
  }
  return out;
});

export const loadRedirects = createCached<Map<string, RedirectRule>>("/redirects", 60_000, (data) => {
  if (!Array.isArray(data)) return null;
  const rules = new Map<string, RedirectRule>();
  for (const item of data) {
    if (!isRecord(item) || typeof item.from_path !== "string" || typeof item.to !== "string") continue;
    if (!item.from_path.startsWith("/") || item.to === "") continue;
    rules.set(item.from_path, { from_path: item.from_path, to: item.to, status: item.status === 302 ? 302 : 301 });
  }
  return rules;
});

const NOT_FOUND_PATH_MAX = 300;

/**
 * 404 monitoring (FR-WEB-012). Fire and forget: the visitor's 404 page never waits on it.
 * The query string is dropped, and paths over 300 characters are not reported at all.
 */
export function reportNotFound(rawPath: string, referrer: string | null, clientIp?: string): void {
  const path = rawPath.split(/[?#]/)[0] ?? "";
  if (!path.startsWith("/") || path.length > NOT_FOUND_PATH_MAX) return;
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
  // Pass the visitor's address along as the proxy does, so rate limits count visitors, not this server.
  if (clientIp) headers["x-forwarded-for"] = clientIp;
  void fetch(`${BASE}/not-found`, {
    method: "POST",
    headers,
    // The referrer loses its query string too: another site's search or tracking terms are not ours to keep.
    body: JSON.stringify({ path, referrer: referrer ? (referrer.split(/[?#]/)[0] ?? "").slice(0, NOT_FOUND_PATH_MAX) || undefined : undefined }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch(() => undefined);
}
