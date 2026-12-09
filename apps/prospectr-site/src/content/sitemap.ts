import { careerRoles, caseStudies, posts } from "./collections";
import { industries } from "./industries";
import { locationPath, publishedLocations } from "./locations";
import { legalRoutes, pages, staticRoutes } from "./pages";
import { services } from "./services";

/*
 * Indexable paths, in sitemap order, derived from the content registries.
 *
 * In:  hand-built pages (staticRoutes), every service and industry, registry
 *      pages whose state is "live", locations that pass the quality gate, and
 *      any published article, case study or role.
 * Out: planned and empty pages, development fixtures, utility pages (thank-you,
 *      unsubscribe, 404, 500), client pages, and the legal pages while they are drafts.
 */
export function indexablePaths(includeLegal: boolean): string[] {
  const live = (prefix: string): string[] => pages.filter((p) => p.state === "live" && p.path.startsWith(prefix)).map((p) => p.path);
  const fixed = staticRoutes.map((r) => r.path);
  const livePaths = pages.filter((p) => p.state === "live").map((p) => p.path);

  const ordered = [
    ...fixed.filter((p) => p === "/" || p === "/free-audit"),
    "/services",
    ...services.map((s) => `/services/${s.slug}`),
    ...fixed.filter((p) => p === "/solutions"),
    "/industries",
    ...industries.map((i) => `/industries/${i.slug}`),
    ...publishedLocations.map(locationPath),
    ...fixed,
    ...live("/tools/"),
    ...livePaths,
    ...posts.filter((p) => !p.fixture).map((p) => `/blog/${p.slug}`),
    ...caseStudies.filter((c) => !c.fixture).map((c) => `/work/${c.slug}`),
    ...careerRoles.filter((r) => !r.fixture).map((r) => `/careers/${r.slug}`),
    // Legal pages are noindex while they are drafts, so they stay out until reviewed.
    // Unsubscribe is a utility page and is never listed.
    ...(includeLegal ? legalRoutes.filter((r) => r.draft).map((r) => r.path) : []),
  ];
  return [...new Set(ordered)];
}
