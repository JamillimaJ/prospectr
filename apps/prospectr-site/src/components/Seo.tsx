import { Link, Meta, Title } from "@solidjs/meta";
import { For, Show, type JSX } from "solid-js";
import { company } from "~/content/company";
import { defaultLocale, localisedPath, locales } from "~/content/locales";

export function absoluteUrl(path: string): string {
  return company.siteUrl + (path === "/" ? "/" : path.replace(/\/+$/, ""));
}

interface SeoProps {
  /** Page title without the brand suffix. */
  title: string;
  description: string;
  /** Canonical path starting with "/", without query string. */
  path: string;
  /** Keep the page out of search indexes (utility and confirmation pages). */
  noindex?: boolean;
  /** Use the title exactly as given, with no brand suffix. */
  bareTitle?: boolean;
}

/** Title, description, canonical, hreflang alternates, robots and Open Graph tags for one page. */
export function Seo(props: SeoProps): JSX.Element {
  const fullTitle = () => (props.bareTitle ? props.title : `${props.title} | ${company.brand}`);
  const url = () => absoluteUrl(props.path);
  return (
    <>
      <Title>{fullTitle()}</Title>
      <Meta name="description" content={props.description} />
      <Link rel="canonical" href={url()} />
      <Show
        when={props.noindex}
        fallback={
          /* One alternate per published locale plus x-default. Pages kept out of the index declare none. */
          <>
            <For each={locales}>{(locale) => <Link rel="alternate" hreflang={locale.lang} href={absoluteUrl(localisedPath(props.path, locale))} />}</For>
            <Link rel="alternate" hreflang="x-default" href={absoluteUrl(localisedPath(props.path, defaultLocale))} />
          </>
        }
      >
        <Meta name="robots" content="noindex, follow" />
      </Show>
      <Meta property="og:type" content="website" />
      <Meta property="og:site_name" content={company.brand} />
      <Meta property="og:title" content={fullTitle()} />
      <Meta property="og:description" content={props.description} />
      <Meta property="og:url" content={url()} />
      <Meta property="og:image" content={absoluteUrl("/og.png")} />
      <Meta property="og:image:width" content="1200" />
      <Meta property="og:image:height" content="630" />
      <Meta property="og:image:alt" content={`${company.brand}: website audits and rebuilds for small businesses`} />
      <Meta name="twitter:card" content="summary_large_image" />
    </>
  );
}

/** A JSON-LD block. `<` is escaped so content can never close the script element. */
export function JsonLd(props: { data: Record<string, unknown> }): JSX.Element {
  return <script type="application/ld+json" innerHTML={JSON.stringify(props.data).replace(/</g, "\\u003c")} />;
}

export interface Crumb {
  label: string;
  /** Omit on the current page. */
  href?: string;
}

/** Visible breadcrumb trail plus the matching BreadcrumbList markup. */
export function Breadcrumbs(props: { items: Crumb[]; currentPath: string }): JSX.Element {
  const all = (): Crumb[] => [{ label: "Home", href: "/" }, ...props.items];
  return (
    <>
      <nav aria-label="Breadcrumb" class="mb-6">
        <ol class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-600">
          <For each={all()}>
            {(crumb, i) => (
              <li class="flex items-center gap-2">
                <Show when={i() > 0}>
                  <span aria-hidden="true" class="text-ink-400">
                    /
                  </span>
                </Show>
                <Show when={crumb.href} fallback={<span aria-current="page" class="text-ink-900">{crumb.label}</span>}>
                  <a href={crumb.href} class="inline-flex min-h-6 items-center hover:text-ink-900 hover:underline underline-offset-3">
                    {crumb.label}
                  </a>
                </Show>
              </li>
            )}
          </For>
        </ol>
      </nav>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: all().map((crumb, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: crumb.label,
            item: absoluteUrl(crumb.href ?? props.currentPath),
          })),
        }}
      />
    </>
  );
}
