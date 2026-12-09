import { useLocation } from "@solidjs/router";
import { HttpStatusCode } from "@solidjs/start";
import { onMount, sharedConfig, type JSX } from "solid-js";
import { getRequestEvent, isServer } from "solid-js/web";
import { publicApi } from "~/lib/api";
import { Seo } from "./Seo";

const REPORT_PATH_MAX = 300;

/**
 * 404 monitoring (FR-WEB-012). The server render reports the miss itself, so bots and
 * visitors without JavaScript are counted too. The browser only reports a miss it
 * reached by client-side navigation, which the server never saw.
 */
function reportMiss(): void {
  if (isServer) {
    const event = getRequestEvent();
    if (!event) return;
    const url = new URL(event.request.url);
    // Loaded on demand so the API client for the server never reaches the browser bundle.
    void import("~/lib/server/backend").then((m) => m.reportNotFound(url.pathname, event.request.headers.get("referer"), event.clientAddress));
    return;
  }
  // Hydrating a page the server already rendered and reported: nothing more to do.
  if (sharedConfig.context) return;
  // The router renders the new page before it changes the address bar, so the router's own
  // location is the missing page and the address bar still shows the page that linked to it.
  const path = useLocation().pathname;
  onMount(() => {
    if (path.length > REPORT_PATH_MAX) return;
    const from = window.location.pathname === path ? document.referrer : window.location.origin + window.location.pathname;
    void publicApi.reportNotFound(path, from ? from.slice(0, REPORT_PATH_MAX) : undefined).catch(() => undefined);
  });
}

/** 404 body. Also rendered by detail routes when a slug matches nothing, so the status is a real 404. */
export function NotFound(props: { path?: string }): JSX.Element {
  reportMiss();
  return (
    <>
      <HttpStatusCode code={404} />
      <Seo title="Page not found" description="That page does not exist." path={props.path ?? "/404"} noindex />
      <section class="shell py-20 sm:py-28">
        <p class="num text-sm font-medium text-teal-800">404</p>
        <h1 class="mt-3 text-4xl font-semibold text-ink-950 sm:text-5xl">That page is not here.</h1>
        <p class="mt-5 max-w-xl text-lg text-ink-700">
          The address may be mistyped, or the page has moved. A broken link is exactly what our check looks for, so if a link on this site sent you here,
          please tell us.
        </p>
        <div class="mt-8 flex flex-col gap-2 sm:flex-row">
          <a href="/" class="btn btn-primary">
            Go to the home page
          </a>
          <a href="/free-audit" class="btn btn-ghost">
            Check a website
          </a>
          <a href="/contact" class="btn btn-ghost">
            Contact us
          </a>
        </div>
      </section>
    </>
  );
}
