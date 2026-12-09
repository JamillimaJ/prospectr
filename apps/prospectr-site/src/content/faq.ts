/*
 * Frequently asked questions (/faq), also emitted as FAQPage structured data.
 *
 * Every answer restates something the site or the product already commits to
 * elsewhere (the check method, the pricing notes, the process steps, the opt-out).
 * No answer contains a price, a duration the business has not agreed, or a result.
 * Append a question to a group and it appears on the page and in search.
 */

export interface FaqItem {
  q: string;
  a: string;
}

export interface FaqGroup {
  id: string;
  title: string;
  items: readonly FaqItem[];
}

export const faqGroups: readonly FaqGroup[] = [
  {
    id: "free-check",
    title: "The free website check",
    items: [
      {
        q: "What exactly does the free check test?",
        a: "The public home page at the address you enter. We request it, follow redirects, inspect the TLS certificate, read the page for search and conversion basics, then load it in a real browser at phone and desktop widths and take a screenshot of each.",
      },
      {
        q: "How is the score worked out?",
        a: "Every site starts at 100. Each finding takes points off by severity: 25 for critical, 15 for high, 8 for medium and 3 for low. The score cannot go below 0.",
      },
      {
        q: "Is any of it guesswork?",
        a: "No. Each finding comes from a fixed rule with an identifier you can see next to it. No language model writes or scores the result, so the same page gets the same findings every time.",
      },
      {
        q: "Why do you ask for an email address to see everything?",
        a: "The score, the two most severe findings and the screenshots are free with no email. The rest of the list is how we start a conversation with people who might want the problems fixed. You can unsubscribe with one click, permanently.",
      },
      {
        q: "Can I check a website that is not mine?",
        a: "Yes. The check only reads what any visitor's browser can see. Only public addresses are accepted; private and internal addresses are refused.",
      },
      {
        q: "How many checks can I run?",
        a: "Up to five an hour from one connection. The limit keeps the service available for everyone.",
      },
      {
        q: "My speed figures changed between two checks. Why?",
        a: "Speed is measured once per check, from our server. Networks and servers vary from one moment to the next, so treat the figures as a reading, not a verdict.",
      },
    ],
  },
  {
    id: "pricing",
    title: "Pricing and quotes",
    items: [
      {
        q: "How much does the work cost?",
        a: "It depends on what the audit finds, so we quote per project. Every quote is fixed in writing before work starts.",
      },
      {
        q: "Does the free check commit me to anything?",
        a: "No. It costs nothing and you can stop there.",
      },
      {
        q: "Will you tell me to rebuild a site that only needs repairs?",
        a: "No. The audit decides between fixing and rebuilding. If a handful of repairs will do, that is what we quote for.",
      },
    ],
  },
  {
    id: "working-together",
    title: "Working with us",
    items: [
      {
        q: "What happens after I get in touch?",
        a: "We run the deep audit across your linked pages and go through the findings with you. Then you receive a written quote with a fixed scope and a fixed price. Nothing starts until you agree to both.",
      },
      {
        q: "What do you need from me?",
        a: "It varies by service and each service page lists it. Usually: access to the website or its hosting, a person who can approve changes, and feedback at the agreed review points.",
      },
      {
        q: "How do I know the work fixed anything?",
        a: "The same audit runs again on the finished site, and you see the before and the after side by side.",
      },
      {
        q: "Can I stop part way?",
        a: "Yes. The process has five steps and each one ends with something you keep: a result, a ranked list, a written quote, a working preview, a final report.",
      },
    ],
  },
  {
    id: "outreach",
    title: "Emails from us and your data",
    items: [
      {
        q: "You emailed me. Where did you get my details?",
        a: "From public business information. The How we found you page explains the sources and what we looked at.",
      },
      {
        q: "How do I stop the emails?",
        a: "Enter your address on the unsubscribe page, or use the link in any email from us. The opt-out is permanent and covers every campaign.",
      },
      {
        q: "Do you track me on this site?",
        a: "Nothing optional runs unless your privacy choices allow it. If they do, we count page views and tool usage on our own server. No third-party trackers are loaded.",
      },
    ],
  },
];

export const allFaqItems: readonly FaqItem[] = faqGroups.flatMap((g) => g.items);
