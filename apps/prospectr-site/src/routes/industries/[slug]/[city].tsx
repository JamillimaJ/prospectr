import { useParams } from "@solidjs/router";
import { For, Show, type JSX } from "solid-js";
import { CtaBand, PageHeader, Tick } from "~/components/Blocks";
import { FixtureNote, LinkCard } from "~/components/ContentPage";
import { InquiryForm } from "~/components/InquiryForm";
import { NotFound } from "~/components/NotFound";
import { absoluteUrl, Breadcrumbs, JsonLd, Seo } from "~/components/Seo";
import { company } from "~/content/company";
import { findIndustry } from "~/content/industries";
import { findLocation } from "~/content/locations";
import { findService, type Service } from "~/content/services";

/*
 * Niche-and-city page (FR-WEB-011). Renders only for a location listed in
 * content/locations.ts that passes the thin-content gate. Anything else is a 404,
 * so a city the business does not serve can never get a page.
 */
export default function IndustryCity(): JSX.Element {
  const params = useParams<{ slug: string; city: string }>();
  const found = () => {
    const industry = findIndustry(params.slug);
    const location = findLocation(params.slug, params.city);
    return industry && location ? { industry, location } : undefined;
  };

  return (
    <Show when={found()} keyed fallback={<NotFound path={`/industries/${params.slug}/${params.city}`} />}>
      {({ industry, location }) => {
        const path = `/industries/${industry.slug}/${location.city}`;
        const place = `${location.cityName}, ${location.region}`;
        const title = `Websites for ${industry.name.toLowerCase()} in ${location.cityName}`;
        const related = industry.services.map(findService).filter((s): s is Service => s !== undefined);
        return (
          <>
            <Seo title={title} description={location.intro.slice(0, 155)} path={path} noindex={location.fixture} />
            <Show when={!location.fixture}>
              <JsonLd
                data={{
                  "@context": "https://schema.org",
                  "@type": "Service",
                  name: title,
                  description: location.intro,
                  url: absoluteUrl(path),
                  provider: { "@type": "Organization", name: company.brand, url: absoluteUrl("/") },
                  areaServed: location.serviceArea.map((name) => ({ "@type": "Place", name: `${name}, ${place}` })),
                  audience: { "@type": "BusinessAudience", name: industry.name },
                }}
              />
            </Show>
            <section class="shell pt-10 sm:pt-14">
              <Breadcrumbs items={[{ label: "Industries", href: "/industries" }, { label: industry.name, href: `/industries/${industry.slug}` }, { label: location.cityName }]} currentPath={path} />
              <Show when={location.fixture}>
                <FixtureNote />
              </Show>
              <PageHeader eyebrow={`${industry.name} / ${place}`} title={`${title}.`} lead={location.intro} />
            </section>

            <section class="shell mt-14 grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
              <div class="grid content-start gap-12">
                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">Areas we serve around {location.cityName}</h2>
                  <ul class="mt-4 flex flex-wrap gap-2">
                    <For each={location.serviceArea}>{(area) => <li class="rounded-md border border-ink-300 bg-surface px-3 py-1.5 text-sm font-medium text-ink-900">{area}</li>}</For>
                  </ul>
                </div>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">Local detail</h2>
                  <ul class="mt-4 divide-y divide-ink-200 border-y border-ink-200">
                    <For each={location.localFacts}>
                      {(item) => (
                        <li class="py-4">
                          <p class="text-ink-900">{item.fact}</p>
                          <p class="mt-1 text-sm text-ink-700">Source: {item.source}</p>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">What your visitors came to do</h2>
                  <ul class="mt-5 grid gap-2.5">
                    <For each={industry.visitors}>
                      {(item) => (
                        <li class="flex gap-3 text-ink-900">
                          <Tick />
                          {item}
                        </li>
                      )}
                    </For>
                  </ul>
                  <p class="mt-5 text-ink-700">
                    The full picture for this trade is on the{" "}
                    <a href={`/industries/${industry.slug}`} class="link">
                      {industry.name.toLowerCase()} page
                    </a>
                    .
                  </p>
                </div>

                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">Services that usually fit</h2>
                  <ul class="mt-5 grid gap-4">
                    <For each={related}>{(s) => <LinkCard title={s.name} body={s.summary} href={`/services/${s.slug}`} />}</For>
                  </ul>
                </div>
              </div>

              <aside aria-labelledby="city-form-title" class="lg:sticky lg:top-24 lg:self-start">
                <div class="card p-5 sm:p-6">
                  <h2 id="city-form-title" class="text-xl font-semibold text-ink-950">
                    Talk to us about your site
                  </h2>
                  <p class="mb-5 mt-1 text-sm text-ink-700">Tell us about the business. We reply by email.</p>
                  <InquiryForm source="page" pagePath={path} idPrefix="city" thankYou="industry" compact niche={industry.name} />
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
