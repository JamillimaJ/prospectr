/*
 * Glossary (/glossary): the terms a visitor meets in a check result.
 *
 * Definitions describe how the web works or how this product's audit engine
 * behaves (see content/audit.ts). The three Core Web Vitals thresholds are the
 * ones Google publishes; nothing here is a claim about results.
 * Append a term and it appears on the page and in search.
 */

export interface GlossaryTerm {
  /** Anchor id on the page, lowercase with hyphens. */
  id: string;
  term: string;
  /** Spelled-out form of an abbreviation. */
  expansion?: string;
  definition: string;
}

export const glossary: readonly GlossaryTerm[] = [
  {
    id: "audit",
    term: "Audit",
    definition:
      "A run of the fixed rule set against a website. The free check audits the home page. The full audit follows the links from it and tests more pages.",
  },
  {
    id: "canonical-url",
    term: "Canonical URL",
    definition:
      "The one address a page declares as its official location. It stops search engines treating the same page at two addresses as two competing pages.",
  },
  {
    id: "cls",
    term: "CLS",
    expansion: "Cumulative Layout Shift",
    definition:
      "How much the page jumps about while it loads, for example when an image arrives late and pushes the text down. Lower is better. Google treats 0.1 or less as good.",
  },
  {
    id: "core-web-vitals",
    term: "Core Web Vitals",
    definition: "Google's three measurements of how a page feels to use: LCP for loading, CLS for visual stability and INP for responsiveness.",
  },
  {
    id: "evidence",
    term: "Evidence",
    definition:
      "What the check recorded to back a finding: the measurement, the response it received, or a screenshot of the page at phone and desktop width.",
  },
  {
    id: "finding",
    term: "Finding",
    definition: "One defect the check detected. Each finding names the rule that produced it, a severity and a category.",
  },
  {
    id: "inp",
    term: "INP",
    expansion: "Interaction to Next Paint",
    definition:
      "How long the page takes to respond visibly after a tap, click or key press. Google treats 200 milliseconds or less as good.",
  },
  {
    id: "lcp",
    term: "LCP",
    expansion: "Largest Contentful Paint",
    definition:
      "How long the main content of a page takes to appear, usually the headline or the largest image. Google treats 2.5 seconds or less as good.",
  },
  {
    id: "local-business-markup",
    term: "Local business markup",
    definition:
      "Structured data in a page's code that states the business name, address, opening hours and phone number in a form search engines read directly.",
  },
  {
    id: "meta-description",
    term: "Meta description",
    definition: "A short summary in the page's code. Search engines often show it under the page title in results.",
  },
  {
    id: "redirect-chain",
    term: "Redirect chain",
    definition:
      "Several redirects in a row before the real page loads, such as an old address forwarding to another old address. Each hop adds delay, most of all on mobile data.",
  },
  {
    id: "robots-txt",
    term: "robots.txt",
    definition: "A small file at the root of a site that tells search engines and other automated visitors which parts they may read.",
  },
  {
    id: "rule",
    term: "Rule",
    definition:
      "One fixed test in the audit engine, with an identifier and a severity. The same page always produces the same findings, because no judgement or language model is involved.",
  },
  {
    id: "rule-version",
    term: "Rule version",
    definition: "The label on the rule set a check ran against. It changes whenever a rule or a severity weight changes, so two results can be compared fairly.",
  },
  {
    id: "score",
    term: "Score",
    definition:
      "A number from 0 to 100. Every site starts at 100 and each finding takes off points by severity: 25 for critical, 15 for high, 8 for medium and 3 for low. It cannot go below 0.",
  },
  {
    id: "severity",
    term: "Severity",
    definition: "How much a finding matters: critical, high, medium or low. The severity belongs to the rule, so it is the same for every site.",
  },
  {
    id: "sitemap",
    term: "Sitemap",
    definition: "A file, usually sitemap.xml, listing the pages a site wants search engines to find.",
  },
  {
    id: "tap-target",
    term: "Tap target",
    definition: "Anything a visitor presses with a finger: a button, a link, a menu item. Targets that are too small or too close together cause mis-taps on phones.",
  },
  {
    id: "tap-to-call",
    term: "Tap-to-call number",
    definition: "A phone number marked up as a link, so that pressing it on a phone starts the call. A number shown as plain text or inside an image cannot do that.",
  },
  {
    id: "title-tag",
    term: "Title tag",
    definition: "The page's name in its code. It is the text on the browser tab and, usually, the headline of the page's entry in search results.",
  },
  {
    id: "tls-certificate",
    term: "TLS certificate",
    definition:
      "The certificate behind the padlock and the https in an address. When it expires or is misconfigured, browsers show visitors a warning before the page.",
  },
  {
    id: "viewport",
    term: "Viewport",
    definition:
      "The visible area of the screen. A page without a viewport setting renders at desktop width on a phone, which is why the text looks tiny and the page scrolls sideways.",
  },
];
