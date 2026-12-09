import { For, Show, type JSX } from "solid-js";
import { CtaBand, PageHeader, Tick } from "~/components/Blocks";
import { Breadcrumbs, Seo } from "~/components/Seo";
import { packages, pricingNotes } from "~/content/pricing";
import { formatMoney } from "~/lib/format";

export default function Pricing(): JSX.Element {
  return (
    <>
      <Seo
        title="Pricing"
        description="Three packages: audit and fix, rebuild, and a monthly care plan. Every quote is fixed in writing before work starts."
        path="/pricing"
      />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "Pricing" }]} currentPath="/pricing" />
        <PageHeader
          eyebrow="Pricing"
          title="Three packages. One fixed quote."
          lead="The audit tells us which package fits. You get a written price for a written scope, and nothing starts until you agree to both."
        />

        <ul class="mt-12 grid gap-5 lg:grid-cols-3">
          <For each={packages}>
            {(pack) => (
              <li class="card flex flex-col p-6 sm:p-7">
                <h2 class="text-2xl font-semibold text-ink-950">{pack.name}</h2>
                <p class="mt-2 min-h-12 text-[0.9375rem] leading-relaxed text-ink-700">{pack.audience}</p>
                <p class="mt-6 border-y border-ink-200 py-4">
                  <Show
                    when={pack.priceFrom !== null}
                    fallback={
                      <>
                        <span class="block font-display text-2xl font-semibold text-ink-950">{pack.billing === "monthly" ? "Quoted per plan" : "Quoted per project"}</span>
                        <span class="mt-1 block text-sm text-ink-600">{pack.billing === "monthly" ? "Billed monthly" : "One-off, fixed in writing"}</span>
                      </>
                    }
                  >
                    <span class="block text-sm text-ink-600">From</span>
                    <span class="num block text-3xl font-semibold text-ink-950">{formatMoney(pack.priceFrom ?? 0)}</span>
                    <span class="mt-1 block text-sm text-ink-600">{pack.billing === "monthly" ? "per month" : "one-off"}</span>
                  </Show>
                </p>
                <ul class="mt-5 grid gap-2.5 text-[0.9375rem] text-ink-900">
                  <For each={pack.includes}>
                    {(item) => (
                      <li class="flex gap-3">
                        <Tick />
                        {item}
                      </li>
                    )}
                  </For>
                </ul>
                <div class="mt-auto flex flex-col gap-2 pt-7">
                  <a href="/contact" class="btn btn-ink">
                    Ask for a quote
                  </a>
                  <a href={`/services/${pack.serviceSlug}`} class="btn btn-ghost">
                    What is involved<span class="sr-only"> in {pack.name}</span>
                  </a>
                </div>
              </li>
            )}
          </For>
        </ul>

        <div class="mt-10 max-w-3xl">
          <h2 class="text-xl font-semibold text-ink-950">How pricing works</h2>
          <ul class="mt-4 grid gap-2.5 text-ink-800">
            <For each={pricingNotes}>
              {(note) => (
                <li class="flex gap-3">
                  <Tick />
                  {note}
                </li>
              )}
            </For>
          </ul>
        </div>
      </section>
      <CtaBand title="Start with the free check." body="It costs nothing, and the findings tell both of us which package, if any, makes sense." />
    </>
  );
}
