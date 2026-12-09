/*
 * Solution explainers (FR-WEB-003): the four kinds of system we build, each drawn
 * as a diagram in components/Diagrams.tsx.
 *
 * `steps` is the text alternative shown under every diagram. Its numbering matches
 * the numbered boxes in the drawing, so keep the two in step when either changes.
 * Everything here describes how a solution is put together. Nothing is a result,
 * a number or a client claim.
 */

export type SolutionId = "booking-crm" | "pos-inventory" | "website-rebuild" | "workflow-automation";

export interface Solution {
  id: SolutionId;
  /** Short name for cards and links. */
  name: string;
  /** Heading on the solutions page. */
  title: string;
  /** One or two sentences on what the solution does. */
  summary: string;
  /** Slug of the service page that sells this solution. */
  serviceSlug: string;
  /** The things this solution joins together. */
  connects: readonly string[];
  /** Accessible name of the diagram (the SVG title element). */
  svgTitle: string;
  /** Longer description of the diagram (the SVG desc element). */
  svgDesc: string;
  /** Ordered text alternative. One entry per numbered box in the diagram. */
  steps: readonly string[];
}

export const solutions: readonly Solution[] = [
  {
    id: "booking-crm",
    name: "Booking and CRM",
    title: "Booking and enquiry systems",
    summary:
      "A request made on your website is saved once, confirmed to the customer and put in front of your team, without anyone retyping it.",
    serviceSlug: "booking-crm-systems",
    connects: ["The booking or enquiry form on your website", "One record of every request, with its source", "A confirmation message to the customer", "A notification to your team"],
    svgTitle: "How a booking or enquiry travels from your website to your team",
    svgDesc:
      "A flow from top to bottom. A customer on a phone fills in the booking or enquiry form on your website. The form saves one request record. From that record two things happen side by side: the customer receives a confirmation, and your team receives a notification.",
    steps: [
      "A customer opens your website, usually on a phone.",
      "They fill in a booking or enquiry form that asks only what the job needs.",
      "The request is saved once, as a single record that notes where it came from.",
      "The customer gets a confirmation message straight away.",
      "Your team gets a notification, and works from one list of requests.",
    ],
  },
  {
    id: "pos-inventory",
    name: "POS and inventory",
    title: "POS and inventory links",
    summary:
      "The system you already sell from feeds the website, so prices and availability online match the shelf, and a failed update tells you instead of sitting unnoticed.",
    serviceSlug: "pos-inventory",
    connects: ["Your till or point-of-sale system", "A scheduled catalogue sync", "The product pages on your website", "An alert to you when a sync fails"],
    svgTitle: "How stock and prices flow from your till to your website",
    svgDesc:
      "A flow from top to bottom. Your till or point-of-sale system feeds a catalogue sync. The sync has two outcomes side by side: on the left it updates your website, and on the right, shown with a dashed line, it sends you a failure alert if a sync does not complete. Below the website, a shopper sees what is in stock before travelling.",
    steps: [
      "Your till or point-of-sale system stays the place where products, prices and stock are kept.",
      "A sync copies products, prices and availability out of it on a schedule.",
      "Your website shows what the sync delivered, with no retyping.",
      "If a sync fails, you get an alert, so stale data does not sit unnoticed.",
      "A shopper checks the site and sees what is on the shelf before they travel.",
    ],
  },
  {
    id: "website-rebuild",
    name: "Website rebuild",
    title: "Website rebuilds",
    summary:
      "A rebuild starts from the audit findings and ends with the same audit run again, so you can compare the old site and the new one on the same rules.",
    serviceSlug: "web-platforms",
    connects: ["The audit findings for your current site", "A page plan agreed before design starts", "A build designed for a phone first", "Redirects from your old addresses", "A second audit of the finished site"],
    svgTitle: "The stages of a website rebuild, from audit to re-audit",
    svgDesc:
      "Five stages in a single column, each leading to the next. Audit findings, then a page plan, then a mobile-first build, then redirects from the old addresses, then a re-audit that applies the same rules to the new site.",
    steps: [
      "The audit lists what is wrong with the current site, ranked, with evidence.",
      "We agree a page plan with you before any design work starts.",
      "The site is built for a 390 pixel phone first, then widened for tablets and desktops.",
      "Redirects send your old addresses to the new pages, so existing links keep working.",
      "The same audit runs on the finished site, and you see the before and the after.",
    ],
  },
  {
    id: "workflow-automation",
    name: "Workflow automation",
    title: "Workflow automation",
    summary:
      "The steps that are the same every time run on their own. The ones that need judgement go to a person, with the details already in front of them.",
    serviceSlug: "workflow-automation",
    connects: ["Wherever enquiries arrive today", "One record per enquiry", "Automatic reminders, follow-ups and hand-offs", "A person for every judgement call"],
    svgTitle: "How an enquiry is routed between automatic steps and people",
    svgDesc:
      "A flow from top to bottom. An enquiry arrives and its details are saved as one record. A decision follows: is this step the same every time? If yes, the left branch runs an automatic step such as a reminder, a follow-up or a hand-off. If no, the right branch passes it to a person who decides.",
    steps: [
      "An enquiry arrives, from a form, a phone note or an email.",
      "Its details are typed once and saved as one record.",
      "Each step that follows is sorted: is it the same every time, or does it need judgement?",
      "Steps that never vary run automatically: reminders, follow-ups and hand-offs between tools.",
      "Anything that needs judgement goes to a person, with the record in front of them.",
    ],
  },
];

export function findSolution(id: SolutionId): Solution {
  // Every SolutionId has an entry above; the fallback only satisfies the type checker.
  return solutions.find((s) => s.id === id) ?? solutions[0]!;
}

/** The solution sold through a given service page, if there is one. */
export function solutionForService(serviceSlug: string | undefined): Solution | undefined {
  return solutions.find((s) => s.serviceSlug === serviceSlug);
}
