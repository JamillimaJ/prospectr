import { useParams } from "@solidjs/router";
import { For, Show, type JSX } from "solid-js";
import { PageHeader, Tick } from "~/components/Blocks";
import { FixtureNote } from "~/components/ContentPage";
import { NotFound } from "~/components/NotFound";
import { Breadcrumbs, Seo } from "~/components/Seo";
import { findCareerRole } from "~/content/collections";

function TickList(props: { heading: string; items: readonly string[] }): JSX.Element {
  return (
    <div>
      <h2 class="text-2xl font-semibold text-ink-950">{props.heading}</h2>
      <ul class="mt-5 grid gap-2.5">
        <For each={props.items}>
          {(item) => (
            <li class="flex gap-3 text-ink-900">
              <Tick />
              {item}
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}

/** Role template. No role is open, so every slug except the development fixture is a 404. */
export default function CareerRolePage(): JSX.Element {
  const params = useParams<{ role: string }>();
  const role = () => findCareerRole(params.role);

  return (
    <Show when={role()} keyed fallback={<NotFound path={`/careers/${params.role}`} />}>
      {(r) => {
        const path = `/careers/${r.slug}`;
        return (
          <>
            <Seo title={r.title} description={r.summary} path={path} noindex={r.fixture} />
            <section class="shell pt-10 sm:pt-14">
              <Breadcrumbs items={[{ label: "Careers", href: "/careers" }, { label: r.title }]} currentPath={path} />
              <Show when={r.fixture}>
                <FixtureNote />
              </Show>
              <PageHeader eyebrow="Careers / Open role" title={r.title} lead={r.summary} />
              <dl class="mt-8 grid max-w-xl grid-cols-2 gap-px overflow-hidden rounded-md border border-ink-200 bg-ink-200">
                <div class="bg-surface px-4 py-3">
                  <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Location</dt>
                  <dd class="mt-1 font-medium text-ink-950">{r.location}</dd>
                </div>
                <div class="bg-surface px-4 py-3">
                  <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Type</dt>
                  <dd class="mt-1 font-medium text-ink-950">{r.type}</dd>
                </div>
              </dl>
            </section>
            <section class="shell mt-14 grid max-w-none gap-12">
              <div class="grid max-w-3xl gap-12">
                <TickList heading="What you would do" items={r.responsibilities} />
                <TickList heading="What we are looking for" items={r.requirements} />
                <div>
                  <h2 class="text-2xl font-semibold text-ink-950">How to apply</h2>
                  <p class="mt-3 leading-relaxed text-ink-800">{r.howToApply}</p>
                  <p class="mt-6">
                    <a href="/careers" class="link">
                      All open roles
                    </a>
                  </p>
                </div>
              </div>
            </section>
          </>
        );
      }}
    </Show>
  );
}
