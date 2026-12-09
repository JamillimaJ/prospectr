import { For, type JSX } from "solid-js";
import { CtaBand, PageHeader, Tick } from "~/components/Blocks";
import { SolutionFigure } from "~/components/Diagrams";
import { absoluteUrl, Breadcrumbs, JsonLd, Seo } from "~/components/Seo";
import { findService } from "~/content/services";
import { solutions } from "~/content/solutions";

const description =
  "Diagrams of the four systems we build around a website: booking and enquiry handling, stock links, rebuilds and workflow automation. Each has a plain text version.";

export default function Solutions(): JSX.Element {
  return (
    <>
      <Seo title="Solutions" description={description} path="/solutions" />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          itemListElement: solutions.map((s, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: s.title,
            url: absoluteUrl(`/services/${s.serviceSlug}`),
          })),
        }}
      />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "Solutions" }]} currentPath="/solutions" />
        <PageHeader
          eyebrow="Solutions"
          title="How the pieces fit together."
          lead="A website earns its keep when it is joined to the rest of the business. These four drawings show what we connect, in what order, and where a person stays in charge."
        />
        <nav aria-label="Solutions on this page" class="mt-8">
          <ul class="flex flex-wrap gap-2">
            <For each={solutions}>
              {(s) => (
                <li>
                  <a
                    href={`#${s.id}`}
                    class="inline-flex min-h-10 items-center rounded-md border border-ink-300 bg-surface px-3 text-sm font-medium text-ink-900 hover:border-teal-700 hover:text-teal-800"
                  >
                    {s.name}
                  </a>
                </li>
              )}
            </For>
          </ul>
        </nav>
      </section>

      <div class="shell mt-14 grid gap-16 sm:gap-20">
        <For each={solutions}>
          {(s) => {
            const service = findService(s.serviceSlug);
            return (
              <section aria-labelledby={s.id} class="grid gap-8 border-t border-ink-200 pt-10 lg:grid-cols-[1fr_minmax(0,24rem)] lg:gap-16">
                <div>
                  <h2 id={s.id} class="scroll-mt-24 text-3xl font-semibold text-ink-950">
                    {s.title}
                  </h2>
                  <p class="mt-4 max-w-xl text-lg leading-relaxed text-ink-700">{s.summary}</p>
                  <h3 class="mt-8 font-sans text-base font-semibold tracking-normal text-ink-950">What it connects</h3>
                  <ul class="mt-3 grid gap-2.5">
                    <For each={s.connects}>
                      {(item) => (
                        <li class="flex gap-3 text-ink-900">
                          <Tick />
                          {item}
                        </li>
                      )}
                    </For>
                  </ul>
                  <p class="mt-8">
                    <a href={`/services/${s.serviceSlug}`} class="btn btn-ghost">
                      {service ? `Service: ${service.name}` : "About this service"}
                    </a>
                  </p>
                </div>
                <SolutionFigure id={s.id} idPrefix="solutions" caption={false} />
              </section>
            );
          }}
        </For>
      </div>

      <CtaBand title="Start with what is broken today." body="The free check reads your home page and scores it against fixed rules. The findings tell both of us which of these, if any, you need." />
    </>
  );
}
