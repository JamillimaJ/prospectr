/*
 * Industry pages (FR-WEB-002). Slugs follow the sitemap in docs/FEATURE_LIST.md.
 *
 * ADDING AN INDUSTRY: append one entry to the `industries` array below. Nothing
 * else needs editing. That entry alone produces:
 *
 *   - the page          /industries/<slug>       (routes/industries/[slug]/index.tsx)
 *   - a card on the index page /industries       (routes/industries/index.tsx)
 *   - a navigation entry in the header menu and the footer (content/nav.ts)
 *   - a sitemap.xml entry                        (content/sitemap.ts)
 *   - a search entry                             (content/search-index.ts)
 *   - an option in the enquiry form's "Type of business" list
 *
 * City pages under an industry (/industries/<slug>/<city>) come from
 * content/locations.ts and are listed on the industry page automatically.
 *
 * The "visitors" lines describe what a customer in that trade typically wants
 * from a website. They are reasoning, not statistics, and carry no numbers.
 */

export interface Industry {
  slug: string;
  name: string;
  headline: string;
  summary: string;
  intro: string;
  /** What a visitor to this kind of business is trying to do. */
  visitors: readonly string[];
  /** Defects the audit commonly matters most for here, phrased as checks. */
  watchFor: readonly string[];
  /** Service slugs most relevant to this industry. */
  services: readonly string[];
  /**
   * The free check's niche for this trade, when one of its rule packs fits.
   * The industry page's "check my site" link passes it on as /free-audit?niche=...
   */
  auditNiche?: AuditNiche;
}

/** Niche values the free check accepts (POST /public/teaser `niche`). */
export type AuditNiche = "dental" | "home_services" | "gym" | "retail" | "other";

export const industries: readonly Industry[] = [
  {
    slug: "dental-clinics",
    auditNiche: "dental",
    name: "Dental clinics",
    headline: "Websites for dental clinics that fill the appointment book.",
    summary: "Online booking, clear treatment pages and a site that works on the phone a patient is holding.",
    intro:
      "A patient with toothache searches on a phone and picks a clinic within minutes. If your site is slow, or hides the booking route, that decision goes elsewhere.",
    visitors: ["Book an appointment without ringing", "Check whether you take new patients", "Find the address, hours and emergency number"],
    watchFor: ["No way to book or enquire online", "No tap-to-call number", "Text too small to read on a phone", "Missing local business markup"],
    services: ["booking-crm-systems", "web-platforms", "website-audit"],
  },
  {
    slug: "plumbing-home-services",
    auditNiche: "home_services",
    name: "Plumbing and home services",
    headline: "When a pipe bursts, your website has seconds to earn the call.",
    summary: "Fast mobile pages with the phone number one tap away and a short form for jobs that can wait.",
    intro:
      "Emergency trades win work from people standing in water with a phone in one hand. They will not pinch and zoom. They will ring the first number they can tap.",
    visitors: ["Call now", "See whether you cover their area", "Request a quote for planned work"],
    watchFor: ["Phone number shown as an image or plain text", "Page scrolls sideways on a phone", "Slow first paint on mobile data", "Expired or missing TLS certificate"],
    services: ["website-audit", "web-platforms", "workflow-automation"],
  },
  {
    slug: "gyms-fitness",
    auditNiche: "gym",
    name: "Gyms and fitness studios",
    headline: "Turn a late-night search into a trial session.",
    summary: "Class timetables, trial sign-ups and membership enquiries that work without a phone call.",
    intro:
      "People decide to join a gym at odd hours. Your front desk is closed; your website is not. It should take the sign-up while the motivation lasts.",
    visitors: ["See the timetable and prices", "Book a trial or a tour", "Check opening hours and location"],
    watchFor: ["Timetable published as an image", "No sign-up or enquiry form", "Heavy pages that stall on mobile", "Missing page descriptions for search"],
    services: ["booking-crm-systems", "web-platforms", "workflow-automation"],
  },
  {
    slug: "retail",
    auditNiche: "retail",
    name: "Retail shops",
    headline: "Show shoppers what is on the shelf before they travel.",
    summary: "Accurate stock and prices online, clear opening hours, and a site that loads on a phone in the car park.",
    intro:
      "Shoppers check before they set off. A site with last season's stock, or none at all, sends them to whoever answers the question first.",
    visitors: ["Check that an item is in stock", "Confirm hours and directions", "Ask a question about a product"],
    watchFor: ["Broken product images", "No contact route besides a postal address", "Layout shift while the page loads", "No sitemap for search engines"],
    services: ["pos-inventory", "web-platforms", "website-audit"],
  },
  {
    slug: "hvac-electrical",
    auditNiche: "home_services",
    name: "HVAC and electrical",
    headline: "Be the contractor whose site answers the question.",
    summary: "Service-area pages, quote requests and emergency contact details that work on any screen.",
    intro:
      "Heating fails in winter and wiring faults do not keep office hours. Customers want to know three things quickly: do you do this, do you come here, and how do they reach you.",
    visitors: ["Request a quote", "Reach someone for an urgent fault", "Check qualifications and service area"],
    watchFor: ["No tap-to-call number", "Quote form missing or broken", "Small tap targets on mobile", "Slow server response"],
    services: ["website-audit", "booking-crm-systems", "web-platforms"],
  },
  {
    slug: "law-professional-services",
    name: "Law and professional services",
    headline: "A first impression that matches the quality of your advice.",
    summary: "Clear practice pages, secure enquiry forms and a site that signals care before the first conversation.",
    intro:
      "Clients choosing an adviser read the website as evidence of how you work. A security warning or a broken layout raises a doubt that good advice then has to overcome.",
    visitors: ["Understand whether you handle their matter", "Make a confidential enquiry", "Find who to speak to"],
    watchFor: ["TLS problems on a page with a contact form", "No enquiry route beyond an email address", "Missing titles and descriptions", "Console errors on load"],
    services: ["web-platforms", "website-audit", "booking-crm-systems"],
  },
  {
    slug: "restaurants-hospitality",
    name: "Restaurants and hospitality",
    headline: "Menu, hours, table. In that order, on a phone.",
    summary: "Readable menus, reservations and opening hours that are correct and quick to reach.",
    intro:
      "Hungry people are impatient. They want the menu as text they can read, tonight's hours, and a way to book. A PDF that takes ten seconds to open loses the table.",
    visitors: ["Read the menu", "Book a table", "Check hours and find the door"],
    watchFor: ["Menu served as a large download", "No booking link", "Page wider than the phone screen", "No local business markup for hours and address"],
    services: ["booking-crm-systems", "web-platforms", "managed-care"],
  },
  {
    slug: "real-estate",
    name: "Real estate",
    headline: "Listings that load before the buyer loses interest.",
    summary: "Fast listing pages, viewing requests and enquiry tracking for agencies and independent agents.",
    intro:
      "Property pages carry many large photos, and that is where most agency sites slow to a crawl. Buyers browse on phones between other things; a stalled gallery ends the visit.",
    visitors: ["Browse listings quickly", "Request a viewing", "Ask for a valuation"],
    watchFor: ["Slow largest contentful paint from oversized photos", "Broken images on older listings", "Viewing request form missing", "Long redirect chains"],
    services: ["web-platforms", "booking-crm-systems", "workflow-automation"],
  },
  {
    slug: "auto-repair",
    name: "Auto repair",
    headline: "Make booking a service as easy as finding your number.",
    summary: "Service booking, quote requests and a mobile site for drivers who are searching from the roadside.",
    intro:
      "A driver with a warning light searches from the car. Your site should tell them you can help, show them how to reach you, and let them book a slot without waiting on hold.",
    visitors: ["Book a service or inspection", "Call about a breakdown", "Check what you work on"],
    watchFor: ["No online booking or enquiry", "Phone number not tappable", "Tiny text and tap targets", "Site unreachable or slow to answer"],
    services: ["booking-crm-systems", "website-audit", "web-platforms"],
  },
  {
    slug: "enterprise-smb-systems",
    name: "Growing small businesses",
    headline: "When the website has to connect to everything else.",
    summary: "For businesses that have outgrown a brochure site and need it joined to booking, stock and follow-up.",
    intro:
      "Past a certain size the website stops being a leaflet and becomes part of operations. Enquiries, stock and schedules need to move between systems without someone retyping them.",
    visitors: ["Self-serve what used to need a phone call", "Get a fast, accurate answer", "Trust that a request will not be lost"],
    watchFor: ["Enquiries arriving with no record of their source", "Stock or prices out of date online", "Regressions after each site change", "No monitoring between changes"],
    services: ["workflow-automation", "pos-inventory", "managed-care"],
  },
];

export function findIndustry(slug: string | undefined): Industry | undefined {
  return industries.find((i) => i.slug === slug);
}
