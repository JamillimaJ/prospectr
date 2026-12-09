import { HttpStatusCode } from "@solidjs/start";
import { Show, type JSX } from "solid-js";
import { Seo } from "./Seo";

/**
 * 500 body. Rendered by the /500 route (status 200, so a CDN can serve it as a
 * static error page) and by the app's error boundary with `asError`, which sets
 * the real 500 status. `onRetry` shows a button that re-runs the failed render.
 */
export function ServerError(props: { asError?: boolean; onRetry?: () => void }): JSX.Element {
  return (
    <>
      <Show when={props.asError}>
        <HttpStatusCode code={500} />
      </Show>
      <Seo title="Something went wrong" description="The page could not be shown because of a fault on our side." path="/500" noindex />
      <section class="shell py-20 sm:py-28">
        <p class="num text-sm font-medium text-critical">500</p>
        <h1 class="mt-3 text-4xl font-semibold text-ink-950 sm:text-5xl">Something broke on our side.</h1>
        <p class="mt-5 max-w-xl text-lg text-ink-700">
          The page could not be shown. This is our fault, not yours, and nothing you entered has been lost by trying again. If it keeps happening, please tell us
          which page you were on.
        </p>
        <div class="mt-8 flex flex-col gap-2 sm:flex-row">
          <Show when={props.onRetry}>
            <button type="button" class="btn btn-primary" onClick={() => props.onRetry?.()}>
              Try again
            </button>
          </Show>
          <a href="/" class="btn" classList={{ "btn-primary": !props.onRetry, "btn-ghost": Boolean(props.onRetry) }}>
            Go to the home page
          </a>
          <a href="/contact" class="btn btn-ghost">
            Contact us
          </a>
        </div>
      </section>
    </>
  );
}
