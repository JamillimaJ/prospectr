import { useParams } from "@solidjs/router";
import { For, Show, type JSX } from "solid-js";
import { CtaBand, PageHeader } from "~/components/Blocks";
import { FixtureNote } from "~/components/ContentPage";
import { NotFound } from "~/components/NotFound";
import { Breadcrumbs, Seo } from "~/components/Seo";
import { findCaseStudy } from "~/content/collections";

function Block(props: { heading: string; paragraphs: readonly string[] }): JSX.Element {
  return (
    <div>
      <h2 class="text-2xl font-semibold text-ink-950">{props.heading}</h2>
      <div class="mt-3 grid gap-4 text-ink-800">
        <For each={props.paragraphs}>{(text) => <p class="leading-relaxed">{text}</p>}</For>
      </div>
    </div>
  );
}

/** Case study template. No case study is published, so every slug except the development fixture is a 404. */
export default function CaseStudyPage(): JSX.Element {
  const params = useParams<{ slug: string }>();
  const study = () => findCaseStudy(params.slug);

  return (
    <Show when={study()} keyed fallback={<NotFound path={`/work/${params.slug}`} />}>
      {(c) => {
        const path = `/work/${c.slug}`;
        return (
          <>
            <Seo title={`${c.client}: case study`} description={c.summary} path={path} noindex={c.fixture} />
            <section class="shell pt-10 sm:pt-14">
              <Breadcrumbs items={[{ label: "Our work", href: "/work" }, { label: c.client }]} currentPath={path} />
              <Show when={c.fixture}>
                <FixtureNote />
              </Show>
              <PageHeader eyebrow={`Case study / ${c.industry}`} title={c.client} lead={c.summary} />
            </section>
            <section class="shell mt-14 grid gap-12 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
              <div class="grid content-start gap-12">
                <Block heading="Where it started" paragraphs={c.problem} />
                <Block heading="What we did" paragraphs={c.work} />
                <Block heading="What changed" paragraphs={c.outcome} />
              </div>
              <aside aria-labelledby="case-figures-title" class="lg:sticky lg:top-24 lg:self-start">
                <div class="card p-5 sm:p-6">
                  <h2 id="case-figures-title" class="text-xl font-semibold text-ink-950">
                    Figures and their sources
                  </h2>
                  <dl class="mt-4 divide-y divide-ink-200 border-y border-ink-200">
                    <For each={c.figures}>
                      {(figure) => (
                        <div class="py-3.5">
                          <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">{figure.label}</dt>
                          <dd class="num mt-1 text-xl font-semibold text-ink-950">{figure.value}</dd>
                          <dd class="mt-1 text-sm text-ink-700">Source: {figure.source}</dd>
                        </div>
                      )}
                    </For>
                  </dl>
                  <Show when={!c.fixture}>
                    <p class="mt-4 text-sm text-ink-700">Published with the client's written permission.</p>
                  </Show>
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
