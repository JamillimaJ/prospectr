/*
 * Search index for the header search (FR-WEB-009).
 *
 * Built from the typed content when the site is bundled: there is no crawler and
 * no server call. The search UI imports this module lazily, so the index is a
 * separate chunk that loads the first time someone opens search.
 * Development fixtures are never included.
 */

import { careerRoles, caseStudies, posts } from "./collections";
import { faqGroups } from "./faq";
import { glossary } from "./glossary";
import { industries } from "./industries";
import { locationPath, publishedLocations } from "./locations";
import { legalRoutes, pages, staticRoutes, type Section } from "./pages";
import { services } from "./services";

export interface SearchEntry {
  path: string;
  title: string;
  summary: string;
  headings: string[];
  group: string;
}

const pageGroup: Record<string, string> = { tools: "Tools", company: "Company", resources: "Resources" };

function sectionHeadings(sections: readonly Section[]): string[] {
  const out: string[] = [];
  for (const s of sections) {
    if (s.kind === "faq") out.push(...faqGroups.flatMap((g) => [g.title, ...g.items.map((i) => i.q)]));
    else if (s.kind === "glossary") out.push(...glossary.map((t) => (t.expansion ? `${t.term} (${t.expansion})` : t.term)));
    else {
      if (s.heading) out.push(s.heading);
      if (s.kind === "cards" || s.kind === "steps") out.push(...s.items.map((i) => i.title));
    }
  }
  return out;
}

export const searchEntries: SearchEntry[] = [
  ...staticRoutes.map((r) => ({ path: r.path, title: r.label, summary: r.summary, headings: [...r.headings], group: r.group })),
  ...services.map((s) => ({
    path: `/services/${s.slug}`,
    title: s.name,
    summary: s.summary,
    headings: [s.headline, ...s.deliverables.map((d) => d.title)],
    group: "Services",
  })),
  ...industries.map((i) => ({
    path: `/industries/${i.slug}`,
    title: i.name,
    summary: i.summary,
    headings: [i.headline, ...i.visitors, ...i.watchFor],
    group: "Industries",
  })),
  ...publishedLocations.map((loc) => ({
    path: locationPath(loc),
    title: `${industries.find((i) => i.slug === loc.industry)?.name ?? loc.industry} in ${loc.cityName}`,
    summary: loc.intro,
    headings: [...loc.serviceArea],
    group: "Industries",
  })),
  ...pages.map((p) => ({
    path: p.path,
    title: p.navLabel,
    summary: p.description,
    headings: [p.headline, ...sectionHeadings(p.sections)],
    group: pageGroup[p.footer] ?? "Pages",
  })),
  ...posts.filter((p) => !p.fixture).map((p) => ({ path: `/blog/${p.slug}`, title: p.title, summary: p.summary, headings: p.body.flatMap((b) => (b.heading ? [b.heading] : [])), group: "Resources" })),
  ...caseStudies.filter((c) => !c.fixture).map((c) => ({ path: `/work/${c.slug}`, title: c.client, summary: c.summary, headings: [c.industry], group: "Company" })),
  ...careerRoles.filter((r) => !r.fixture).map((r) => ({ path: `/careers/${r.slug}`, title: r.title, summary: r.summary, headings: [r.location, r.type], group: "Company" })),
  ...legalRoutes.map((r) => ({ path: r.path, title: r.label, summary: r.summary, headings: [...r.headings], group: r.group })),
];
