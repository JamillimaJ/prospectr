/*
 * Which consent regime applies to a visitor (FR-WEB-015). Pure functions, shared by
 * the server middleware (which decides) and the browser (which obeys).
 *
 *   opt_in   EEA, UK, Switzerland, and every visitor whose country is unknown.
 *            Nothing optional runs until it is granted. Accept and reject weigh the same.
 *   opt_out  United States. Analytics may run by default, a "Do not sell or share"
 *            link stays in the footer, and Global Privacy Control counts as an opt-out.
 *   notice   Every other known country. A notice with choices; analytics runs by
 *            default and one click turns it off.
 *
 * `analyticsByDefault` is the single switch per regime. Whether "notice" countries
 * should default to on is a legal call, listed in CONTENT_TODO.md.
 */

export type ConsentPolicy = "opt_in" | "opt_out" | "notice";

export interface Privacy {
  /** ISO 3166-1 alpha-2 country, a test label such as "EU", or "unknown". At most 8 characters. */
  region: string;
  policy: ConsentPolicy;
  /** The request carried a Global Privacy Control signal (Sec-GPC: 1). */
  gpc: boolean;
}

export const regimes: Record<ConsentPolicy, { analyticsByDefault: boolean; doNotSellLink: boolean }> = {
  opt_in: { analyticsByDefault: false, doNotSellLink: false },
  opt_out: { analyticsByDefault: true, doNotSellLink: true },
  notice: { analyticsByDefault: true, doNotSellLink: false },
};

/** EU member states, the three other EEA states, the United Kingdom and Switzerland. */
const OPT_IN_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO",
  "GB", "UK", "CH",
  "EU",
]);

/** Headers a CDN or proxy may set with the visitor's country, in order of preference. */
export const GEO_HEADERS = ["cf-ipcountry", "x-vercel-ip-country", "cloudfront-viewer-country", "x-country-code"] as const;

/** Strictest regime: used whenever the country is not known or not trusted. */
export const STRICTEST: Pick<Privacy, "region" | "policy"> = { region: "unknown", policy: "opt_in" };

export function policyForCountry(country: string | null | undefined): Pick<Privacy, "region" | "policy"> {
  const code = (country ?? "").trim().toUpperCase();
  // "XX" and "T1" are Cloudflare's markers for "no country" and Tor.
  if (!/^[A-Z]{2}$/.test(code) || code === "XX" || code === "T1") return STRICTEST;
  if (OPT_IN_COUNTRIES.has(code)) return { region: code, policy: "opt_in" };
  if (code === "US") return { region: "US", policy: "opt_out" };
  return { region: code, policy: "notice" };
}

/** The development-only `?region=eu|us|other` override. */
export function policyForOverride(value: string | null): Pick<Privacy, "region" | "policy"> | null {
  switch ((value ?? "").toLowerCase()) {
    case "eu":
      return { region: "EU", policy: "opt_in" };
    case "us":
      return { region: "US", policy: "opt_out" };
    case "other":
      return { region: "OTHER", policy: "notice" };
    default:
      return null;
  }
}
