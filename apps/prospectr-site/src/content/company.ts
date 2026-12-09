/*
 * Everything the business has to supply lives in this one file.
 *
 * Any value written as "[TODO: ...]" is a PLACEHOLDER, not a fact. The site hides
 * placeholder contact details from visitors and shows placeholder legal details in
 * square brackets on the (draft) legal pages. Each one is listed in CONTENT_TODO.md.
 * Replace the value here and it updates everywhere.
 */

const TODO_PREFIX = "[TODO";

/** True while a value is still a placeholder waiting for the business to supply it. */
export function isPlaceholder(value: string | null | undefined): boolean {
  return value == null || value.startsWith(TODO_PREFIX);
}

export const company = {
  /** Product and trading name shown in the header, footer and page titles. */
  brand: "Prospectr",

  /**
   * PLACEHOLDER. Public origin of the live site, no trailing slash.
   * Set VITE_SITE_URL at build time or replace the fallback. It feeds canonical
   * links, Open Graph URLs, robots.txt and sitemap.xml.
   */
  siteUrl: (import.meta.env.VITE_SITE_URL ?? "https://prospectr.example").replace(/\/+$/, ""),

  /** PLACEHOLDER. Registered legal entity that operates the site and sends outreach. */
  legalEntity: "[TODO: registered legal entity name]",

  /** PLACEHOLDER. Company registration number and where it is registered. */
  registration: "[TODO: company registration number and jurisdiction]",

  /** PLACEHOLDER. Registered postal address. Required in outreach email footers too. */
  postalAddress: "[TODO: registered postal address]",

  /** PLACEHOLDER. General contact address shown on the contact page. */
  contactEmail: "[TODO: public contact email address]",

  /** PLACEHOLDER. Address for privacy, data-access and deletion requests. */
  privacyEmail: "[TODO: privacy contact email address]",

  /** PLACEHOLDER. Optional phone number. Leave as a placeholder to hide it. */
  phone: "[TODO: public phone number, if any]",

  /** PLACEHOLDER. Law that governs the terms, for example "England and Wales". */
  governingLaw: "[TODO: governing law and courts]",

  /**
   * True until a lawyer has reviewed the privacy, terms, cookie and "how we found
   * you" pages. While true, each shows a draft notice and is kept out of search indexes.
   */
  legalDraft: true as boolean,

  /** PLACEHOLDER. Date the legal pages were last reviewed, ISO format. */
  legalReviewedOn: "[TODO: date of legal review]",

  /**
   * PLACEHOLDER. How quickly the team commits to answer an enquiry, as visitor-facing
   * text such as "within one working day". Null hides the promise entirely.
   */
  replyPromise: null as string | null,

  /**
   * PLACEHOLDER. The public sources the outreach team actually uses to find businesses.
   * The "How we found you" page lists these verbatim, so they must be accurate.
   */
  outreachSources: [
    "[TODO: confirm source 1, for example public business directories and map listings]",
    "[TODO: confirm source 2, for example the business's own public website]",
  ],

  /** PLACEHOLDER. How long audit results and screenshots are kept. */
  retention: {
    teaserResults: "[TODO: retention period for free check results and screenshots]",
    inquiries: "[TODO: retention period for enquiries]",
  },

  /** PLACEHOLDER. Third parties that process personal data (hosting, email, and so on). */
  subprocessors: ["[TODO: list hosting, email delivery and any other processors]"],
} as const;

export type Company = typeof company;
