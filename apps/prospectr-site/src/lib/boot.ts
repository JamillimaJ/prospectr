/*
 * Per-request facts the server decides and the browser needs before it hydrates:
 * the consent regime, the running experiments with this visitor's variants, and the
 * live audit statistics. The middleware fills `event.locals.boot`; entry-server.tsx
 * prints it as JSON in the document head; the browser reads it back once.
 *
 * Reading through getBoot() on both sides is what keeps server and client markup
 * identical, so an experiment variant never flickers.
 */

import { getRequestEvent, isServer } from "solid-js/web";
import { STRICTEST, type Privacy } from "./region";

export interface ExperimentDef {
  key: string;
  variants: { key: string; weight: number }[];
}

export interface PublicStats {
  audits_completed: number;
  checks_in_rule_pack: number;
  rule_packs: { key: string; name: string; version: string; rules: number }[];
  rule_version: string;
}

export interface Boot {
  privacy: Privacy;
  /** Experiments running at the time of the request. Empty when the API could not be reached. */
  experiments: ExperimentDef[];
  /** Variant per experiment key, assigned on the server from the visitor cookie. Empty without analytics consent. */
  assignments: Record<string, string>;
  /** Null when the statistics endpoint failed; anything that shows a figure hides it. */
  stats: PublicStats | null;
}

export const BOOT_ELEMENT_ID = "prospectr-boot";

export const defaultBoot: Boot = {
  privacy: { ...STRICTEST, gpc: false },
  experiments: [],
  assignments: {},
  stats: null,
};

let clientBoot: Boot | undefined;

function readClientBoot(): Boot {
  try {
    const raw = document.getElementById(BOOT_ELEMENT_ID)?.textContent;
    if (raw) return { ...defaultBoot, ...(JSON.parse(raw) as Partial<Boot>) };
  } catch {
    // Malformed or missing: fall back to the strictest defaults.
  }
  return defaultBoot;
}

export function getBoot(): Boot {
  if (isServer) return getRequestEvent()?.locals.boot ?? defaultBoot;
  return (clientBoot ??= readClientBoot());
}

/** JSON for the head, with `<` escaped so the payload can never close its script element. */
export function serializeBoot(boot: Boot): string {
  return JSON.stringify(boot).replace(/</g, "\\u003c");
}
