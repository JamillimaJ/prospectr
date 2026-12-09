import { useParams } from "@solidjs/router";
import { For, Show, type JSX } from "solid-js";
import { CtaBand } from "~/components/Blocks";
import { FixtureNote } from "~/components/ContentPage";
import { NotFound } from "~/components/NotFound";
import { absoluteUrl, Breadcrumbs, JsonLd, Seo } from "~/components/Seo";
import { findPost } from "~/content/collections";
import { company } from "~/content/company";

/** Article template. The collection is empty today, so every slug except the development fixture is a 404. */
export default function BlogPost(): JSX.Element {
  const params = useParams<{ slug: string }>();
  const post = () => findPost(params.slug);

  return (
    <Show when={post()} keyed fallback={<NotFound path={`/blog/${params.slug}`} />}>
      {(p) => {
        const path = `/blog/${p.slug}`;
        return (
          <>
            <Seo title={p.title} description={p.summary} path={path} noindex={p.fixture} />
            <Show when={!p.fixture}>
              <JsonLd
                data={{
                  "@context": "https://schema.org",
                  "@type": "Article",
                  headline: p.title,
                  description: p.summary,
                  datePublished: p.publishedOn,
                  url: absoluteUrl(path),
                  publisher: { "@type": "Organization", name: company.brand, url: absoluteUrl("/") },
                  ...(p.author ? { author: { "@type": "Person", name: p.author } } : {}),
                }}
              />
            </Show>
            <article class="shell pt-10 sm:pt-14">
              <Breadcrumbs items={[{ label: "Blog", href: "/blog" }, { label: p.title }]} currentPath={path} />
              <Show when={p.fixture}>
                <FixtureNote />
              </Show>
              <p class="eyebrow">Blog</p>
              <h1 class="mt-3 max-w-3xl text-4xl font-semibold text-ink-950 sm:text-5xl">{p.title}</h1>
              <p class="mt-4 text-sm text-ink-600">
                <time datetime={p.publishedOn} class="num">
                  {p.publishedOn}
                </time>
                <Show when={p.author}>
                  <span> / {p.author}</span>
                </Show>
              </p>
              <p class="mt-6 max-w-3xl text-lg leading-relaxed text-ink-700">{p.summary}</p>
              <div class="prose-doc mt-8">
                <For each={p.body}>
                  {(block) => (
                    <>
                      <Show when={block.heading}>
                        <h2>{block.heading}</h2>
                      </Show>
                      <For each={block.paragraphs}>{(text) => <p>{text}</p>}</For>
                    </>
                  )}
                </For>
              </div>
              <p class="mt-10">
                <a href="/blog" class="link">
                  All articles
                </a>
              </p>
            </article>
            <CtaBand />
          </>
        );
      }}
    </Show>
  );
}
