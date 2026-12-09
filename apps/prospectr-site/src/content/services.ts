/*
 * Service catalogue. Slugs follow the sitemap in docs/FEATURE_LIST.md.
 * Add a service by appending an entry: the index page, detail page, navigation,
 * sitemap.xml and JSON-LD all read from this array.
 *
 * Deliverables describe what the service is, and need the business to confirm
 * them (see CONTENT_TODO.md). Nothing here is a result, a number or a client claim.
 */

import type { Category } from "./audit";

export interface Service {
  slug: string;
  /** Short name for navigation and cards. */
  name: string;
  /** Page headline. */
  headline: string;
  /** One or two sentences for cards, meta description and JSON-LD. */
  summary: string;
  /** Opening paragraph on the detail page. */
  intro: string;
  /** Audit categories this service most directly addresses. */
  addresses: readonly Category[];
  /** Signs that a business needs this. */
  signs: readonly string[];
  /** What the client receives. */
  deliverables: readonly { title: string; detail: string }[];
  /** What the client has to bring. */
  fromYou: readonly string[];
  /** Key into content/pricing.ts, when a package maps to this service. */
  packageId?: string;
}

export const services: readonly Service[] = [
  {
    slug: "website-audit",
    name: "Website audit and fixes",
    headline: "Find the faults. Fix the ones that cost you customers.",
    summary:
      "A full audit of your site with screenshots as evidence, followed by fixes for the defects that block enquiries.",
    intro:
      "The free check reads your home page. The full audit follows your links, tests up to nine more pages and records evidence for every finding. You get a ranked list, and we repair what is worth repairing on the site you already have.",
    addresses: ["availability", "security", "mobile", "performance", "seo", "conversion"],
    signs: [
      "The site looks fine on your laptop and wrong on a phone.",
      "Enquiries dropped and nobody changed anything.",
      "A browser warns visitors that the connection is not secure.",
      "You do not know when the site was last checked by anyone.",
    ],
    deliverables: [
      { title: "Ranked findings", detail: "Every defect with its severity, the rule that caught it and a screenshot where one applies." },
      { title: "Fix plan", detail: "Which findings we recommend fixing, in what order, and which are not worth your money." },
      { title: "Repairs", detail: "The agreed fixes applied to your existing site, then a second audit to confirm they held." },
    ],
    fromYou: ["Access to your website's admin area or hosting", "A named person who can approve changes"],
    packageId: "fix",
  },
  {
    slug: "web-platforms",
    name: "Website rebuild",
    headline: "A new website, built to be found and built to be used on a phone.",
    summary:
      "A replacement site for businesses whose current one is past repair: fast on mobile, clear about what you do, easy to contact.",
    intro:
      "Some sites cost more to patch than to replace. When the audit says so, we rebuild: the same business, the same domain, a site that loads quickly on a phone and gives every visitor an obvious next step.",
    addresses: ["mobile", "performance", "seo", "conversion"],
    signs: [
      "The audit lists more critical findings than you have pages.",
      "Nobody on your team can edit the site any more.",
      "The design predates smartphones.",
      "Customers ring to ask things the website should have told them.",
    ],
    deliverables: [
      { title: "Structure and copy plan", detail: "A page list agreed with you before any design work starts." },
      { title: "Responsive build", detail: "Designed for a 390 pixel phone first, then widened for tablets and desktops." },
      { title: "Search foundations", detail: "Titles, descriptions, a sitemap, redirects from your old addresses and local business markup." },
      { title: "Handover", detail: "A walkthrough of how to edit your own content, and a final audit report of the new site." },
    ],
    fromYou: ["Your logo, photos and any existing copy you want to keep", "Access to your domain settings", "Timely feedback at each review point"],
    packageId: "rebuild",
  },
  {
    slug: "booking-crm-systems",
    name: "Booking and enquiry systems",
    headline: "Let customers book or ask without picking up the phone.",
    summary:
      "Online booking, enquiry forms and a simple record of who asked for what, connected to the website.",
    intro:
      "A site with no way to book or enquire sends people back to the search results. We add the missing path: a booking flow or an enquiry form, a confirmation for the customer, and one place where your team sees every request.",
    addresses: ["conversion"],
    signs: [
      "The audit flags that there is no way to book or enquire online.",
      "Requests arrive by phone, text and social media, and some get lost.",
      "You confirm appointments by hand.",
    ],
    deliverables: [
      { title: "Booking or enquiry flow", detail: "Fitted to how you actually take work, not to a generic template." },
      { title: "Confirmations", detail: "An automatic message to the customer and a notification to your team." },
      { title: "A single inbox of requests", detail: "Every request recorded with its source, so follow-up does not depend on memory." },
    ],
    fromYou: ["Your opening hours, services and how long each takes", "Who should be notified of new requests"],
  },
  {
    slug: "pos-inventory",
    name: "POS and inventory links",
    headline: "Show what you actually have in stock.",
    summary:
      "Connect your point-of-sale and stock records to the website so prices and availability stay correct without retyping.",
    intro:
      "Retyping stock into a website is the job nobody does on a busy day. We connect the site to the system you already sell from, so what customers see online matches the shelf.",
    addresses: ["conversion"],
    signs: [
      "Website prices differ from till prices.",
      "Customers ask for items the site shows and you sold out of last week.",
      "Updating the catalogue takes someone an afternoon.",
    ],
    deliverables: [
      { title: "Integration review", detail: "What your current POS can export, and what it cannot." },
      { title: "Catalogue sync", detail: "Products, prices and availability flowing from your system to the site." },
      { title: "Failure alerts", detail: "A notification when a sync fails, so stale data does not sit unnoticed." },
    ],
    fromYou: ["The name and plan of your POS or stock system", "Administrator access to it"],
  },
  {
    slug: "workflow-automation",
    name: "Workflow automation",
    headline: "Stop copying the same details between systems.",
    summary:
      "Automations for the repetitive steps around an enquiry: reminders, follow-ups, hand-offs between tools.",
    intro:
      "Most small teams run on a handful of tools that do not talk to each other. We map what happens after an enquiry arrives and automate the steps that are the same every time, leaving the judgement calls with people.",
    addresses: ["conversion"],
    signs: [
      "The same customer details are typed into three places.",
      "Follow-ups happen when someone remembers.",
      "Nobody can say how many enquiries came in last month.",
    ],
    deliverables: [
      { title: "Process map", detail: "The current steps written down, with the manual ones marked." },
      { title: "Automations", detail: "Built on tools you already pay for wherever that is possible." },
      { title: "Runbook", detail: "What each automation does and how to switch it off." },
    ],
    fromYou: ["A walk through how an enquiry is handled today", "Access to the tools involved"],
  },
  {
    slug: "managed-care",
    name: "Care plan",
    headline: "Someone watching the site after launch.",
    summary:
      "Ongoing monitoring, updates and a scheduled re-audit, so the defects we fixed do not come back unnoticed.",
    intro:
      "Websites decay. Certificates expire, plugins age, a well-meant edit breaks the mobile layout. A care plan re-runs the audit on a schedule and puts a person on anything it finds.",
    addresses: ["availability", "security", "performance"],
    signs: [
      "The site has gone down before and a customer told you first.",
      "Updates are applied when something breaks.",
      "The TLS certificate has lapsed at least once.",
    ],
    deliverables: [
      { title: "Scheduled audits", detail: "The same deterministic checks, repeated, with changes since the last run highlighted." },
      { title: "Updates and backups", detail: "Applied on a regular cycle and verified afterwards." },
      { title: "Small changes", detail: "An agreed allowance of content and layout edits each month." },
    ],
    fromYou: ["Ongoing access to hosting and the site's admin area"],
    packageId: "care",
  },
  {
    slug: "custom-software",
    name: "Custom software",
    headline: "Software shaped around the way you already work.",
    summary:
      "A purpose-built tool for the job no off-the-shelf product fits: an internal system, a customer portal, a calculator, a scheduling board.",
    intro:
      "Most businesses should buy software, not commission it. Custom work earns its cost only when the thing you need does not exist, or when bending a product to fit would take longer than building the right one. We start by trying to talk you out of it. If the case survives, we write down what the software must do, build the smallest version that does it, and extend from there.",
    addresses: ["conversion"],
    signs: [
      "A spreadsheet has become the system the business runs on.",
      "You pay for a large product and use one corner of it.",
      "Staff keep a paper workaround beside the official tool.",
      "Two products each do half the job and neither will talk to the other.",
    ],
    deliverables: [
      { title: "Written specification", detail: "What the software does, who uses it and what it will not do, agreed before any code is written." },
      { title: "Working software in stages", detail: "A usable first version, then additions at agreed review points, so you steer with the real thing in your hands." },
      { title: "Source code and documentation", detail: "Yours to keep, with notes on how it is built and how to run it." },
      { title: "Handover", detail: "A walkthrough for the people who will use it and for whoever will maintain it." },
    ],
    fromYou: ["Someone who knows the current process in detail", "Example data, with anything sensitive removed", "A decision-maker available at each review"],
  },
  {
    slug: "mobile-apps",
    name: "Mobile apps",
    headline: "An app, when a website is not enough.",
    summary:
      "Phone apps for customers or staff, built when the job needs something a mobile website cannot do, such as offline use or the camera.",
    intro:
      "A fast mobile website does most of what people ask an app to do, and nobody has to install it. So the first question is whether you need an app at all. Sometimes the answer is yes: staff working without signal, a tool that leans on the camera or notifications, something customers open every day. Then we build it, and we keep the website doing what it does best.",
    addresses: ["mobile", "conversion"],
    signs: [
      "Staff need the tool in places with no signal.",
      "The job depends on the phone's camera, location or notifications.",
      "Customers come back often enough to want an icon on the home screen.",
    ],
    deliverables: [
      { title: "App or website: a recommendation", detail: "A plain answer on which one fits, with the reasons, before you commit to either." },
      { title: "The app", detail: "Built for the platforms your users actually carry, and tested on real devices." },
      { title: "Store submission", detail: "Listings prepared and submitted under your own developer accounts, so the app stays yours." },
      { title: "Update plan", detail: "How fixes and new versions reach users after launch." },
    ],
    fromYou: ["Developer accounts with the app stores, in the business's name", "A handful of real users to try early versions", "Your logo and brand colours"],
  },
  {
    slug: "ai-automation",
    name: "AI-assisted automation",
    headline: "Language models for the dull work, with a person on every decision.",
    summary:
      "Careful use of language models for narrow jobs such as sorting incoming messages and drafting replies, with human review and a log of what was done.",
    intro:
      "A language model can sort an inbox, draft a reply for someone to approve, or pull the details out of a messy form. It can also be confidently wrong. So we use one only where a mistake is cheap and a person checks the result, and we say so in writing. Our own website check uses no language model at all: its findings come from fixed rules, because a score has to be repeatable.",
    addresses: ["conversion"],
    signs: [
      "Someone reads every incoming message just to decide who should handle it.",
      "The same five questions get the same five answers, typed fresh each time.",
      "Details arrive in free text and are retyped into a system by hand.",
    ],
    deliverables: [
      { title: "Suitability review", detail: "Which tasks are safe to hand to a model, which are not, and why." },
      { title: "The automation", detail: "Built so a person approves anything that reaches a customer or changes a record." },
      { title: "Activity log", detail: "What the model was given, what it produced and who approved it." },
      { title: "Off switch", detail: "A documented way to turn the automation off and fall back to the manual process." },
    ],
    fromYou: ["Examples of the messages or documents involved, with personal details removed", "A named person who reviews the output", "Your rules on what may never be automated"],
  },
  {
    slug: "integrations-api",
    name: "Integrations and APIs",
    headline: "Make the systems you already pay for talk to each other.",
    summary:
      "Connections between your website and the tools behind it, such as booking, payments, stock and accounts, so information moves without retyping.",
    intro:
      "Each tool in a small business holds a piece of the truth: the booking system knows the diary, the till knows the stock, the accounts package knows who has paid. An integration moves the right piece to the right place at the right moment. We check what each system can send and receive, build the link, and make sure a failure is noticed by a person and not discovered by a customer.",
    addresses: ["availability", "conversion"],
    signs: [
      "A website enquiry is copied by hand into another system.",
      "Two tools disagree about the same customer.",
      "An export and import routine eats part of someone's week.",
      "A link between two systems broke once and nobody knew for days.",
    ],
    deliverables: [
      { title: "Integration map", detail: "Which system owns which information, and what each can send or receive." },
      { title: "The connection", detail: "Built on each product's official interface wherever one exists." },
      { title: "Failure handling", detail: "Retries for passing faults, and an alert to a person when something needs attention." },
      { title: "Documentation", detail: "What moves where, how often, and how to pause it." },
    ],
    fromYou: ["Administrator access to the systems involved", "The plan or edition you hold for each, since access often depends on it", "A test account where the product offers one"],
  },
];

export function findService(slug: string | undefined): Service | undefined {
  return services.find((s) => s.slug === slug);
}
