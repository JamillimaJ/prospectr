import { Show, type JSX } from "solid-js";
import { company, isPlaceholder } from "~/content/company";
import { Breadcrumbs, Seo } from "./Seo";

interface LegalPageProps {
  title: string;
  description: string;
  path: string;
  eyebrow?: string;
  children: JSX.Element;
}

/** Shell for the legal and trust pages: draft notice first, then the document. */
export function LegalPage(props: LegalPageProps): JSX.Element {
  return (
    <>
      <Seo title={props.title} description={props.description} path={props.path} noindex={company.legalDraft} />
      <article class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: props.title }]} currentPath={props.path} />
        <Show when={company.legalDraft}>
          <div class="mb-8 max-w-3xl rounded-md border-2 border-high bg-high-tint px-4 py-3 text-high" role="note">
            <p class="font-semibold">Draft pending legal review.</p>
            <p class="mt-1 text-sm">
              This page has not been reviewed by a lawyer and is not yet a binding statement. Details in square brackets are still to be supplied.
            </p>
          </div>
        </Show>
        <p class="eyebrow">{props.eyebrow ?? "Legal"}</p>
        <h1 class="mt-3 text-4xl font-semibold text-ink-950 sm:text-5xl">{props.title}</h1>
        <p class="mt-4 text-sm text-ink-600">
          Last reviewed: <Show when={!isPlaceholder(company.legalReviewedOn)} fallback="not yet reviewed">{company.legalReviewedOn}</Show>
        </p>
        <div class="prose-doc mt-8">{props.children}</div>
      </article>
    </>
  );
}

/** A company detail in running legal text. Placeholders read as "[legal entity name]" rather than as fact. */
export function Detail(props: { value: string; what: string }): JSX.Element {
  return (
    <Show when={!isPlaceholder(props.value)} fallback={<span class="rounded-sm bg-high-tint px-1 font-mono text-[0.875em] text-high">[{props.what}]</span>}>
      {props.value}
    </Show>
  );
}
