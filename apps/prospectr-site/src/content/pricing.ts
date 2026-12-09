/*
 * Pricing packages. The STRUCTURE is real; the AMOUNTS are placeholders.
 *
 * `priceFrom: null` renders as "Quoted per project" so that no invented figure is
 * ever shown to a visitor. Set a number (in `currency`) once the business has
 * agreed its prices. See CONTENT_TODO.md.
 */

export interface PricingPackage {
  id: string;
  name: string;
  /** Who it is for, one sentence. */
  audience: string;
  /** PLACEHOLDER. Starting price in whole units of `currency`, or null until agreed. */
  priceFrom: number | null;
  /** How the price is charged. */
  billing: "one-off" | "monthly";
  includes: readonly string[];
  /** Slug of the service detail page. */
  serviceSlug: string;
}

/** PLACEHOLDER. ISO 4217 currency for every amount on the site. */
export const currency = "USD";

/** PLACEHOLDER. BCP 47 locale used to format amounts. */
export const locale = "en-US";

export const packages: readonly PricingPackage[] = [
  {
    id: "fix",
    name: "Audit and fix",
    audience: "Your site is basically sound and has specific defects.",
    priceFrom: null,
    billing: "one-off",
    includes: [
      "Full audit across up to ten pages",
      "Ranked findings with evidence",
      "Agreed repairs on your existing site",
      "Re-audit to confirm the fixes",
    ],
    serviceSlug: "website-audit",
  },
  {
    id: "rebuild",
    name: "Rebuild",
    audience: "Patching the current site would cost more than replacing it.",
    priceFrom: null,
    billing: "one-off",
    includes: [
      "Page structure and copy plan",
      "Mobile-first responsive build",
      "Enquiry or booking route on every page",
      "Search foundations and redirects",
      "Handover and final audit report",
    ],
    serviceSlug: "web-platforms",
  },
  {
    id: "care",
    name: "Care plan",
    audience: "You want the site watched and kept in order after launch.",
    priceFrom: null,
    billing: "monthly",
    includes: [
      "Scheduled re-audits",
      "Updates and verified backups",
      "Monthly allowance of small changes",
      "A person on every new critical finding",
    ],
    serviceSlug: "managed-care",
  },
];

export const pricingNotes: readonly string[] = [
  "Every quote is fixed in writing before work starts.",
  "The free website check costs nothing and does not commit you to anything.",
  "Booking, stock and automation work is scoped separately because it depends on the systems you already use.",
];
