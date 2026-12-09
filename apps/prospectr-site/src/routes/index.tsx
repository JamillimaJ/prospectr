import { For, Show, type JSX } from "solid-js";
import { MethodPanel } from "~/components/Audit";
import { CtaBand, SectionHeading, Tick, UrlCheckForm } from "~/components/Blocks";
import { SolutionShowcase } from "~/components/Diagrams";
import { absoluteUrl, JsonLd, Seo } from "~/components/Seo";
import { company, isPlaceholder } from "~/content/company";
import { industries } from "~/content/industries";
import { locale } from "~/content/pricing";
import { principles, processSteps } from "~/content/process";
import { services } from "~/content/services";
import { getBoot, type PublicStats } from "~/lib/boot";
import { useVariant } from "~/lib/experiments";

/** The home page shows the first few services; the index page lists them all. */
const HOME_SERVICES = 6;

const description =
  "Check your website free in seconds. Prospectr audits small business websites against fixed rules, shows the evidence, and fixes or rebuilds what is costing you enquiries.";

/*
 * Experiment "home-hero" (FR-WEB-001): two wordings of the same true offer.
 * "control" names the check; "outcome" names what the visitor gets from it.
 * When the experiment is not running, or the visitor has not allowed analytics,
 * everyone sees "control".
 */
const heroCopy = {
  control: {
    headline: "Find out what your website is getting wrong.",
    sub: "Type in your address. We load your home page on a phone and a desktop, test it against fixed rules, and show you a score with the evidence. Then, if you want, we fix it.",
  },
  outcome: {
    headline: "See where your website turns customers away.",
    sub: "Run the free check. You get a score, the faults most likely to send a visitor elsewhere, and a screenshot of each one. Fix them yourself, or ask us to.",
  },
} as const;

const numberFormat = new Intl.NumberFormat(locale);

/**
 * Trust proof above the fold, with nothing borrowed: facts about the method that a
 * visitor can verify by running the check, and two live figures from the API.
 * A figure the API did not supply is left out rather than replaced.
 */
function TrustProof(props: { stats: PublicStats | null }): JSX.Element {
  const facts: { value?: string; label: string }[] = [];
  if (props.stats && props.stats.checks_in_rule_pack > 0) {
    facts.push({ value: numberFormat.format(props.stats.checks_in_rule_pack), label: "checks in the rule pack" });
  }
  if (props.stats && props.stats.audits_completed > 0) {
    facts.push({ value: numberFormat.format(props.stats.audits_completed), label: props.stats.audits_completed === 1 ? "audit completed" : "audits completed" });
  }
  facts.push(
    { label: "Evidence with every finding" },
    { label: "Same page, same score: no model guesses" },
    { label: "An opt-out is honoured for good" },
  );
  return (
    <div class="mt-8 max-w-xl border-t border-ink-200 pt-5" data-testid="trust-proof">
      <h2 class="sr-only">Why you can trust the result</h2>
      <ul class="grid gap-x-6 gap-y-2.5 text-sm text-ink-800 sm:grid-cols-2">
        <For each={facts}>
          {(fact) => (
            <li class="flex items-start gap-2.5">
              <Tick />
              <span>
                <Show when={fact.value}>
                  <span class="num font-semibold text-ink-950" data-testid="live-stat">
                    {fact.value}{" "}
                  </span>
                </Show>
                {fact.label}
              </span>
            </li>
          )}
        </For>
      </ul>
      <p class="mt-3 text-sm text-ink-600">
        <a href="/free-audit#method-title" class="link">
          How the score is worked out
        </a>
        <Show when={props.stats?.rule_version}>
          <span>
            . Rule set <span class="num text-ink-800">{props.stats?.rule_version}</span>
          </span>
        </Show>
      </p>
    </div>
  );
}

export default function Home(): JSX.Element {
  const hero = useVariant("home-hero", ["control", "outcome"]);
  const stats = getBoot().stats;
  return (
    <>
      <Seo bareTitle title={`${company.brand}: website audits and rebuilds for small businesses`} description={description} path="/" />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: company.brand,
          url: absoluteUrl("/"),
          logo: absoluteUrl("/favicon.svg"),
          description,
          ...(isPlaceholder(company.legalEntity) ? {} : { legalName: company.legalEntity }),
          ...(isPlaceholder(company.contactEmail) ? {} : { email: company.contactEmail }),
        }}
      />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebSite", name: company.brand, url: absoluteUrl("/") }} />

      {/* Hero */}
      <section class="border-b border-ink-200" aria-labelledby="hero-title">
        <div class="shell grid gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-16 lg:py-24">
          <div data-experiment="home-hero" data-variant={hero}>
            <p class="eyebrow">Website audits and rebuilds for small businesses</p>
            <h1 id="hero-title" class="mt-4 text-[2.5rem] font-semibold text-ink-950 sm:text-6xl">
              {heroCopy[hero].headline}
            </h1>
            <p class="mt-6 max-w-xl text-lg leading-relaxed text-ink-700">{heroCopy[hero].sub}</p>
            <div class="mt-8 max-w-xl">
              <UrlCheckForm id="hero-url" />
              <p class="mt-3 text-sm text-ink-600">Free. Usually 5 to 15 seconds. No email needed to see your score.</p>
            </div>
            <TrustProof stats={stats} />
          </div>
          <MethodPanel checks={stats?.checks_in_rule_pack} />
        </div>
      </section>

      {/* Services */}
      <section class="shell pt-20 sm:pt-24" aria-labelledby="services-title">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading id="services-title" eyebrow="Services" title="From a single repair to a whole new site." lead="The audit decides which. We do not sell a rebuild to a site that needs three fixes." />
          <a href="/services" class="link inline-flex min-h-6 items-center text-sm font-medium">
            All {services.length} services
          </a>
        </div>
        <ul class="mt-10 grid gap-px overflow-hidden rounded-lg border border-ink-200 bg-ink-200 sm:grid-cols-2 lg:grid-cols-3">
          <For each={services.slice(0, HOME_SERVICES)}>
            {(service, i) => (
              <li class="relative flex flex-col bg-surface p-6 transition-colors hover:bg-teal-50 focus-within:bg-teal-50">
                <span class="num text-xs text-ink-500" aria-hidden="true">
                  {String(i() + 1).padStart(2, "0")}
                </span>
                <h3 class="mt-3 text-xl font-semibold text-ink-950">
                  <a href={`/services/${service.slug}`} class="after:absolute after:inset-0">
                    {service.name}
                  </a>
                </h3>
                <p class="mt-2 text-[0.9375rem] leading-relaxed text-ink-700">{service.summary}</p>
              </li>
            )}
          </For>
        </ul>
      </section>

      {/* Solution explainers (FR-WEB-003) */}
      <SolutionShowcase />

      {/* Process */}
      <section class="shell pt-20 sm:pt-24" aria-labelledby="process-title">
        <SectionHeading id="process-title" eyebrow="How it works" title="Five steps. You can stop after any of them." lead="Each step ends with something you can hold, and tells you what we need from you." />
        <ol class="mt-10 grid gap-6 lg:grid-cols-5 lg:gap-0">
          <For each={processSteps}>
            {(step, i) => (
              <li class="border-t-2 border-ink-900 pt-4 lg:pr-6">
                <p class="num text-sm font-medium text-teal-800">
                  <span class="sr-only">Step </span>
                  {String(i() + 1).padStart(2, "0")}
                </p>
                <h3 class="mt-1 text-xl font-semibold text-ink-950">{step.title}</h3>
                <p class="mt-2 text-sm leading-relaxed text-ink-700">{step.summary}</p>
                <dl class="mt-4 space-y-3 text-sm">
                  <div>
                    <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">You get</dt>
                    <dd class="mt-0.5 text-ink-900">{step.deliverable}</dd>
                  </div>
                  <div>
                    <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Your part</dt>
                    <dd class="mt-0.5 text-ink-900">{step.yourPart}</dd>
                  </div>
                  <div>
                    <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Time</dt>
                    <dd class="mt-0.5 text-ink-900">
                      <Show when={step.timeframe} fallback="Agreed in your quote">
                        {step.timeframe}
                      </Show>
                    </dd>
                  </div>
                </dl>
              </li>
            )}
          </For>
        </ol>
      </section>

      {/* Principles */}
      <section class="mt-20 border-y border-ink-200 bg-surface sm:mt-24" aria-labelledby="principles-title">
        <div class="shell grid gap-10 py-16 lg:grid-cols-[1fr_2fr] lg:gap-16">
          <SectionHeading id="principles-title" eyebrow="How we work" title="Claims you can check." lead="We have no testimonials to show you yet. Here is what we commit to instead." />
          <ul class="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            <For each={principles}>
              {(item) => (
                <li class="border-l-2 border-teal-600 pl-4">
                  <h3 class="font-sans text-base font-semibold tracking-normal text-ink-950">{item.title}</h3>
                  <p class="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-700">{item.body}</p>
                </li>
              )}
            </For>
          </ul>
        </div>
      </section>

      {/* Industries */}
      <section class="shell pt-20 sm:pt-24" aria-labelledby="industries-title">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading id="industries-title" eyebrow="Industries" title="Built around how your customers search." />
          <a href="/industries" class="link text-sm font-medium">
            All industries
          </a>
        </div>
        <ul class="mt-8 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          <For each={industries}>
            {(industry) => (
              <li class="border-b border-ink-200">
                <a href={`/industries/${industry.slug}`} class="group flex min-h-14 items-center justify-between gap-3 py-3 text-base font-medium text-ink-950 hover:text-teal-800">
                  {industry.name}
                  <svg viewBox="0 0 16 16" class="size-4 shrink-0 text-ink-400 transition-transform group-hover:translate-x-0.5 group-hover:text-teal-700" fill="none" aria-hidden="true">
                    <path d="M3 8h10m-4-4 4 4-4 4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </a>
              </li>
            )}
          </For>
        </ul>
      </section>

      {/* Calculator pointer */}
      <section class="shell pt-20 sm:pt-24" aria-labelledby="roi-teaser-title">
        <div class="card grid gap-6 p-6 sm:p-10 lg:grid-cols-[2fr_1fr] lg:items-center">
          <div>
            <p class="eyebrow">ROI calculator</p>
            <h2 id="roi-teaser-title" class="mt-2 text-3xl font-semibold text-ink-950">
              What is a missed enquiry worth to you?
            </h2>
            <p class="mt-3 max-w-xl text-ink-700">
              Put in your own numbers and see a range, with every assumption on the table and yours to change. It is an estimate, and it says so.
            </p>
          </div>
          <div class="lg:text-right">
            <a href="/tools/roi-calculator" class="btn btn-ink">
              Open the calculator
            </a>
          </div>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
