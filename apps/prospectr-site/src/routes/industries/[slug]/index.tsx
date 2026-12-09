import { useParams } from "@solidjs/router";
import { For, Show, type JSX } from "solid-js";
import { CtaBand, PageHeader, Tick } from "~/components/Blocks";
import { InquiryForm } from "~/components/InquiryForm";
import { NotFound } from "~/components/NotFound";
import { absoluteUrl, Breadcrumbs, JsonLd, Seo } from "~/components/Seo";
import { company } from "~/content/company";
import { findIndustry } from "~/content/industries";
import { locationPath, locationsFor } from "~/content/locations";
import { processSteps } from "~/content/process";
import { findService, type Service } from "~/content/services";

export default function IndustryDetail(): JSX.Element {
  const params = useParams<{ slug: string }>();
  const industry = () => findIndustry(params.slug);

  return (
    <Show when={industry()} keyed fallback={<NotFound path={`/industries/${params.slug}`} />}>
      {(ind) => {
        const path = `/industries/${ind.slug}`;
        const related = ind.services.map(findService).filter((s): s is Service => s !== undefined);
        const places = locationsFor(ind.slug);
        return (
          <>
            <Seo title={`Websites for ${ind.name.toLowerCase()}`} description={ind.summary} path={path} />
            <JsonLd
              data={{
                "@context": "https://schema.org",
                "@type": "Service",
                name: `Website services for ${ind.name.toLowerCase()}`,
                description: ind.summary,
                url: absoluteUrl(path),
                provider: { "@type": "Organization", name: company.brand, url: absoluteUrl("/") },
                audience: { "@type": "BusinessAudience", name: ind.name },
              }}
            />
            <section class="shell pt-10 sm:pt-14">
              <Breadcrumbs items={[{ label: "Industries", href: "/industries" }, { label: ind.name }]} currentPath={path} />
              <PageHeader eyebrow={`Industry / ${ind.name}`} title={ind.headline} lead={ind.intro}>
                <p class="mt-7 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <a href={`/free-audit${ind.auditNiche ? `?niche=${ind.auditNiche}` : ""}`} class="btn btn-primary">
                    Check my website free
                  </a>
                  <span class="text-sm text-ink-700">A score and your two most severe findings, with no email needed.</span>
                </p>
              </PageHeader>
            </section>

            <section class="shell mt-14 grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
              <div class="grid gap-12">
                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">What your visitors came to do</h2>
                  <ul class="mt-5 grid gap-2.5">
                    <For each={ind.visitors}>
                      {(item) => (
                        <li class="flex gap-3 text-ink-900">
                          <Tick />
                          {item}
                        </li>
                      )}
                    </For>
                  </ul>
                </div>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">What we look for first</h2>
                  <p class="mt-2 text-ink-700">Defects that get between those visitors and what they came for. The check tests for each of these.</p>
                  <ul class="mt-5 divide-y divide-ink-200 border-y border-ink-200">
                    <For each={ind.watchFor}>
                      {(item, i) => (
                        <li class="flex gap-4 py-3.5">
                          <span class="num pt-0.5 text-xs text-ink-500" aria-hidden="true">
                            {String(i() + 1).padStart(2, "0")}
                          </span>
                          <span class="text-ink-900">{item}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">Services that usually fit</h2>
                  <ul class="mt-5 grid gap-4">
                    <For each={related}>
                      {(s) => (
                        <li class="card relative p-5 transition-shadow hover:shadow-raised focus-within:shadow-raised">
                          <h3 class="font-sans text-base font-semibold tracking-normal text-ink-950">
                            <a href={`/services/${s.slug}`} class="after:absolute after:inset-0">
                              {s.name}
                            </a>
                          </h3>
                          <p class="mt-1 text-[0.9375rem] leading-relaxed text-ink-700">{s.summary}</p>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">How the work runs</h2>
                  <p class="mt-2 text-ink-700">The same five steps for every trade. You can stop after any of them.</p>
                  <ol class="mt-5 grid gap-4">
                    <For each={processSteps}>
                      {(step, i) => (
                        <li class="grid grid-cols-[2.25rem_1fr] gap-x-3 border-t-2 border-ink-900 pt-3">
                          <span class="num text-sm font-medium text-teal-800">
                            <span class="sr-only">Step </span>
                            {String(i() + 1).padStart(2, "0")}
                          </span>
                          <div>
                            <h3 class="font-sans text-base font-semibold tracking-normal text-ink-950">{step.title}</h3>
                            <p class="mt-1 text-[0.9375rem] leading-relaxed text-ink-700">{step.summary}</p>
                          </div>
                        </li>
                      )}
                    </For>
                  </ol>
                </div>

                <Show when={places.length > 0}>
                  <div>
                    <h2 class="text-2xl font-semibold text-ink-950">Where we work with {ind.name.toLowerCase()}</h2>
                    <ul class="mt-4 flex flex-wrap gap-2">
                      <For each={places}>
                        {(loc) => (
                          <li>
                            <a href={locationPath(loc)} class="inline-flex min-h-10 items-center rounded-md border border-ink-300 bg-surface px-3 text-sm font-medium text-ink-900 hover:border-teal-700 hover:text-teal-800">
                              {loc.cityName}, {loc.region}
                            </a>
                          </li>
                        )}
                      </For>
                    </ul>
                  </div>
                </Show>
              </div>

              <aside aria-labelledby="industry-form-title" class="lg:sticky lg:top-24 lg:self-start">
                <div class="card p-5 sm:p-6">
                  <h2 id="industry-form-title" class="text-xl font-semibold text-ink-950">
                    Talk to us about your site
                  </h2>
                  <p class="mb-5 mt-1 text-sm text-ink-700">Tell us about the business. We reply by email.</p>
                  <InquiryForm source="industry_page" idPrefix="ind" thankYou="industry" compact niche={ind.name} />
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
