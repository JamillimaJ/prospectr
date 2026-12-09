/*
 * Niche-and-city pages (FR-WEB-011): /industries/<industry slug>/<city slug>.
 *
 * `locations` is EMPTY on purpose. The business has not told us which areas it
 * serves, and a city page for a place it does not serve would be a fabricated
 * claim. CONTENT_TODO.md lists what is needed.
 *
 * To publish a page, append an entry. It must pass `passesQualityGate`, or it is
 * treated as if it did not exist: no page, no sitemap entry, no search entry, no
 * link from the industry page. The gate is what keeps these pages from becoming
 * the same paragraph with the city name swapped.
 */

import { industries } from "./industries";

export interface LocalFact {
  /** Something true and specific about serving this trade in this place. */
  fact: string;
  /** Where the fact comes from, shown to the visitor next to it. */
  source: string;
}

export interface Location {
  /** Slug of an entry in industries.ts. */
  industry: string;
  /** URL segment, for example "austin-tx". */
  city: string;
  /** Display name, for example "Austin". */
  cityName: string;
  /** State, county or country, for example "Texas". */
  region: string;
  /** Written for this place and trade alone. No template sentences. */
  intro: string;
  /** Neighbourhoods, districts or postcodes actually served. */
  serviceArea: readonly string[];
  localFacts: readonly LocalFact[];
  /** True only for the development test fixture. */
  fixture?: boolean;
}

/** PLACEHOLDER. Real service areas, supplied by the business. None yet. */
export const locations: readonly Location[] = [];

export const qualityGate = {
  minIntroWords: 60,
  minServiceAreas: 3,
  minLocalFacts: 2,
} as const;

function words(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** The intro with the place names removed, so two pages that differ only by city compare equal. */
function fingerprint(loc: Location): string {
  return loc.intro
    .toLowerCase()
    .split(loc.cityName.toLowerCase())
    .join("")
    .split(loc.region.toLowerCase())
    .join("")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Reasons a location fails the thin-content gate. An empty list means it may be published. */
export function qualityProblems(loc: Location, among: readonly Location[] = locations): string[] {
  const problems: string[] = [];
  if (!industries.some((i) => i.slug === loc.industry)) problems.push(`Unknown industry "${loc.industry}".`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(loc.city)) problems.push("City slug must be lowercase letters, digits and hyphens.");
  if (words(loc.intro) < qualityGate.minIntroWords) problems.push(`Intro needs at least ${qualityGate.minIntroWords} words written for this place.`);
  if (new Set(loc.serviceArea.map((a) => a.trim().toLowerCase()).filter(Boolean)).size < qualityGate.minServiceAreas) {
    problems.push(`List at least ${qualityGate.minServiceAreas} distinct areas served.`);
  }
  const sourced = loc.localFacts.filter((f) => f.fact.trim() && f.source.trim());
  if (sourced.length < qualityGate.minLocalFacts) problems.push(`Needs at least ${qualityGate.minLocalFacts} local facts, each with a source.`);
  const print = fingerprint(loc);
  if (among.some((other) => other !== loc && fingerprint(other) === print)) problems.push("Intro repeats another location's intro with the place name swapped.");
  return problems;
}

export function passesQualityGate(loc: Location, among: readonly Location[] = locations): boolean {
  return qualityProblems(loc, among).length === 0;
}

/** Locations that may be shown, linked, indexed and searched. */
export const publishedLocations: readonly Location[] = locations.filter((loc) => passesQualityGate(loc));

export function locationsFor(industrySlug: string): readonly Location[] {
  return publishedLocations.filter((loc) => loc.industry === industrySlug);
}

export function locationPath(loc: Location): string {
  return `/industries/${loc.industry}/${loc.city}`;
}

/*
 * Development-only fixture, so the template and the gate are exercised by tests
 * while no real location exists. It is not in `locations`, so it never reaches
 * the sitemap, search, navigation or an industry page, and it renders `noindex`
 * under a visible notice. Production builds compile it out.
 */
const locationFixtures: readonly Location[] = import.meta.env.DEV
  ? [
      {
        industry: "dental-clinics",
        city: "fixture-city",
        cityName: "Fixture City",
        region: "Testland",
        intro:
          "This page is a test fixture and describes no real place. It exists so the niche-and-city template can be checked for layout, accessibility and structured data while the business has not yet supplied its real service areas. A published page carries an introduction written for one town and one trade: who the customers are, how they search, and what a clinic there needs from its website that a clinic elsewhere might not. This paragraph is long enough to pass the same length rule a real one must pass.",
        serviceArea: ["North Fixture", "Fixture Old Town", "Fixture Riverside"],
        localFacts: [
          { fact: "A real page states something checkable about the area here.", source: "Fixture. A real fact names its source." },
          { fact: "A second, different fact is required before a page may be published.", source: "Fixture. A real fact names its source." },
        ],
        fixture: true,
      },
    ]
  : [];

/** Lookup for the route. Unknown, failing and (in production) fixture locations return undefined. */
export function findLocation(industrySlug: string | undefined, citySlug: string | undefined): Location | undefined {
  const match = (loc: Location): boolean => loc.industry === industrySlug && loc.city === citySlug;
  return publishedLocations.find(match) ?? locationFixtures.find((loc) => match(loc) && passesQualityGate(loc, locationFixtures));
}
