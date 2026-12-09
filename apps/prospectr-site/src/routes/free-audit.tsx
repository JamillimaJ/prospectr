import { For, type JSX } from "solid-js";
import { PageHeader } from "~/components/Blocks";
import { Teaser } from "~/components/Teaser";
import { Breadcrumbs, Seo } from "~/components/Seo";
import { categories, severityLabels, severityOrder, severityWeights } from "~/content/audit";

const faqs: { q: string; a: string }[] = [
  {
    q: "What exactly do you test?",
    a: "The public home page at the address you enter. We request it, follow redirects, inspect the TLS certificate, read the page for search and conversion basics, then load it in a real browser at phone and desktop widths and take a screenshot of each.",
  },
  {
    q: "Is any of this guesswork?",
    a: "No. Each finding comes from a fixed rule with an identifier you can see next to it. No language model writes or scores the result.",
  },
  {
    q: "Why do you ask for an email to see everything?",
    a: "The score, the two most severe findings and the screenshots are free with no email. The rest of the list is how we start a conversation with people who might want the problems fixed. You can unsubscribe with one click, permanently.",
  },
  {
    q: "Can I check a site that is not mine?",
    a: "The check only reads what any visitor's browser can see, so yes. Only public addresses are accepted; private and internal addresses are refused.",
  },
];

export default function FreeAudit(): JSX.Element {
  return (
    <>
      <Seo
        title="Free website check"
        description="Enter your website address and get a score out of 100, your most severe findings and screenshots, usually in 5 to 15 seconds. No email needed for the score."
        path="/free-audit"
      />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "Free website check" }]} currentPath="/free-audit" />
        <PageHeader
          eyebrow="Free website check"
          title="Score your website in seconds."
          lead="We load your home page on a phone and a desktop and test it against fixed rules. You see the score, the two most severe findings and the screenshots straight away."
        />
        <div class="mt-10 max-w-4xl">
          <Teaser />
        </div>
      </section>

      <section class="shell mt-20 grid gap-12 lg:grid-cols-2 lg:gap-16" aria-labelledby="method-title">
        <div>
          <h2 id="method-title" class="text-2xl font-semibold text-ink-950">
            How the score is worked out
          </h2>
          <p class="mt-3 text-ink-700">Every site starts at 100. Each finding takes points off according to its severity. The score cannot go below 0.</p>
          <table class="mt-5 w-full max-w-sm text-left text-[0.9375rem]">
            <caption class="sr-only">Points deducted per finding, by severity</caption>
            <thead>
              <tr class="border-b border-ink-300 font-mono text-xs uppercase tracking-wider text-ink-600">
                <th scope="col" class="py-2 font-medium">
                  Severity
                </th>
                <th scope="col" class="py-2 text-right font-medium">
                  Points per finding
                </th>
              </tr>
            </thead>
            <tbody>
              <For each={severityOrder}>
                {(sev) => (
                  <tr class="border-b border-ink-200">
                    <th scope="row" class="py-2.5 font-medium text-ink-950">
                      {severityLabels[sev]}
                    </th>
                    <td class="num py-2.5 text-right text-ink-950">{severityWeights[sev]}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <h3 class="mt-10 text-xl font-semibold text-ink-950">What is checked</h3>
          <dl class="mt-4 divide-y divide-ink-200 border-y border-ink-200">
            <For each={categories}>
              {(cat) => (
                <div class="grid gap-1 py-3 sm:grid-cols-[8rem_1fr] sm:gap-4">
                  <dt class="text-sm font-semibold text-ink-950">{cat.label}</dt>
                  <dd class="text-sm text-ink-700">{cat.checks}</dd>
                </div>
              )}
            </For>
          </dl>
        </div>

        <div>
          <h2 class="text-2xl font-semibold text-ink-950">Questions</h2>
          <dl class="mt-3 divide-y divide-ink-200">
            <For each={faqs}>
              {(item) => (
                <div class="py-5">
                  <dt class="font-semibold text-ink-950">{item.q}</dt>
                  <dd class="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-700">{item.a}</dd>
                </div>
              )}
            </For>
          </dl>
        </div>
      </section>
    </>
  );
}
