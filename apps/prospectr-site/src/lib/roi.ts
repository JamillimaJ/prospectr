/*
 * Missed-revenue estimate (FR-WEB-006). Pure functions, no network.
 *
 * The model is deliberately simple and every input is the visitor's own:
 *
 *   recovered enquiries = missed enquiries per month x share a better site recovers
 *   new customers       = recovered enquiries x close rate
 *   monthly revenue     = new customers x value of one customer
 *
 * The "share recovered" is the uncertain part, so it is a low-to-high range and the
 * output is a range too. Defaults are neutral starting points for the sliders,
 * not benchmarks, and the page says so.
 */

export interface RoiInputs {
  /** Average value of one new customer, in currency units. */
  customerValue: number;
  /** Calls or enquiries the business believes it misses each month. */
  missedPerMonth: number;
  /** Percent of handled enquiries that become customers. */
  closeRatePct: number;
  /** Percent of missed enquiries a better website would capture: cautious case. */
  recoverLowPct: number;
  /** Percent of missed enquiries a better website would capture: hopeful case. */
  recoverHighPct: number;
}

export interface RoiResult {
  customersLow: number;
  customersHigh: number;
  monthlyLow: number;
  monthlyHigh: number;
  annualLow: number;
  annualHigh: number;
}

/** Starting values for the form. Illustrative only; the visitor is expected to change them. */
export const roiDefaults: RoiInputs = {
  customerValue: 500,
  missedPerMonth: 20,
  closeRatePct: 30,
  recoverLowPct: 10,
  recoverHighPct: 30,
};

export const roiLimits: Record<keyof RoiInputs, { min: number; max: number; step: number }> = {
  customerValue: { min: 0, max: 1_000_000, step: 10 },
  missedPerMonth: { min: 0, max: 100_000, step: 1 },
  closeRatePct: { min: 0, max: 100, step: 1 },
  recoverLowPct: { min: 0, max: 100, step: 1 },
  recoverHighPct: { min: 0, max: 100, step: 1 },
};

export function clampInput(key: keyof RoiInputs, value: number): number {
  const { min, max } = roiLimits[key];
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function calculateRoi(input: RoiInputs): RoiResult {
  const low = Math.min(input.recoverLowPct, input.recoverHighPct) / 100;
  const high = Math.max(input.recoverLowPct, input.recoverHighPct) / 100;
  const close = input.closeRatePct / 100;

  const customersLow = input.missedPerMonth * low * close;
  const customersHigh = input.missedPerMonth * high * close;
  const monthlyLow = customersLow * input.customerValue;
  const monthlyHigh = customersHigh * input.customerValue;

  return {
    customersLow,
    customersHigh,
    monthlyLow,
    monthlyHigh,
    annualLow: monthlyLow * 12,
    annualHigh: monthlyHigh * 12,
  };
}

const PARAMS: Record<keyof RoiInputs, string> = {
  customerValue: "v",
  missedPerMonth: "m",
  closeRatePct: "c",
  recoverLowPct: "lo",
  recoverHighPct: "hi",
};

/** Query string that reproduces these inputs, for the shareable link. */
export function roiToQuery(input: RoiInputs): string {
  const q = new URLSearchParams();
  for (const key of Object.keys(PARAMS) as (keyof RoiInputs)[]) q.set(PARAMS[key], String(input[key]));
  return q.toString();
}

/** Inputs from a shared link, falling back to defaults for anything missing or invalid. */
export function roiFromQuery(params: Record<string, string | string[] | undefined>): RoiInputs {
  const out = { ...roiDefaults };
  for (const key of Object.keys(PARAMS) as (keyof RoiInputs)[]) {
    const raw = params[PARAMS[key]];
    const text = Array.isArray(raw) ? raw[0] : raw;
    if (text === undefined || text === "") continue;
    const value = Number(text);
    if (Number.isFinite(value)) out[key] = clampInput(key, value);
  }
  return out;
}
