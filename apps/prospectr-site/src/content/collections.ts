/*
 * Content collections behind the dynamic routes:
 *
 *   posts        -> /blog and /blog/[slug]
 *   caseStudies  -> /work and /work/[slug]
 *   careerRoles  -> /careers and /careers/[role]
 *
 * All three are EMPTY on purpose. The business has supplied no articles, no client
 * work it has permission to publish and no open roles, and the site never invents
 * any (see CONTENT_TODO.md). Append an entry and it gets a page, a card on its
 * index page, a sitemap.xml entry and a search entry with no other change.
 *
 * The fixtures at the bottom exist only so the templates can be tested. They are
 * compiled into development builds alone (`import.meta.env.DEV`), are marked
 * `fixture: true`, render with a visible "test fixture" notice and `noindex`, and
 * never appear in an index page, the navigation, the sitemap or search.
 */

export interface ContentBlock {
  heading?: string;
  paragraphs: readonly string[];
}

export interface Post {
  slug: string;
  title: string;
  /** One or two sentences for cards and the meta description. */
  summary: string;
  /** ISO date, for example "2026-12-05". */
  publishedOn: string;
  /** A real, named author. Omit rather than invent one. */
  author?: string;
  body: readonly ContentBlock[];
  fixture?: boolean;
}

export interface CaseStudy {
  slug: string;
  /** Client name. Requires written permission, recorded below. */
  client: string;
  /** Where the client's written permission to be named is kept. Required. */
  permissionRecord: string;
  industry: string;
  summary: string;
  problem: readonly string[];
  work: readonly string[];
  outcome: readonly string[];
  /** Every number needs a source and a measurement period (FR-WEB-035). */
  figures: readonly { label: string; value: string; source: string }[];
  fixture?: boolean;
}

export interface CareerRole {
  slug: string;
  title: string;
  location: string;
  /** For example "Full time" or "Contract". */
  type: string;
  summary: string;
  responsibilities: readonly string[];
  requirements: readonly string[];
  /** How to apply, as visitor-facing text. */
  howToApply: string;
  fixture?: boolean;
}

/** Published articles. None yet. */
export const posts: readonly Post[] = [];

/** Published case studies. None yet: no client has given written permission. */
export const caseStudies: readonly CaseStudy[] = [];

/** Open roles. None yet. */
export const careerRoles: readonly CareerRole[] = [];

/* ---- Development-only fixtures ---- */

const postFixtures: readonly Post[] = import.meta.env.DEV
  ? [
      {
        slug: "fixture-post",
        title: "Fixture article for template testing",
        summary: "Placeholder text that exercises the article template in automated tests. It is not a real article.",
        publishedOn: "2026-01-01",
        body: [
          {
            paragraphs: [
              "This page exists so the article template can be checked for layout and accessibility. It is compiled into development builds only.",
              "Nothing here describes a real event, client or result.",
            ],
          },
          {
            heading: "A second-level heading",
            paragraphs: ["Body copy under a heading, long enough to wrap across more than one line at phone width so that line length and spacing can be judged."],
          },
        ],
        fixture: true,
      },
    ]
  : [];

const caseStudyFixtures: readonly CaseStudy[] = import.meta.env.DEV
  ? [
      {
        slug: "fixture-case-study",
        client: "Fixture Client (not a real business)",
        permissionRecord: "None. This is a test fixture.",
        industry: "Test fixture",
        summary: "Placeholder text that exercises the case study template in automated tests. It is not a real client or a real result.",
        problem: ["A made-up starting point, written only to fill the template."],
        work: ["A made-up description of work, written only to fill the template."],
        outcome: ["No outcome is claimed. Real case studies state measured results with a source."],
        figures: [{ label: "Example figure", value: "n/a", source: "Fixture. A real figure names its source and period here." }],
        fixture: true,
      },
    ]
  : [];

const careerRoleFixtures: readonly CareerRole[] = import.meta.env.DEV
  ? [
      {
        slug: "fixture-role",
        title: "Fixture role for template testing",
        location: "Nowhere",
        type: "Not a real vacancy",
        summary: "Placeholder text that exercises the role template in automated tests. Nobody is being hired through this page.",
        responsibilities: ["Fill the first list in the template.", "Wrap onto a second line at phone width so spacing can be judged."],
        requirements: ["Fill the second list in the template."],
        howToApply: "You cannot apply. This is a test fixture.",
        fixture: true,
      },
    ]
  : [];

export function findPost(slug: string | undefined): Post | undefined {
  return [...posts, ...postFixtures].find((p) => p.slug === slug);
}

export function findCaseStudy(slug: string | undefined): CaseStudy | undefined {
  return [...caseStudies, ...caseStudyFixtures].find((c) => c.slug === slug);
}

export function findCareerRole(slug: string | undefined): CareerRole | undefined {
  return [...careerRoles, ...careerRoleFixtures].find((r) => r.slug === slug);
}
