/*
 * First-touch attribution for the current browser session.
 *
 * On the first page of a visit we note the UTM parameters, the external referrer
 * and the landing page, keep them in sessionStorage, and attach them to every
 * form. sessionStorage is cleared when the tab closes, and nothing here is a
 * cross-site identifier, so this runs without the analytics consent that events need.
 */

import type { Attribution } from "./api";

const KEY = "prospectr.attribution.v1";
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;
const MAX = 300;

function clip(value: string): string {
  return value.length > MAX ? value.slice(0, MAX) : value;
}

function read(): Attribution | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Attribution) : null;
  } catch {
    return null;
  }
}

/** Record the first touch if this session has none yet. Safe to call on every page. */
export function captureAttribution(): void {
  if (typeof window === "undefined" || read()) return;

  const out: Attribution = {};
  const params = new URLSearchParams(window.location.search);
  for (const key of UTM_KEYS) {
    const value = params.get(key)?.trim();
    if (value) out[key] = clip(value);
  }

  // Only an external referrer says anything about where the visit came from.
  try {
    if (document.referrer && new URL(document.referrer).origin !== window.location.origin) {
      out.referrer = clip(document.referrer);
    }
  } catch {
    // Malformed referrer: ignore it.
  }

  // The path alone, plus UTM parameters only. Query strings on this site can carry
  // an email address (unsubscribe) or a teaser token, which must not be stored.
  const kept = new URLSearchParams();
  for (const key of UTM_KEYS) {
    const value = params.get(key);
    if (value) kept.set(key, value);
  }
  const query = kept.toString();
  out.landing_page = clip(window.location.pathname + (query ? `?${query}` : ""));

  try {
    sessionStorage.setItem(KEY, JSON.stringify(out));
  } catch {
    // Storage blocked (private mode, strict settings). Forms still work without it.
  }
}

/** The stored first touch, or undefined when there is nothing to attach. */
export function getAttribution(): Attribution | undefined {
  if (typeof window === "undefined") return undefined;
  const stored = read();
  return stored && Object.keys(stored).length > 0 ? stored : undefined;
}
