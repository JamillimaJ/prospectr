/*
 * Registry of the site's generic pages. The catch-all route (routes/[...path].tsx)
 * renders any path listed here through components/ContentPage.tsx.
 *
 * Add a page by appending one entry. That alone gives it:
 *   - a page at `path`, with breadcrumbs, shared header and footer;
 *   - a footer link, and a header menu entry when `header` is set (content/nav.ts);
 *   - a search entry (content/search-index.ts);
 *   - a sitemap.xml entry, but only when `state` is "live" (content/sitemap.ts).
 *
 * `state` is the honesty switch:
 *   live     the content is complete and true today. Indexable.
 *   planned  the page describes something a later product module will provide.
 *   empty    the page is a collection or record with nothing in it yet.
 * Planned and empty pages say so in a "Current state" note, are `noindex`, and
 * stay out of the sitemap, exactly as the draft legal pages do. Nothing on them
 * is invented: no clients, numbers, people, dates or prices. CONTENT_TODO.md
 * lists what the business must supply to move each one to "live".
 */

import { categories } from "./audit";
import { principles, processSteps } from "./process";
import { pricingNotes } from "./pricing";

export type PageState = "live" | "planned" | "empty";
export type MenuId = "tools" | "company" | "resources";
export type FooterColumnId = "tools" | "company" | "resources";

export type Section =
  | { kind: "prose"; heading?: string; paragraphs: readonly string[] }
  | { kind: "list"; heading: string; lead?: string; items: readonly string[]; style?: "ticks" | "numbered" }
  | { kind: "cards"; heading: string; lead?: string; items: readonly { title: string; body: string; href?: string }[] }
  | { kind: "steps"; heading: string; lead?: string; items: readonly { title: string; body: string }[] }
  | { kind: "links"; heading: string; lead?: string; items: readonly { href: string; label: string; note?: string }[] }
  /** The grouped questions from content/faq.ts. */
  | { kind: "faq" }
  /** The terms from content/glossary.ts. */
  | { kind: "glossary" }
  /** The enquiry form, sent with source "page" and this page's path. */
  | { kind: "form"; heading: string; lead?: string; idPrefix: string; submitLabel?: string; notesLabel?: string; notesHint?: string }
  /** Cards for a collection in content/collections.ts, or `emptyText` when it has no entries. */
  | { kind: "collection"; collection: "posts" | "caseStudies" | "careerRoles"; heading: string; emptyText: string };

export interface SitePage {
  /** Absolute path, no trailing slash. */
  path: string;
  /** Short label for menus, breadcrumbs and search. */
  navLabel: string;
  /** Page title without the brand suffix. */
  title: string;
  /** Meta description and search summary. */
  description: string;
  eyebrow: string;
  headline: string;
  lead: string;
  state: PageState;
  /** Shown in the "Current state" note. Required unless the page is live. */
  status?: { title: string; body: string };
  /** Parent page for the breadcrumb trail. */
  parent?: { label: string; href: string };
  sections: readonly Section[];
  /** Header menu this page is listed in. Leave out to keep it to the footer. */
  header?: MenuId;
  /** Footer column. */
  footer: FooterColumnId;
  /** Closing call-to-action band. False hides it (pages that end on a form). */
  cta?: { title: string; body: string } | false;
}

const freeCheckLink = { href: "/free-audit", label: "Run the free website check", note: "A score, your two most severe findings and screenshots. Live today." };
const contactLink = { href: "/contact", label: "Contact us", note: "The enquiry form reaches a person." };
const faqLink = { href: "/faq", label: "Read the questions and answers", note: "How the check, pricing and opt-out work." };

export const pages: readonly SitePage[] = [
  /* ---- Core ---- */
  {
    path: "/get-quote",
    navLabel: "Get a quote",
    title: "Get a quote",
    description: "Ask for a fixed, written quote for an audit, repairs, a rebuild or connected systems. Tell us about the site and what it should do.",
    eyebrow: "Get a quote",
    headline: "A fixed price, in writing, before anything starts.",
    lead: "Tell us about the website and what you want from it. We audit it, talk the findings through with you, and send a quote that lists exactly what will change.",
    state: "live",
    header: "tools",
    footer: "tools",
    cta: false,
    sections: [
      {
        kind: "form",
        heading: "Request a quote",
        lead: "A few lines is enough to start. We reply by email.",
        idPrefix: "quote",
        submitLabel: "Request my quote",
        notesLabel: "What should the website do for the business?",
        notesHint: "For example: take bookings, show stock, bring in quote requests. Mention any systems it needs to connect to.",
      },
      {
        kind: "steps",
        heading: "What happens after you send it",
        items: processSteps.slice(1, 3).map((s) => ({ title: s.title, body: `${s.summary} You get: ${s.deliverable.charAt(0).toLowerCase()}${s.deliverable.slice(1)}` })),
      },
      { kind: "list", heading: "How quoting works", items: pricingNotes, style: "ticks" },
      {
        kind: "links",
        heading: "Not ready for a quote?",
        items: [freeCheckLink, { href: "/pricing", label: "See the three packages", note: "What each one includes." }],
      },
    ],
  },
  {
    path: "/book",
    navLabel: "Book a call",
    title: "Book a call",
    description: "Online booking for a call with Prospectr is not available yet. Ask for a call through the form and we will arrange a time by email.",
    eyebrow: "Book a call",
    headline: "Ask for a call and we will find a time.",
    lead: "There is no live calendar on this page yet. Leave your details and a couple of times that suit you, and we will confirm one by email.",
    state: "planned",
    status: {
      title: "The online scheduler is not built yet.",
      body: "A booking calendar with live availability is planned. Until it exists, this form does the same job by hand: a person reads it and replies.",
    },
    footer: "tools",
    cta: false,
    sections: [
      {
        kind: "form",
        heading: "Request a call",
        idPrefix: "book",
        submitLabel: "Request a call",
        notesLabel: "When suits you, and what should we cover?",
        notesHint: "Give two or three times and your time zone.",
      },
      { kind: "links", heading: "Before we talk", lead: "A check result gives the call something concrete to discuss.", items: [freeCheckLink] },
    ],
  },

  /* ---- Tools ---- */
  {
    path: "/tools/website-grader",
    navLabel: "Website grader",
    title: "Website grader",
    description: "A page-by-page website grader is planned. Today the free website check scores your home page out of 100 against fixed rules.",
    eyebrow: "Tool / Website grader",
    headline: "A grade for every page, not only the first.",
    lead: "The grader will run the same fixed rules as the free check across a whole site and report page by page.",
    state: "planned",
    status: {
      title: "Not built yet.",
      body: "The free website check is live and scores the home page. Grading every page of a site in one run is planned and has no release date.",
    },
    footer: "tools",
    sections: [
      {
        kind: "list",
        heading: "What it is meant to do",
        items: ["Follow the links from your home page and test each page it finds", "Score every page with the same rules and weights as the free check", "Show which pages drag the site down, worst first"],
        style: "ticks",
      },
      { kind: "links", heading: "What you can use today", items: [freeCheckLink, { href: "/services/website-audit", label: "Ask for a full audit", note: "We run the multi-page audit for you." }] },
    ],
  },
  {
    path: "/tools/speed-test",
    navLabel: "Speed test",
    title: "Speed test",
    description: "A standalone website speed test is planned. Today the free website check reports loading and layout-shift readings for your home page.",
    eyebrow: "Tool / Speed test",
    headline: "How long your page keeps a visitor waiting.",
    lead: "A speed test on its own, with repeated runs, so one slow moment does not decide the reading.",
    state: "planned",
    status: {
      title: "Not built yet.",
      body: "The free website check already measures how quickly your home page shows its main content and how much the layout shifts. A dedicated speed tool with repeated runs is planned.",
    },
    footer: "tools",
    sections: [
      {
        kind: "list",
        heading: "What it is meant to do",
        items: ["Load the page several times on a phone-sized screen and report the spread", "Name what is slowest to arrive", "Explain each reading in plain words"],
        style: "ticks",
      },
      { kind: "links", heading: "What you can use today", items: [freeCheckLink, { href: "/glossary", label: "Look up LCP, CLS and INP", note: "The speed terms, explained." }] },
    ],
  },
  {
    path: "/tools/competitor-compare",
    navLabel: "Competitor comparison",
    title: "Competitor comparison",
    description: "A side-by-side website comparison tool is planned. Today you can run the free website check on any public site, one at a time.",
    eyebrow: "Tool / Competitor comparison",
    headline: "Your site beside theirs, under the same rules.",
    lead: "Two addresses in, one table out: the same checks applied to both, so the differences are facts and not impressions.",
    state: "planned",
    status: {
      title: "Not built yet.",
      body: "The comparison view is planned. The free website check accepts any public address, so you can already check two sites separately and compare the results yourself.",
    },
    footer: "tools",
    sections: [
      {
        kind: "list",
        heading: "What it is meant to do",
        items: ["Run the same rule set against two public websites", "Line the findings up category by category", "Show only what the pages publicly serve, the same as any visitor sees"],
        style: "ticks",
      },
      { kind: "links", heading: "What you can use today", items: [freeCheckLink] },
    ],
  },
  {
    path: "/tools/downtime-checker",
    navLabel: "Downtime checker",
    title: "Downtime checker",
    description: "A free downtime checker is planned. Today the free website check tells you whether your site answers and how quickly, at the moment you run it.",
    eyebrow: "Tool / Downtime checker",
    headline: "Know your site is down before a customer tells you.",
    lead: "A watch on your address that notices when the site stops answering.",
    state: "planned",
    status: {
      title: "Not built yet.",
      body: "Continuous monitoring as a free tool is planned. The free website check tests reachability once, when you press the button. Scheduled re-audits are part of the care plan.",
    },
    footer: "tools",
    sections: [
      {
        kind: "list",
        heading: "What it is meant to do",
        items: ["Request your site on a schedule", "Record when it fails to answer or answers slowly", "Warn you when the TLS certificate is close to expiring"],
        style: "ticks",
      },
      { kind: "links", heading: "What you can use today", items: [freeCheckLink, { href: "/services/managed-care", label: "Read about the care plan", note: "Scheduled re-audits with a person on every new critical finding." }] },
    ],
  },

  /* ---- Proof ---- */
  {
    path: "/work",
    navLabel: "Our work",
    title: "Our work",
    description: "Prospectr has published no case studies yet. This page explains why, and what a case study here will have to contain.",
    eyebrow: "Work",
    headline: "No case studies yet. Here is why.",
    lead: "We publish client work only with the client's written permission and with numbers we can source. We have neither to show you today, so this page is empty.",
    state: "empty",
    status: {
      title: "Nothing is published.",
      body: "No client has been asked for, or given, permission to appear here. We would rather show an empty page than an invented one.",
    },
    footer: "company",
    sections: [
      { kind: "collection", collection: "caseStudies", heading: "Case studies", emptyText: "No case studies have been published." },
      {
        kind: "list",
        heading: "What a case study here will contain",
        items: [
          "The client's name, used with written permission",
          "The audit findings before the work, with the rule version they were run against",
          "What was changed",
          "The same audit after the work",
          "Any business figure only with its source and the period it covers",
        ],
        style: "ticks",
      },
      { kind: "links", heading: "Evidence you can gather yourself", lead: "The check is the part of our work anyone can inspect.", items: [freeCheckLink, { href: "/about", label: "How we work", note: "The method and the commitments behind it." }] },
    ],
  },
  {
    path: "/testimonials",
    navLabel: "Testimonials",
    title: "Testimonials",
    description: "Prospectr shows no testimonials yet. When it does, each one will name its author and be published with their permission.",
    eyebrow: "Testimonials",
    headline: "We have no testimonials to show you.",
    lead: "A quote with no name behind it proves nothing, and we will not write our own. When clients agree to be quoted, their words go here.",
    state: "empty",
    status: { title: "Nothing is published.", body: "No testimonials have been collected. This page stays empty until real ones exist." },
    footer: "company",
    sections: [
      {
        kind: "list",
        heading: "The rules a testimonial here must meet",
        items: ["A real client, named, who agreed in writing to be quoted", "Their own words, not ours", "The date and the work it refers to"],
        style: "ticks",
      },
      { kind: "cards", heading: "What we commit to instead", items: principles },
      { kind: "links", heading: "Judge the work directly", items: [freeCheckLink] },
    ],
  },
  {
    path: "/results",
    navLabel: "Results",
    title: "Results",
    description: "Prospectr publishes no result figures yet. Every number that appears here will link to how it was measured.",
    eyebrow: "Results",
    headline: "No numbers until we can show where they come from.",
    lead: "Agencies like a big percentage. We will publish a figure only when it links to its method, its source and the period it covers. None qualifies yet.",
    state: "empty",
    status: { title: "Nothing is published.", body: "There are no measured client results to report. This page will stay empty of figures until there are." },
    footer: "company",
    sections: [
      {
        kind: "list",
        heading: "What every figure here will carry",
        items: ["What was measured, and with which tool", "The before and after dates", "Whose data it is, and their permission to share it", "Anything else that changed in the same period"],
        style: "ticks",
      },
      {
        kind: "prose",
        heading: "What can be checked today",
        paragraphs: [
          "The audit itself is open to inspection. Its score is arithmetic over findings, each finding names its rule, and the same page produces the same result every time.",
        ],
      },
      { kind: "links", heading: "See it on your own site", items: [freeCheckLink, { href: "/tools/roi-calculator", label: "Estimate with your own numbers", note: "A calculator that shows its assumptions." }] },
    ],
  },

  /* ---- Company ---- */
  {
    path: "/about",
    navLabel: "About",
    title: "About Prospectr",
    description: "Prospectr audits small business websites against fixed rules, keeps the evidence for every finding, and fixes or rebuilds what costs enquiries.",
    eyebrow: "About",
    headline: "We test websites the way a customer meets them.",
    lead: "On a phone, in a hurry, with somewhere else to go. Prospectr finds what gets in that customer's way, shows you the proof, and repairs it if you ask.",
    state: "live",
    header: "company",
    footer: "company",
    sections: [
      {
        kind: "prose",
        heading: "What we do",
        paragraphs: [
          "Prospectr is a web agency built around an audit engine. The engine loads a website on a phone-sized screen and a desktop one, applies a fixed set of rules, and records what it finds with evidence. People then decide what is worth fixing and do the work.",
          "The order matters. Most agencies begin with what they would like to sell. We begin with what the audit found, which means some conversations end with three small repairs and no rebuild.",
        ],
      },
      { kind: "cards", heading: "What the audit looks at", lead: "Six categories, the same for every site.", items: categories.map((c) => ({ title: c.label, body: `${c.checks}.` })) },
      { kind: "cards", heading: "How we behave", lead: "Four commitments. The product enforces each one.", items: principles },
      { kind: "steps", heading: "How an engagement runs", lead: "Five steps, and you can stop after any of them.", items: processSteps.map((s) => ({ title: s.title, body: s.summary })) },
      {
        kind: "prose",
        heading: "What we cannot show you yet",
        paragraphs: [
          "We have no testimonials, client logos, case-study figures or awards on this site, because none have been supplied with a source and permission. Those pages exist and say so plainly.",
          "If we wrote to you first, the page called How we found you explains where your details came from and how to stop further contact.",
        ],
      },
      {
        kind: "links",
        heading: "Go deeper",
        items: [
          { href: "/solutions", label: "How the systems fit together", note: "Diagrams of the four kinds of work." },
          { href: "/how-we-found-you", label: "How we found you", note: "Our outreach, explained." },
          { href: "/faq", label: "Questions and answers" },
        ],
      },
    ],
  },
  {
    path: "/team",
    navLabel: "Team",
    title: "Team",
    description: "Prospectr has not published team profiles yet. This page will name the people who do the work once they have agreed to appear.",
    eyebrow: "Team",
    headline: "The people behind the audits.",
    lead: "You should know who you are dealing with. Profiles will appear here when the people concerned have supplied them.",
    state: "empty",
    status: { title: "No profiles are published.", body: "Names, roles and photographs have not been supplied yet, and we do not use stock faces or invented biographies." },
    header: "company",
    footer: "company",
    sections: [
      { kind: "prose", heading: "Until then", paragraphs: ["Every enquiry is read and answered by a person. The About page describes how we work."] },
      { kind: "links", heading: "Reach a person", items: [contactLink, { href: "/about", label: "About Prospectr" }] },
    ],
  },
  {
    path: "/careers",
    navLabel: "Careers",
    title: "Careers",
    description: "Prospectr lists no open roles at the moment. Vacancies will be posted on this page when there are any.",
    eyebrow: "Careers",
    headline: "No open roles right now.",
    lead: "When we hire, the role is posted here first, with what the job involves and how to apply.",
    state: "empty",
    status: { title: "No vacancies are listed.", body: "There are no open roles. This page is updated when that changes." },
    header: "company",
    footer: "company",
    sections: [
      { kind: "collection", collection: "careerRoles", heading: "Open roles", emptyText: "There are no open roles." },
      { kind: "links", heading: "Something else?", items: [contactLink] },
    ],
  },
  {
    path: "/press",
    navLabel: "Press",
    title: "Press",
    description: "Prospectr has no press releases, coverage or media kit to publish yet. Journalists can reach us through the contact form.",
    eyebrow: "Press",
    headline: "Nothing to announce yet.",
    lead: "No releases, no coverage to link to, no media kit. Writing about small business websites and want to talk? Ask us.",
    state: "empty",
    status: { title: "No press material is published.", body: "There are no press releases or brand assets for download yet." },
    header: "company",
    footer: "company",
    sections: [
      {
        kind: "prose",
        heading: "What we can talk about",
        paragraphs: ["How the audit works and what its rules look for. The method is described on this site and anyone can run the check on a public address."],
      },
      { kind: "links", heading: "Get in touch", items: [contactLink, { href: "/about", label: "About Prospectr" }] },
    ],
  },
  {
    path: "/partners",
    navLabel: "Partners",
    title: "Partners",
    description: "A Prospectr partner programme is planned and not open yet. Agencies and consultants who want to work together can register interest.",
    eyebrow: "Partners",
    headline: "Working with other agencies and consultants.",
    lead: "Some firms know a client's business and need someone to handle the website. A partner programme for that is planned.",
    state: "planned",
    status: {
      title: "The programme is not open.",
      body: "There is no partner portal, no application process and no published terms yet. Nothing on this page is an offer.",
    },
    header: "company",
    footer: "company",
    sections: [
      {
        kind: "cards",
        heading: "The two forms it is expected to take",
        items: [
          { title: "White label", body: "You keep the client relationship. We do the audit and the build under your name.", href: "/partners/white-label" },
          { title: "Referral", body: "You introduce a business that needs help and we take it from there.", href: "/affiliates" },
        ],
      },
      { kind: "links", heading: "Interested?", lead: "Tell us what you do and we will be in touch when there is something concrete.", items: [contactLink] },
    ],
  },
  {
    path: "/partners/white-label",
    navLabel: "White label",
    title: "White-label audits and builds",
    description: "White-label website audits and builds from Prospectr are planned and not yet available. Agencies can register interest through the contact form.",
    eyebrow: "Partners / White label",
    headline: "Our audit and build, under your name.",
    lead: "For agencies that want to offer website audits and repairs without building the tooling. Planned, not yet open.",
    state: "planned",
    status: { title: "Not available yet.", body: "White-label reports, partner pricing and the partner portal do not exist yet. Terms will be published here before the programme opens." },
    parent: { label: "Partners", href: "/partners" },
    footer: "company",
    sections: [
      {
        kind: "list",
        heading: "What is intended",
        items: ["Audit reports carrying your brand", "Repairs and rebuilds delivered for your clients", "You own the client relationship throughout"],
        style: "ticks",
      },
      { kind: "links", heading: "Register interest", items: [contactLink, { href: "/partners", label: "Back to partners" }] },
    ],
  },
  {
    path: "/affiliates",
    navLabel: "Affiliates",
    title: "Affiliate and referral programme",
    description: "A Prospectr referral programme is planned. There are no referral links, commissions or statements yet.",
    eyebrow: "Affiliates",
    headline: "Refer a business that needs its website fixed.",
    lead: "A referral programme with tracked links and clear statements is planned. It is not running, and no commission terms exist.",
    state: "planned",
    status: { title: "Not running yet.", body: "There are no referral links, no commission rates and no payouts today. Terms will be published here before anyone is asked to refer." },
    parent: { label: "Partners", href: "/partners" },
    footer: "company",
    sections: [
      {
        kind: "list",
        heading: "What is intended",
        items: ["A personal referral link for each partner", "A record of which introductions became work", "Statements that show how each payment was worked out"],
        style: "ticks",
      },
      { kind: "links", heading: "Want to hear when it opens?", items: [contactLink] },
    ],
  },

  /* ---- Resources ---- */
  {
    path: "/blog",
    navLabel: "Blog",
    title: "Blog",
    description: "The Prospectr blog has no articles yet. When they are published they will appear on this page.",
    eyebrow: "Blog",
    headline: "No articles are published yet.",
    lead: "We will write here about what the audit finds on small business websites and how to fix it. Nothing has been published so far.",
    state: "empty",
    status: { title: "The blog is empty.", body: "No articles have been written. We do not fill the page with placeholder posts." },
    header: "resources",
    footer: "resources",
    sections: [
      { kind: "collection", collection: "posts", heading: "Articles", emptyText: "No articles have been published." },
      { kind: "links", heading: "Reading that exists today", items: [{ href: "/glossary", label: "Glossary", note: "The terms in a check result, explained." }, faqLink] },
    ],
  },
  {
    path: "/guides",
    navLabel: "Guides",
    title: "Guides",
    description: "Prospectr has published no guides yet. Step-by-step guides to fixing common website defects are planned.",
    eyebrow: "Guides",
    headline: "No guides are published yet.",
    lead: "Longer, practical pieces are planned: how to fix the defects the check finds most often, written for owners and not for developers.",
    state: "empty",
    status: { title: "Nothing to download or read here yet.", body: "No guides have been written." },
    header: "resources",
    footer: "resources",
    sections: [{ kind: "links", heading: "Useful now", items: [{ href: "/glossary", label: "Glossary" }, faqLink, freeCheckLink] }],
  },
  {
    path: "/webinars",
    navLabel: "Webinars",
    title: "Webinars",
    description: "Prospectr has no webinars scheduled and no recordings to watch.",
    eyebrow: "Webinars",
    headline: "No webinars are scheduled.",
    lead: "There are no upcoming sessions and no recordings. If that changes, dates and sign-up will be posted here.",
    state: "empty",
    status: { title: "Nothing scheduled, nothing recorded.", body: "No webinars have been held or planned." },
    footer: "resources",
    sections: [{ kind: "links", heading: "Prefer a conversation?", items: [contactLink, freeCheckLink] }],
  },
  {
    path: "/glossary",
    navLabel: "Glossary",
    title: "Website audit glossary",
    description: "Plain definitions of the terms in a website check result: LCP, CLS, INP, TLS certificate, viewport, tap target, severity, score and more.",
    eyebrow: "Glossary",
    headline: "The words in your result, in plain English.",
    lead: "A check result uses a few terms of art. Each one is defined here in a sentence or two.",
    state: "live",
    header: "resources",
    footer: "resources",
    sections: [{ kind: "glossary" }],
  },
  {
    path: "/faq",
    navLabel: "FAQ",
    title: "Questions and answers",
    description: "Answers about the free website check, how the score is worked out, pricing and quotes, working with Prospectr, and stopping emails from us.",
    eyebrow: "FAQ",
    headline: "Questions people ask us.",
    lead: "Short answers. Where one depends on your site, we say so.",
    state: "live",
    header: "resources",
    footer: "resources",
    sections: [{ kind: "faq" }, { kind: "links", heading: "Still not answered?", items: [contactLink] }],
  },
  {
    path: "/changelog",
    navLabel: "Changelog",
    title: "Changelog",
    description: "A public changelog for Prospectr's audit rules is planned. No entries have been published yet.",
    eyebrow: "Changelog",
    headline: "What changed in the rules, and when.",
    lead: "The score depends on the rule set, so changes to it should be public. A dated list of rule changes will live here.",
    state: "empty",
    status: {
      title: "No entries are published.",
      body: "The changelog has not been started. Each check result already shows the rule version it ran against, so two results can be compared.",
    },
    header: "resources",
    footer: "resources",
    sections: [
      { kind: "links", heading: "Related", items: [{ href: "/glossary#rule-version", label: "What a rule version is" }, freeCheckLink] },
    ],
  },
  {
    path: "/roadmap",
    navLabel: "Roadmap",
    title: "Roadmap",
    description: "Prospectr has not published a product roadmap. Pages on this site that describe planned features say so individually.",
    eyebrow: "Roadmap",
    headline: "What is planned, without dates we cannot keep.",
    lead: "We have not published a roadmap. Promising dates is easy and keeping them is not, so until we can commit, this page stays short.",
    state: "planned",
    status: { title: "No roadmap is published.", body: "There is no public list of dated commitments. Each planned page on this site states its own current state." },
    footer: "resources",
    sections: [
      {
        kind: "links",
        heading: "Pages that describe planned features",
        items: [
          { href: "/tools/website-grader", label: "Website grader" },
          { href: "/tools/speed-test", label: "Speed test" },
          { href: "/tools/competitor-compare", label: "Competitor comparison" },
          { href: "/tools/downtime-checker", label: "Downtime checker" },
          { href: "/book", label: "Online booking" },
          { href: "/portal", label: "Client portal" },
          { href: "/developers", label: "Public API" },
          { href: "/partners", label: "Partner programme" },
        ],
      },
    ],
  },

  /* ---- Support ---- */
  {
    path: "/help",
    navLabel: "Help centre",
    title: "Help centre",
    description: "A searchable Prospectr help centre is planned. Today the FAQ, the glossary and the contact form cover the same ground.",
    eyebrow: "Help",
    headline: "Where to find an answer.",
    lead: "A full help centre with searchable articles is planned. For now, three pages do the work.",
    state: "planned",
    status: { title: "The knowledge base is not built yet.", body: "There are no help articles. The pages below hold everything we have written down so far." },
    header: "resources",
    footer: "resources",
    sections: [
      {
        kind: "links",
        heading: "Start here",
        items: [
          faqLink,
          { href: "/glossary", label: "Glossary", note: "What the terms in a result mean." },
          { href: "/support", label: "Ask for support", note: "A form that reaches a person." },
          { href: "/unsubscribe", label: "Unsubscribe", note: "Stop emails from us, permanently." },
        ],
      },
    ],
  },
  {
    path: "/support",
    navLabel: "Support",
    title: "Support",
    description: "Ask Prospectr for help with a check result, an enquiry or work in progress. Ticket tracking is planned; today the form reaches a person by email.",
    eyebrow: "Support",
    headline: "Tell us what is wrong.",
    lead: "Stuck on a check result, or waiting on something from us? Describe it and a person will reply by email.",
    state: "planned",
    status: {
      title: "There is no ticket system yet.",
      body: "Tracked tickets with response-time targets are planned. We have not published a response time, so we will not quote one here. The form below works today.",
    },
    footer: "resources",
    cta: false,
    sections: [
      {
        kind: "form",
        heading: "Support request",
        idPrefix: "support",
        submitLabel: "Send request",
        notesLabel: "What happened, and what did you expect?",
        notesHint: "If it concerns a check, include the web address you tested.",
      },
      { kind: "links", heading: "Quick answers", items: [faqLink, { href: "/unsubscribe", label: "Unsubscribe" }] },
    ],
  },
  {
    path: "/status",
    navLabel: "Status",
    title: "Service status",
    description: "Prospectr does not run a public status page yet. If the free website check is failing, tell us through the contact form.",
    eyebrow: "Status",
    headline: "Is the service up?",
    lead: "A live status page with uptime history is planned. This page cannot tell you the current state of the service, and it will not pretend to.",
    state: "planned",
    status: { title: "No live status is shown.", body: "There is no monitoring feed behind this page yet, so it displays no green ticks." },
    footer: "resources",
    sections: [
      {
        kind: "prose",
        heading: "If something is not working",
        paragraphs: ["Try the free check once more after a minute. If it still fails, tell us what you entered and what you saw."],
      },
      { kind: "links", heading: "Report a problem", items: [{ href: "/support", label: "Ask for support" }, freeCheckLink] },
    ],
  },

  /* ---- Developers ---- */
  {
    path: "/developers",
    navLabel: "Developers",
    title: "Developers",
    description: "Prospectr does not offer a public API yet. A versioned API for running audits and reading results is planned.",
    eyebrow: "Developers",
    headline: "An API for the audit engine.",
    lead: "Running audits from your own code, and reading the findings as data, is planned. There is nothing to sign up for today.",
    state: "planned",
    status: { title: "There is no public API.", body: "No keys, no sandbox, no SDKs. This page will carry quickstarts when a public API exists." },
    footer: "resources",
    sections: [
      {
        kind: "list",
        heading: "What is intended",
        items: ["Start an audit for a public address", "Read findings with their rule identifiers and severities", "Versioned endpoints, so an integration does not break when rules change"],
        style: "ticks",
      },
      { kind: "links", heading: "In the meantime", items: [{ href: "/developers/api-reference", label: "API reference", note: "Empty until the API exists." }, contactLink] },
    ],
  },
  {
    path: "/developers/api-reference",
    navLabel: "API reference",
    title: "API reference",
    description: "The Prospectr public API reference is not published, because there is no public API yet.",
    eyebrow: "Developers / API reference",
    headline: "No reference to publish yet.",
    lead: "An API reference documents an API. Ours is not public, so there are no endpoints listed here.",
    state: "planned",
    status: { title: "Not published.", body: "The reference will appear on this page, versioned, when the public API is released." },
    parent: { label: "Developers", href: "/developers" },
    footer: "resources",
    sections: [{ kind: "links", heading: "Related", items: [{ href: "/developers", label: "Developers overview" }, contactLink] }],
  },

  /* ---- Client ---- */
  {
    path: "/login",
    navLabel: "Client login",
    title: "Client login",
    description: "Prospectr's client login is not available yet. Clients are reached by email until the client portal opens.",
    eyebrow: "Client login",
    headline: "There is nothing to sign in to yet.",
    lead: "A client portal is planned. Until it opens, there are no client accounts, and this page will never ask you for a password.",
    state: "planned",
    status: {
      title: "Sign-in is not available.",
      body: "No client accounts exist. If a page that looks like this one asks for your password, it is not ours.",
    },
    footer: "resources",
    sections: [{ kind: "links", heading: "Looking for something?", items: [{ href: "/portal", label: "About the client portal" }, contactLink] }],
  },
  {
    path: "/portal",
    navLabel: "Client portal",
    title: "Client portal",
    description: "A Prospectr client portal for proposals, reports and invoices is planned. It is not open yet.",
    eyebrow: "Client portal",
    headline: "One place for your reports, proposals and invoices.",
    lead: "The portal will give each client a private workspace. It has not been built, so today everything reaches you by email.",
    state: "planned",
    status: { title: "The portal is not open.", body: "There is no workspace to sign in to yet. Reports and quotes are sent by email." },
    footer: "resources",
    sections: [
      {
        kind: "list",
        heading: "What it is meant to hold",
        items: ["Your audit reports, with the before and after", "Proposals awaiting your decision", "Invoices and their status"],
        style: "ticks",
      },
      { kind: "links", heading: "Need something now?", items: [contactLink, { href: "/support", label: "Ask for support" }] },
    ],
  },
];

export function findPage(path: string): SitePage | undefined {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return pages.find((p) => p.path === clean);
}

/*
 * Pages that have their own route file, so the registry above does not render
 * them. Listed here so navigation, sitemap.xml and search still come from one
 * place. A new hand-built route needs one line in this list.
 */
export interface StaticRoute {
  path: string;
  label: string;
  summary: string;
  /** Section headings, for search. */
  headings: readonly string[];
  group: string;
}

export const staticRoutes: readonly StaticRoute[] = [
  {
    path: "/",
    label: "Home",
    summary: "Check your website free in seconds. Audits, fixes and rebuilds for small businesses.",
    headings: ["Services", "How it works", "How we work", "Industries"],
    group: "Pages",
  },
  {
    path: "/free-audit",
    label: "Free website check",
    summary: "Enter your website address and get a score out of 100, your most severe findings and screenshots.",
    headings: ["How the score is worked out", "What is checked", "Questions"],
    group: "Tools",
  },
  {
    path: "/tools/roi-calculator",
    label: "ROI calculator",
    summary: "Estimate what missed calls and enquiries cost each month, as a range, with assumptions you can change.",
    headings: ["Your numbers", "Assumptions", "Estimated revenue you are missing"],
    group: "Tools",
  },
  {
    path: "/services",
    label: "Services",
    summary: "Audits and fixes, rebuilds, booking and enquiry systems, stock links, automation and ongoing care.",
    headings: [],
    group: "Services",
  },
  {
    path: "/solutions",
    label: "Solutions",
    summary: "Diagrams of how booking and CRM, POS and inventory, website rebuilds and workflow automation fit together.",
    headings: ["Booking and CRM", "POS and inventory", "Website rebuild", "Workflow automation"],
    group: "Services",
  },
  {
    path: "/industries",
    label: "Industries",
    summary: "How we approach websites for dental clinics, trades, gyms, shops, restaurants and other local businesses.",
    headings: [],
    group: "Industries",
  },
  {
    path: "/pricing",
    label: "Pricing",
    summary: "Three packages: audit and fix, rebuild, and a monthly care plan. Every quote is fixed in writing.",
    headings: ["Audit and fix", "Rebuild", "Care plan", "How pricing works"],
    group: "Pages",
  },
  {
    path: "/contact",
    label: "Contact",
    summary: "Ask about an audit, a fix or a rebuild. Tell us about your website and we reply by email.",
    headings: ["Enquiry form"],
    group: "Pages",
  },
];

/** Legal and trust pages. `draft` ones are noindex and out of the sitemap while company.legalDraft is true. */
export const legalRoutes: readonly (StaticRoute & { draft: boolean })[] = [
  { path: "/privacy", label: "Privacy policy", summary: "What personal data we collect, why, how long it is kept, and how to have it removed.", headings: ["What we collect", "Your choices"], group: "Legal and trust", draft: true },
  { path: "/terms", label: "Terms", summary: "The terms that apply to using this website and its free tools.", headings: [], group: "Legal and trust", draft: true },
  { path: "/cookies", label: "Cookie policy", summary: "What this site stores in your browser, why, and how to change your choices.", headings: ["What is stored", "Global Privacy Control"], group: "Legal and trust", draft: true },
  { path: "/security", label: "Security", summary: "How the site and the audit engine are protected, and how to report a vulnerability.", headings: ["Reporting a vulnerability"], group: "Legal and trust", draft: true },
  { path: "/dpa", label: "Data processing agreement", summary: "When a data processing agreement applies to work with us and how to request one.", headings: [], group: "Legal and trust", draft: true },
  { path: "/subprocessors", label: "Subprocessors", summary: "The third parties that process personal data on our behalf.", headings: [], group: "Legal and trust", draft: true },
  { path: "/accessibility", label: "Accessibility", summary: "The accessibility standard this site aims to meet, how it is tested and how to report a barrier.", headings: ["How we test", "Tell us about a barrier"], group: "Legal and trust", draft: true },
  { path: "/data-requests", label: "Data requests", summary: "How to ask for a copy of your data, a correction, deletion, or an end to contact.", headings: ["What you can ask for", "How to ask"], group: "Legal and trust", draft: true },
  { path: "/how-we-found-you", label: "How we found you", summary: "If we emailed your business: where your details came from, what we checked and how to stop contact.", headings: ["How to stop it"], group: "Legal and trust", draft: true },
  { path: "/unsubscribe", label: "Unsubscribe", summary: "Stop all email from us. The opt-out is permanent.", headings: [], group: "Legal and trust", draft: false },
];
