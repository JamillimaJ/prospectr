import { For, Match, Show, Switch, type JSX } from "solid-js";
import { careerRoles, caseStudies, posts } from "~/content/collections";
import { allFaqItems, faqGroups } from "~/content/faq";
import { glossary } from "~/content/glossary";
import type { Section, SitePage } from "~/content/pages";
import { CtaBand, PageHeader, Tick } from "./Blocks";
import { InquiryForm } from "./InquiryForm";
import { Breadcrumbs, JsonLd, Seo, type Crumb } from "./Seo";

const stateLabel: Record<Exclude<SitePage["state"], "live">, string> = {
  planned: "Current state: planned",
  empty: "Current state: nothing published",
};

/**
 * The honest note at the top of a page that is not finished: what exists today
 * and what does not. Also used by the collection and client templates.
 */
export function StateNote(props: { label: string; title: string; body: string }): JSX.Element {
  return (
    <div class="mt-8 max-w-3xl rounded-md border border-ink-300 border-l-4 border-l-ink-700 bg-ink-50 px-4 py-3.5" role="note">
      <p class="font-mono text-xs uppercase tracking-wider text-ink-700">{props.label}</p>
      <p class="mt-1.5 font-semibold text-ink-950">{props.title}</p>
      <p class="mt-1 text-[0.9375rem] leading-relaxed text-ink-800">{props.body}</p>
    </div>
  );
}

/** Visible marker on development-only fixture pages. */
export function FixtureNote(): JSX.Element {
  return (
    <div class="mb-6 max-w-3xl rounded-md border-2 border-high bg-high-tint px-4 py-3 text-high" role="note">
      <p class="font-semibold">Test fixture.</p>
      <p class="mt-1 text-sm">This page exists only in development builds so the template can be tested. Nothing on it is real, and it is never published.</p>
    </div>
  );
}

function H2(props: { children: JSX.Element; id?: string }): JSX.Element {
  return (
    <h2 id={props.id} class="text-2xl font-semibold text-ink-950">
      {props.children}
    </h2>
  );
}

function Lead(props: { text?: string }): JSX.Element {
  return (
    <Show when={props.text}>
      <p class="mt-2 max-w-2xl text-ink-700">{props.text}</p>
    </Show>
  );
}

/** A card that is one large link when it has an href. */
export function LinkCard(props: { title: string; body?: string; href?: string; meta?: string }): JSX.Element {
  return (
    <li class="card relative flex flex-col p-5" classList={{ "transition-shadow hover:shadow-raised focus-within:shadow-raised": Boolean(props.href) }}>
      <Show when={props.meta}>
        <p class="mb-1.5 font-mono text-xs uppercase tracking-wider text-ink-600">{props.meta}</p>
      </Show>
      <h3 class="font-sans text-base font-semibold tracking-normal text-ink-950">
        <Show when={props.href} fallback={props.title}>
          <a href={props.href} class="after:absolute after:inset-0">
            {props.title}
          </a>
        </Show>
      </h3>
      <Show when={props.body}>
        <p class="mt-1 text-[0.9375rem] leading-relaxed text-ink-700">{props.body}</p>
      </Show>
    </li>
  );
}

function EmptyBox(props: { text: string }): JSX.Element {
  return <p class="mt-5 max-w-3xl rounded-md border border-dashed border-ink-400 bg-surface px-5 py-8 text-center text-ink-700">{props.text}</p>;
}

function CollectionSection(props: { section: Extract<Section, { kind: "collection" }> }): JSX.Element {
  const cards = (): { title: string; body: string; href: string; meta?: string }[] => {
    switch (props.section.collection) {
      case "posts":
        return posts.filter((p) => !p.fixture).map((p) => ({ title: p.title, body: p.summary, href: `/blog/${p.slug}`, meta: p.publishedOn }));
      case "caseStudies":
        return caseStudies.filter((c) => !c.fixture).map((c) => ({ title: c.client, body: c.summary, href: `/work/${c.slug}`, meta: c.industry }));
      case "careerRoles":
        return careerRoles.filter((r) => !r.fixture).map((r) => ({ title: r.title, body: r.summary, href: `/careers/${r.slug}`, meta: `${r.location} / ${r.type}` }));
    }
  };
  return (
    <div>
      <H2>{props.section.heading}</H2>
      <Show when={cards().length > 0} fallback={<EmptyBox text={props.section.emptyText} />}>
        <ul class="mt-5 grid gap-4 md:grid-cols-2">
          <For each={cards()}>{(c) => <LinkCard {...c} />}</For>
        </ul>
      </Show>
    </div>
  );
}

function SectionView(props: { section: Section; pagePath: string }): JSX.Element {
  return (
    <Switch>
      <Match when={props.section.kind === "prose" && props.section} keyed>
        {(s) => (
          <div class="max-w-3xl">
            <Show when={s.heading}>
              <H2>{s.heading}</H2>
            </Show>
            <div class="grid gap-4 text-ink-800" classList={{ "mt-3": Boolean(s.heading) }}>
              <For each={s.paragraphs}>{(p) => <p class="leading-relaxed">{p}</p>}</For>
            </div>
          </div>
        )}
      </Match>

      <Match when={props.section.kind === "list" && props.section} keyed>
        {(s) => (
          <div class="max-w-3xl">
            <H2>{s.heading}</H2>
            <Lead text={s.lead} />
            <Show
              when={s.style === "numbered"}
              fallback={
                <ul class="mt-5 grid gap-2.5">
                  <For each={s.items}>
                    {(item) => (
                      <li class="flex gap-3 text-ink-900">
                        <Tick />
                        {item}
                      </li>
                    )}
                  </For>
                </ul>
              }
            >
              <ol class="mt-5 divide-y divide-ink-200 border-y border-ink-200">
                <For each={s.items}>
                  {(item, i) => (
                    <li class="flex gap-4 py-3.5">
                      <span class="num pt-0.5 text-xs text-ink-500" aria-hidden="true">
                        {String(i() + 1).padStart(2, "0")}
                      </span>
                      <span class="text-ink-900">{item}</span>
                    </li>
                  )}
                </For>
              </ol>
            </Show>
          </div>
        )}
      </Match>

      <Match when={props.section.kind === "cards" && props.section} keyed>
        {(s) => (
          <div>
            <H2>{s.heading}</H2>
            <Lead text={s.lead} />
            <ul class="mt-5 grid gap-4 sm:grid-cols-2" classList={{ "lg:grid-cols-3": s.items.length > 4 }}>
              <For each={s.items}>{(item) => <LinkCard title={item.title} body={item.body} href={item.href} />}</For>
            </ul>
          </div>
        )}
      </Match>

      <Match when={props.section.kind === "steps" && props.section} keyed>
        {(s) => (
          <div class="max-w-3xl">
            <H2>{s.heading}</H2>
            <Lead text={s.lead} />
            <ol class="mt-5 grid gap-5">
              <For each={s.items}>
                {(item, i) => (
                  <li class="grid grid-cols-[2.25rem_1fr] gap-x-3 border-t-2 border-ink-900 pt-3">
                    <span class="num text-sm font-medium text-teal-800">
                      <span class="sr-only">Step </span>
                      {String(i() + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 class="font-sans text-base font-semibold tracking-normal text-ink-950">{item.title}</h3>
                      <p class="mt-1 text-[0.9375rem] leading-relaxed text-ink-700">{item.body}</p>
                    </div>
                  </li>
                )}
              </For>
            </ol>
          </div>
        )}
      </Match>

      <Match when={props.section.kind === "links" && props.section} keyed>
        {(s) => (
          <div class="max-w-3xl">
            <H2>{s.heading}</H2>
            <Lead text={s.lead} />
            <ul class="mt-4 divide-y divide-ink-200 border-y border-ink-200">
              <For each={s.items}>
                {(item) => (
                  <li>
                    <a href={item.href} class="group flex min-h-14 items-center justify-between gap-4 py-3 hover:text-teal-800">
                      <span>
                        <span class="block font-medium text-ink-950 group-hover:text-teal-800">{item.label}</span>
                        <Show when={item.note}>
                          <span class="block text-sm text-ink-700">{item.note}</span>
                        </Show>
                      </span>
                      <svg viewBox="0 0 16 16" class="size-4 shrink-0 text-ink-500 transition-transform group-hover:translate-x-0.5 group-hover:text-teal-700" fill="none" aria-hidden="true">
                        <path d="M3 8h10m-4-4 4 4-4 4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                    </a>
                  </li>
                )}
              </For>
            </ul>
          </div>
        )}
      </Match>

      <Match when={props.section.kind === "faq"}>
        <div class="grid max-w-3xl gap-12">
          <For each={faqGroups}>
            {(group) => (
              <div>
                <H2 id={`faq-${group.id}`}>{group.title}</H2>
                <dl class="mt-3 divide-y divide-ink-200 border-y border-ink-200">
                  <For each={group.items}>
                    {(item) => (
                      <div class="py-5">
                        <dt class="font-semibold text-ink-950">{item.q}</dt>
                        <dd class="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-700">{item.a}</dd>
                      </div>
                    )}
                  </For>
                </dl>
              </div>
            )}
          </For>
          <JsonLd
            data={{
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: allFaqItems.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
            }}
          />
        </div>
      </Match>

      <Match when={props.section.kind === "glossary"}>
        <div class="max-w-3xl">
          <h2 class="sr-only">Terms</h2>
          <dl class="divide-y divide-ink-200 border-y border-ink-200">
            <For each={glossary}>
              {(term) => (
                <div id={term.id} class="grid scroll-mt-24 gap-1 py-5 sm:grid-cols-[13rem_1fr] sm:gap-6">
                  <dt>
                    <span class="block font-semibold text-ink-950">{term.term}</span>
                    <Show when={term.expansion}>
                      <span class="block text-sm text-ink-600">{term.expansion}</span>
                    </Show>
                  </dt>
                  <dd class="text-[0.9375rem] leading-relaxed text-ink-800">{term.definition}</dd>
                </div>
              )}
            </For>
          </dl>
        </div>
      </Match>

      <Match when={props.section.kind === "form" && props.section} keyed>
        {(s) => (
          <div class="max-w-3xl">
            <div class="card p-5 sm:p-8">
              <H2>{s.heading}</H2>
              <p class="mb-6 mt-1 text-sm text-ink-700">{s.lead ?? "We reply by email."}</p>
              <InquiryForm source="page" pagePath={props.pagePath} idPrefix={s.idPrefix} submitLabel={s.submitLabel} notesLabel={s.notesLabel} notesHint={s.notesHint} />
            </div>
          </div>
        )}
      </Match>

      <Match when={props.section.kind === "collection" && props.section} keyed>
        {(s) => <CollectionSection section={s} />}
      </Match>
    </Switch>
  );
}

/** Renders one entry of content/pages.ts. */
export function ContentPage(props: { page: SitePage }): JSX.Element {
  const crumbs = (): Crumb[] => [...(props.page.parent ? [{ label: props.page.parent.label, href: props.page.parent.href }] : []), { label: props.page.navLabel }];
  return (
    <>
      <Seo title={props.page.title} description={props.page.description} path={props.page.path} noindex={props.page.state !== "live"} />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={crumbs()} currentPath={props.page.path} />
        <PageHeader eyebrow={props.page.eyebrow} title={props.page.headline} lead={props.page.lead} />
        <Show when={props.page.state !== "live" && props.page.status}>
          {(status) => <StateNote label={stateLabel[props.page.state as "planned" | "empty"]} title={status().title} body={status().body} />}
        </Show>
      </section>
      <div class="shell mt-14 grid gap-14">
        <For each={props.page.sections}>{(section) => <SectionView section={section} pagePath={props.page.path} />}</For>
      </div>
      <Show when={props.page.cta !== false}>
        <CtaBand title={props.page.cta ? props.page.cta.title : undefined} body={props.page.cta ? props.page.cta.body : undefined} />
      </Show>
    </>
  );
}
