/*
 * How the automated check works. These statements describe the audit engine as
 * documented in docs/API.md (steps, categories, severities and the score formula),
 * so they are facts about the product, not marketing claims.
 */

export type Severity = "critical" | "high" | "medium" | "low";
export type Category = "availability" | "security" | "performance" | "mobile" | "seo" | "conversion";

export const severityOrder: readonly Severity[] = ["critical", "high", "medium", "low"];

/** Points taken off the score of 100 for each finding of that severity. */
export const severityWeights: Record<Severity, number> = {
  critical: 25,
  high: 15,
  medium: 8,
  low: 3,
};

export const severityLabels: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export interface CategoryInfo {
  id: Category;
  label: string;
  /** One line on what the engine looks at. */
  checks: string;
}

export const categories: readonly CategoryInfo[] = [
  { id: "availability", label: "Availability", checks: "Does the site answer, how fast, and through how many redirects" },
  { id: "security", label: "Security", checks: "TLS certificate validity, protocol and days until expiry" },
  { id: "mobile", label: "Mobile", checks: "Viewport, sideways scrolling, tap target sizes, broken images" },
  { id: "performance", label: "Performance", checks: "Largest contentful paint, layout shift, load time" },
  { id: "seo", label: "SEO", checks: "Title, description, robots.txt, sitemap, local business markup" },
  { id: "conversion", label: "Conversion", checks: "A way to book or enquire, a tap-to-call number" },
];

export const categoryLabels: Record<Category, string> = Object.fromEntries(
  categories.map((c) => [c.id, c.label]),
) as Record<Category, string>;

/** The four steps the worker reports, in the order it runs them. */
export const stepLabels: Record<string, { title: string; detail: string }> = {
  reachability: { title: "Reachability", detail: "Requesting the page and following redirects" },
  security: { title: "Security", detail: "Inspecting the TLS certificate" },
  content: { title: "Content", detail: "Reading the page for SEO and conversion paths" },
  screenshots: { title: "Screenshots", detail: "Loading the page on a phone and a desktop" },
};

export const stepOrder = ["reachability", "security", "content", "screenshots"] as const;
