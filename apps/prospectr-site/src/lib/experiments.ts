/*
 * A/B testing (FR-WEB-001).
 *
 * - The API lists the running experiments; the middleware puts them in the boot data.
 * - A visitor's variant is a pure function of `visitor_id + ":" + experiment key`,
 *   so the server and the browser always agree and no assignment is stored anywhere.
 * - The visitor id only exists in a cookie once analytics is allowed. Without it
 *   every experiment shows its first variant ("control") and nothing is sent.
 * - A component reads its variant once, when it is created. A variant never swaps
 *   under the visitor's eyes; a consent change takes effect on the next page.
 * - Exposure is sent once per session per experiment, and only when the variant on
 *   screen is the one the visitor is assigned to. A conversion is only sent for an
 *   experiment the visitor was exposed to in this session.
 */

import { onMount } from "solid-js";
import { track } from "./analytics";
import { getBoot, type ExperimentDef } from "./boot";
import { analyticsAllowed, currentVisitorId } from "./consent";

const EXPOSED_KEY = "prospectr.exposed.v1";

/** FNV-1a, 32 bit. Small, fast, and identical in Node and every browser. */
export function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The first variant, which is what a visitor without analytics consent sees. */
export function controlOf(experiment: ExperimentDef): string {
  return experiment.variants[0]?.key ?? "control";
}

/** Deterministic weighted pick. The same visitor and experiment always give the same variant. */
export function assignVariant(visitorId: string, experiment: ExperimentDef): string {
  const variants = experiment.variants.filter((v) => v.weight > 0);
  const total = variants.reduce((sum, v) => sum + v.weight, 0);
  if (variants.length === 0 || total <= 0) return controlOf(experiment);
  // 2^32 buckets spread over the total weight.
  const point = (hash32(`${visitorId}:${experiment.key}`) / 0x100000000) * total;
  let edge = 0;
  for (const v of variants) {
    edge += v.weight;
    if (point < edge) return v.key;
  }
  return variants[variants.length - 1]!.key;
}

export function assignAll(visitorId: string | null, experiments: ExperimentDef[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!visitorId) return out;
  for (const exp of experiments) out[exp.key] = assignVariant(visitorId, exp);
  return out;
}

function readExposed(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(EXPOSED_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function exposeOnce(key: string, variant: string): void {
  const seen = readExposed();
  if (seen[key]) return;
  seen[key] = variant;
  try {
    sessionStorage.setItem(EXPOSED_KEY, JSON.stringify(seen));
  } catch {
    // Storage blocked: the exposure may repeat on the next page, which the report can dedupe by visitor.
  }
  track("experiment_exposure", { props: { experiment: key, variant } });
}

/**
 * The variant to render for `key`, fixed for the life of the calling component.
 * `known` lists the variants the component can draw; anything else falls back to the first.
 * Returns the first of `known` when the experiment is not running.
 */
export function useVariant<const T extends string>(key: string, known: readonly [T, ...T[]]): T {
  const boot = getBoot();
  const experiment = boot.experiments.find((e) => e.key === key);
  const fallback = known[0];
  if (!experiment) return fallback;

  // During SSR and hydration this is the server's assignment. After a client-side
  // navigation the visitor may have granted consent since, so work it out afresh.
  const visitorId = typeof window === "undefined" ? null : currentVisitorId();
  const assigned = visitorId && analyticsAllowed() ? assignVariant(visitorId, experiment) : boot.assignments[key];
  const hydrating = typeof window !== "undefined" && !firstRenderDone;
  const wanted = hydrating ? boot.assignments[key] : assigned;
  const shown = (known as readonly string[]).includes(wanted ?? "") ? (wanted as T) : fallback;

  onMount(() => {
    const id = currentVisitorId();
    if (!id || !analyticsAllowed()) return;
    if (assignVariant(id, experiment) === shown) exposeOnce(key, shown);
  });
  return shown;
}

/** Flips when the app shell has mounted in the browser, which is when hydration is over. */
let firstRenderDone = false;
export function markHydrated(): void {
  firstRenderDone = true;
  // A hook for the end-to-end suite, which must not press keys before handlers exist.
  if (typeof document !== "undefined") document.documentElement.dataset.hydrated = "true";
}

/** Report the primary goal for every experiment this visitor was exposed to in this session. */
export function trackConversion(goal: "teaser_started" | "inquiry_submitted"): void {
  if (typeof window === "undefined" || !analyticsAllowed()) return;
  for (const [experiment, variant] of Object.entries(readExposed())) {
    track("experiment_conversion", { props: { experiment, variant, value: goal } });
  }
}
