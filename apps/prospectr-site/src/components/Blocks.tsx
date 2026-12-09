import { Show, type JSX } from "solid-js";
import { track } from "~/lib/analytics";

/** Top of an inner page: mono eyebrow, headline, lead paragraph. */
export function PageHeader(props: { eyebrow: string; title: string; lead?: string; children?: JSX.Element }): JSX.Element {
  return (
    <div class="max-w-3xl">
      <p class="eyebrow">{props.eyebrow}</p>
      <h1 class="mt-3 text-4xl font-semibold text-ink-950 sm:text-5xl">{props.title}</h1>
      <Show when={props.lead}>
        <p class="mt-5 text-lg leading-relaxed text-ink-700">{props.lead}</p>
      </Show>
      {props.children}
    </div>
  );
}

export function SectionHeading(props: { eyebrow?: string; title: string; lead?: string; id?: string }): JSX.Element {
  return (
    <div class="max-w-2xl">
      <Show when={props.eyebrow}>
        <p class="eyebrow">{props.eyebrow}</p>
      </Show>
      <h2 id={props.id} class="mt-2 text-3xl font-semibold text-ink-950 sm:text-4xl">
        {props.title}
      </h2>
      <Show when={props.lead}>
        <p class="mt-4 text-lg leading-relaxed text-ink-700">{props.lead}</p>
      </Show>
    </div>
  );
}

/**
 * Hero-sized address box. It is a plain GET form, so it reaches the check page
 * with ?url= even before scripts load.
 */
export function UrlCheckForm(props: { id: string; onDark?: boolean }): JSX.Element {
  return (
    <form action="/free-audit" method="get" class="w-full" onSubmit={() => track("cta_clicked")}>
      <label for={props.id} class={`field-label ${props.onDark ? "!text-white" : ""}`}>
        Your website address
      </label>
      <div class="flex flex-col gap-2 sm:flex-row">
        <input
          id={props.id}
          name="url"
          type="text"
          inputmode="url"
          autocomplete="url"
          autocapitalize="none"
          spellcheck={false}
          required
          placeholder="yourbusiness.com"
          class="field-input num min-w-0 flex-1 !min-h-12"
        />
        <button type="submit" class="btn btn-primary !min-h-12 shrink-0 px-6">
          Check my website
        </button>
      </div>
    </form>
  );
}

/** Closing band that sends the visitor to the free check. */
export function CtaBand(props: { title?: string; body?: string }): JSX.Element {
  return (
    <section class="shell mt-24" aria-labelledby="cta-band-title">
      <div class="rounded-xl bg-ink-900 px-6 py-10 sm:px-10 sm:py-12 lg:flex lg:items-end lg:justify-between lg:gap-12">
        <div class="max-w-xl">
          <h2 id="cta-band-title" class="text-3xl font-semibold text-white">
            {props.title ?? "See what the check finds on your site."}
          </h2>
          <p class="mt-3 text-base leading-relaxed text-ink-200">
            {props.body ?? "Free, and usually done in 5 to 15 seconds. You see the score and the two most severe findings before we ask for anything."}
          </p>
        </div>
        <div class="mt-6 w-full max-w-md lg:mt-0">
          <UrlCheckForm id="cta-band-url" onDark />
        </div>
      </div>
    </section>
  );
}

/** A tick used in "what you get" lists. Decorative; the list item carries the meaning. */
export function Tick(): JSX.Element {
  return (
    <svg viewBox="0 0 20 20" class="mt-1 size-4 shrink-0 text-teal-700" fill="none" aria-hidden="true">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}
