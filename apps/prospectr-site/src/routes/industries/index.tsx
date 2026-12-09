import { For, type JSX } from "solid-js";
import { CtaBand, PageHeader } from "~/components/Blocks";
import { Breadcrumbs, Seo } from "~/components/Seo";
import { industries } from "~/content/industries";

export default function IndustriesIndex(): JSX.Element {
  return (
    <>
      <Seo
        title="Industries"
        description="How we approach websites for dental clinics, trades, gyms, shops, restaurants, professional firms and other local businesses."
        path="/industries"
      />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "Industries" }]} currentPath="/industries" />
        <PageHeader
          eyebrow="Industries"
          title="Different trades, different reasons a visitor leaves."
          lead="A diner wants the menu. A driver with a warning light wants a phone number. We start from what your customer came to do."
        />
        <ul class="mt-12 grid gap-px overflow-hidden rounded-lg border border-ink-200 bg-ink-200 sm:grid-cols-2">
          <For each={industries}>
            {(industry) => (
              <li class="relative bg-surface p-6 transition-colors hover:bg-teal-50 focus-within:bg-teal-50">
                <h2 class="text-xl font-semibold text-ink-950">
                  <a href={`/industries/${industry.slug}`} class="after:absolute after:inset-0">
                    {industry.name}
                  </a>
                </h2>
                <p class="mt-2 text-[0.9375rem] leading-relaxed text-ink-700">{industry.summary}</p>
              </li>
            )}
          </For>
        </ul>
        <p class="mt-6 text-ink-700">
          Your trade is not listed? The audit rules are the same for every website.{" "}
          <a href="/contact" class="link">
            Tell us what you do
          </a>
          .
        </p>
      </section>
      <CtaBand />
    </>
  );
}
