/*
 * Delivery process (FR-WEB-004): steps, deliverables and client responsibilities.
 *
 * `timeframe` is a PLACEHOLDER. Null renders as "Agreed in your quote" so the site
 * never promises a duration the business has not committed to. See CONTENT_TODO.md.
 */

export interface ProcessStep {
  title: string;
  summary: string;
  deliverable: string;
  yourPart: string;
  /** PLACEHOLDER. Visitor-facing duration such as "2 to 3 working days", or null. */
  timeframe: string | null;
}

export const processSteps: readonly ProcessStep[] = [
  {
    title: "Check",
    summary: "Run the free check yourself. It reads your home page and scores it against fixed rules.",
    deliverable: "A score, your two most severe findings and screenshots. The full list for an email address.",
    yourPart: "Type in your web address.",
    timeframe: "Usually 5 to 15 seconds",
  },
  {
    title: "Audit",
    summary: "We run the deep audit across your linked pages and go through the findings with you.",
    deliverable: "A ranked list of defects with evidence, and our view on fix or rebuild.",
    yourPart: "Tell us what the website is supposed to do for the business.",
    timeframe: null,
  },
  {
    title: "Quote",
    summary: "You get a fixed scope and a fixed price in writing. No work starts before you agree to both.",
    deliverable: "A written quote listing exactly what will change.",
    yourPart: "Read it, question it, approve it or walk away.",
    timeframe: null,
  },
  {
    title: "Build",
    summary: "We fix or rebuild, showing you the work at agreed review points rather than at the end.",
    deliverable: "A working preview at each review point.",
    yourPart: "Supply content and access, and give feedback at each review.",
    timeframe: null,
  },
  {
    title: "Verify",
    summary: "The same audit runs again on the finished site. You see the before and the after.",
    deliverable: "A final audit report and a handover walkthrough.",
    yourPart: "Sign off the launch.",
    timeframe: null,
  },
];

/** Plain commitments about how the business behaves. Each is enforced by the product itself. */
export const principles: readonly { title: string; body: string }[] = [
  {
    title: "Rules, not opinions",
    body: "The check applies fixed, published rules. No model guesses at your site, and each finding names the rule that produced it.",
  },
  {
    title: "Evidence with every finding",
    body: "We screenshot what we tested. If we say your page scrolls sideways on a phone, you can see it.",
  },
  {
    title: "No invented urgency",
    body: "No countdown timers, no limited slots, no pressure. The findings are either worth fixing or they are not.",
  },
  {
    title: "Opt-out is permanent",
    body: "If we emailed you and you would rather we had not, one click removes your address for good.",
  },
];
