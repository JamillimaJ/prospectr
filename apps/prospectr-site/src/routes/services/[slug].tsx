import { useParams } from "@solidjs/router";
import { For, Show, type JSX } from "solid-js";
import { CtaBand, PageHeader, Tick } from "~/components/Blocks";
import { SolutionFigure } from "~/components/Diagrams";
import { InquiryForm } from "~/components/InquiryForm";
import { NotFound } from "~/components/NotFound";
import { absoluteUrl, Breadcrumbs, JsonLd, Seo } from "~/components/Seo";
import { categoryLabels } from "~/content/audit";
import { company } from "~/content/company";
import { industries } from "~/content/industries";
import { packages } from "~/content/pricing";
import { findService } from "~/content/services";
import { solutionForService } from "~/content/solutions";

export default function ServiceDetail(): JSX.Element {
  const params = useParams<{ slug: string }>();
  const service = () => findService(params.slug);

  return (
    <Show when={service()} keyed fallback={<NotFound path={`/services/${params.slug}`} />}>
      {(s) => {
        const path = `/services/${s.slug}`;
        const related = industries.filter((i) => i.services.includes(s.slug));
        const pack = packages.find((p) => p.id === s.packageId);
        const solution = solutionForService(s.slug);
        return (
          <>
            <Seo title={s.name} description={s.summary} path={path} />
            <JsonLd
              data={{
                "@context": "https://schema.org",
                "@type": "Service",
                name: s.name,
                serviceType: s.name,
                description: s.summary,
                url: absoluteUrl(path),
                provider: { "@type": "Organization", name: company.brand, url: absoluteUrl("/") },
                audience: { "@type": "BusinessAudience", name: "Small businesses" },
              }}
            />
            <section class="shell pt-10 sm:pt-14">
              <Breadcrumbs items={[{ label: "Services", href: "/services" }, { label: s.name }]} currentPath={path} />
              <PageHeader eyebrow={`Service / ${s.name}`} title={s.headline} lead={s.intro}>
                <p class="mt-6 flex flex-wrap items-center gap-1.5">
                  <span class="mr-1 text-sm text-ink-700">Audit categories it addresses:</span>
                  <For each={s.addresses}>
                    {(cat) => <span class="rounded-sm bg-ink-100 px-2 py-0.5 font-mono text-xs uppercase tracking-wider text-ink-700">{categoryLabels[cat]}</span>}
                  </For>
                </p>
              </PageHeader>
            </section>

            <section class="shell mt-14 grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
              <div class="grid gap-12">
                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">Signs you need this</h2>
                  <ul class="mt-5 divide-y divide-ink-200 border-y border-ink-200">
                    <For each={s.signs}>
                      {(sign, i) => (
                        <li class="flex gap-4 py-3.5">
                          <span class="num pt-0.5 text-xs text-ink-500" aria-hidden="true">
                            {String(i() + 1).padStart(2, "0")}
                          </span>
                          <span class="text-ink-900">{sign}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">What you get</h2>
                  <dl class="mt-5 grid gap-4">
                    <For each={s.deliverables}>
                      {(d) => (
                        <div class="card p-5">
                          <dt class="font-semibold text-ink-950">{d.title}</dt>
                          <dd class="mt-1 text-[0.9375rem] leading-relaxed text-ink-700">{d.detail}</dd>
                        </div>
                      )}
                    </For>
                  </dl>
                </div>

                <Show when={solution} keyed>
                  {(sol) => (
                    <div>
                      <h2 class="text-2xl font-semibold text-ink-950">How it fits together</h2>
                      <p class="mt-2 text-ink-700">{sol.summary}</p>
                      <SolutionFigure id={sol.id} idPrefix="service" caption={false} class="mt-5 max-w-md" />
                      <p class="mt-4 text-sm text-ink-700">
                        <a href="/solutions" class="link">
                          See all four solution diagrams
                        </a>
                      </p>
                    </div>
                  )}
                </Show>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">What we need from you</h2>
                  <ul class="mt-5 grid gap-2.5">
                    <For each={s.fromYou}>
                      {(item) => (
                        <li class="flex gap-3 text-ink-900">
                          <Tick />
                          {item}
                        </li>
                      )}
                    </For>
                  </ul>
                </div>

                <Show when={pack}>
                  {(p) => (
                    <div class="rounded-lg border border-ink-200 bg-ink-50 p-5">
                      <h2 class="font-sans text-base font-semibold tracking-normal text-ink-950">Pricing</h2>
                      <p class="mt-1 text-[0.9375rem] text-ink-700">
                        This service is sold as the <strong class="font-semibold text-ink-950">{p().name}</strong> package, {p().billing === "monthly" ? "billed monthly" : "as a one-off project"}.{" "}
                        <a href="/pricing" class="link">
                          See what it includes
                        </a>
                        .
                      </p>
                    </div>
                  )}
                </Show>

                <Show when={related.length > 0}>
                  <div>
                    <h2 class="text-2xl font-semibold text-ink-950">Where it is used</h2>
                    <ul class="mt-4 flex flex-wrap gap-2">
                      <For each={related}>
                        {(i) => (
                          <li>
                            <a href={`/industries/${i.slug}`} class="inline-flex min-h-10 items-center rounded-md border border-ink-300 bg-surface px-3 text-sm font-medium text-ink-900 hover:border-teal-700 hover:text-teal-800">
                              {i.name}
                            </a>
                          </li>
                        )}
                      </For>
                    </ul>
                  </div>
                </Show>
              </div>

              <aside aria-labelledby="service-form-title" class="lg:sticky lg:top-24 lg:self-start">
                <div class="card p-5 sm:p-6">
                  <h2 id="service-form-title" class="text-xl font-semibold text-ink-950">
                    Ask about this service
                  </h2>
                  <p class="mb-5 mt-1 text-sm text-ink-700">Tell us about the site. We reply by email.</p>
                  <InquiryForm source="service_page" idPrefix="svc" thankYou="service" compact context={() => `Service page: ${s.name}`} />
                </div>
              </aside>
            </section>

            <CtaBand />
          </>
        );
      }}
    </Show>
  );
}
