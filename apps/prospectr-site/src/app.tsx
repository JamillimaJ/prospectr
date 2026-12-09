import { MetaProvider } from "@solidjs/meta";
import { Router, useLocation, type RouteSectionProps } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { createEffect, createSignal, ErrorBoundary, on, onMount, Show, Suspense, type JSX } from "solid-js";
import "@fontsource-variable/inter";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/jetbrains-mono";
import "./app.css";
import { ConsentBanner } from "~/components/ConsentBanner";
import { Footer } from "~/components/Footer";
import { Header } from "~/components/Header";
import { ServerError } from "~/components/ServerError";
import { track } from "~/lib/analytics";
import { captureAttribution } from "~/lib/attribution";
import { analyticsAllowed, initConsent } from "~/lib/consent";
import { markHydrated } from "~/lib/experiments";
import { isPrintView } from "~/lib/print";

function Layout(props: RouteSectionProps): JSX.Element {
  const location = useLocation();
  const [announcement, setAnnouncement] = createSignal("");
  let mainEl: HTMLElement | undefined;

  // A report rendered for the PDF service: the page alone, with no site chrome,
  // no consent banner and no measurement.
  const bare = (): boolean => isPrintView(location.pathname, location.search);

  onMount(() => {
    markHydrated();
    if (bare()) return;
    captureAttribution();
    initConsent();
  });

  // After a client-side navigation: move focus to the new page and announce its title,
  // which is what a full page load would have done for keyboard and screen reader users.
  createEffect(
    on(
      () => location.pathname,
      () => {
        mainEl?.focus({ preventScroll: true });
        queueMicrotask(() => setAnnouncement(document.title));
      },
      { defer: true },
    ),
  );

  // One page_view per page, and one for the current page at the moment analytics is allowed.
  createEffect(() => {
    const path = location.pathname;
    if (analyticsAllowed() && !bare()) track("page_view", { path });
  });

  return (
    <Show
      when={!bare()}
      fallback={
        <main id="main">
          <Suspense>{props.children}</Suspense>
        </main>
      }
    >
      <a
        href="#main"
        // The router handles in-page links itself, which scrolls but leaves focus behind. Move it by hand.
        onClick={() => mainEl?.focus()}
        class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-ink-900 focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      <Header />
      <main id="main" ref={mainEl} tabindex="-1">
        <noscript>
          <p class="shell py-3 text-sm text-ink-800">
            The website check, the calculator and the forms on this site need JavaScript. Everything else reads fine without it.
          </p>
        </noscript>
        {/* A page that throws while rendering shows the 500 page, inside the normal header and footer. */}
        <ErrorBoundary fallback={(_, reset) => <ServerError asError onRetry={reset} />}>
          <Suspense>{props.children}</Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <ConsentBanner />
      <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement()}
      </div>
    </Show>
  );
}

export default function App(): JSX.Element {
  return (
    <MetaProvider>
      <Router root={Layout}>
        <FileRoutes />
      </Router>
    </MetaProvider>
  );
}
