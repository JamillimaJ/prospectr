import { For, type JSX } from "solid-js";
import { CtaBand, PageHeader } from "~/components/Blocks";
import { absoluteUrl, Breadcrumbs, JsonLd, Seo } from "~/components/Seo";
import { categoryLabels } from "~/content/audit";
import { company } from "~/content/company";
import { services } from "~/content/services";

const description = "Website audits and fixes, rebuilds, booking and enquiry systems, stock links, automation and ongoing care for small businesses.";

export default function ServicesIndex(): JSX.Element {
  return (
    <>
      <Seo title="Services" description={description} path="/services" />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          itemListElement: services.map((s, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Service",
              name: s.name,
              description: s.summary,
              url: absoluteUrl(`/services/${s.slug}`),
              provider: { "@type": "Organization", name: company.brand, url: absoluteUrl("/") },
            },
          })),
        }}
      />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "Services" }]} currentPath="/services" />
        <PageHeader
          eyebrow="Services"
          title="What we fix, build and look after."
          lead="Every engagement starts from an audit, so the work is tied to defects you can see rather than a package we want to sell."
        />
        <ul class="mt-12 grid gap-5 md:grid-cols-2">
          <For each={services}>
            {(service, i) => (
              <li class="card relative flex flex-col p-6 transition-shadow hover:shadow-raised focus-within:shadow-raised sm:p-7">
                <span class="num text-xs text-ink-500" aria-hidden="true">
                  {String(i() + 1).padStart(2, "0")}
                </span>
                <h2 class="mt-3 text-2xl font-semibold text-ink-950">
                  <a href={`/services/${service.slug}`} class="after:absolute after:inset-0">
                    {service.name}
                  </a>
                </h2>
                <p class="mt-2 leading-relaxed text-ink-700">{service.summary}</p>
                <p class="mt-5 flex flex-wrap gap-1.5">
                  <span class="sr-only">Addresses: </span>
                  <For each={service.addresses}>
                    {(cat) => <span class="rounded-sm bg-ink-100 px-2 py-0.5 font-mono text-xs uppercase tracking-wider text-ink-700">{categoryLabels[cat]}</span>}
                  </For>
                </p>
              </li>
            )}
          </For>
        </ul>
      </section>
      <CtaBand title="Not sure which one you need?" body="Run the free check. The findings usually answer the question." />
    </>
  );
}
