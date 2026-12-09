import { createEffect, createSignal, Match, onCleanup, Show, Switch, type JSX } from "solid-js";
import { closeConsentBanner, consent, consentFromGpc, consentImplied, consentPolicy, gpcActive, isBannerOpen, saveConsent } from "~/lib/consent";

/**
 * Consent banner (FR-WEB-015). A non-modal region at the foot of the page: it does
 * not trap focus or block reading, and refusing takes the same single click as
 * accepting. What it says depends on the regime the server chose for this visitor:
 *
 *   opt_in            a question. Everything optional is off until answered.
 *   opt_out, notice   a notice. Analytics is already on, and one click turns it off.
 *
 * With a Global Privacy Control signal, switching anything on needs a second,
 * explicit tick, so the signal is never overridden by accident.
 */
export function ConsentBanner(): JSX.Element {
  const [analytics, setAnalytics] = createSignal(false);
  const [marketing, setMarketing] = createSignal(false);
  const [detail, setDetail] = createSignal(false);
  const [override, setOverride] = createSignal(false);
  const [overrideError, setOverrideError] = createSignal(false);
  let overrideEl: HTMLInputElement | undefined;

  // Each time the banner opens, show the choices currently in force.
  createEffect(() => {
    if (!isBannerOpen()) return;
    const current = consent();
    setAnalytics(current?.analytics ?? false);
    setMarketing(current?.marketing ?? false);
    setDetail(current !== null && !consentImplied());
    setOverride(false);
    setOverrideError(false);
  });

  // The banner is fixed over the foot of the page. Reserve its height as scroll padding
  // so that an element taking keyboard focus is never left hidden underneath it.
  let sizeObserver: ResizeObserver | undefined;
  onCleanup(() => sizeObserver?.disconnect());
  createEffect(() => {
    const root = document.documentElement;
    sizeObserver?.disconnect();
    if (!isBannerOpen()) {
      root.style.scrollPaddingBottom = "";
      root.style.removeProperty("--consent-banner-height");
      return;
    }
    queueMicrotask(() => {
      const el = document.getElementById("consent-banner");
      if (!el) return;
      const apply = (): void => {
        const height = Math.ceil(el.getBoundingClientRect().height);
        root.style.scrollPaddingBottom = `${height + 16}px`;
        // The footer pads itself by this much, so the last links on the page can scroll clear.
        root.style.setProperty("--consent-banner-height", `${height}px`);
      };
      apply();
      sizeObserver = new ResizeObserver(apply);
      sizeObserver.observe(el);
    });
  });

  const needsOverride = (): boolean => gpcActive() && (analytics() || marketing());

  function saveDetail(): void {
    if (needsOverride() && !override()) {
      setOverrideError(true);
      overrideEl?.focus();
      return;
    }
    saveConsent({ analytics: analytics(), marketing: marketing() });
  }

  const rejectAll = (): void => saveConsent({ analytics: false, marketing: false });

  return (
    <Show when={isBannerOpen()}>
      <section
        id="consent-banner"
        aria-labelledby="consent-title"
        data-policy={consentPolicy()}
        class="no-print fixed inset-x-0 bottom-0 z-50 border-t border-ink-300 bg-surface shadow-overlay"
      >
        <div class="shell max-h-[85dvh] overflow-y-auto py-5">
          <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-10">
            <div class="max-w-2xl">
              <h2 id="consent-title" class="text-base font-semibold text-ink-950">
                Your privacy choices
              </h2>
              <p class="mt-1.5 text-sm leading-relaxed text-ink-700">
                <Switch>
                  <Match when={consentImplied()}>
                    The site works without any optional storage. We count page views and tool usage, first-party only, to learn what is useful. In your
                    region that counting is on unless you turn it off, which takes one click here or in the footer of any page.
                  </Match>
                  <Match when={true}>
                    The site works without any optional storage. With your permission we count page views and tool usage to learn what is useful. Nothing
                    optional runs until you say yes.
                  </Match>
                </Switch>{" "}
                Details are in the{" "}
                <a href="/cookies" class="link">
                  cookie policy
                </a>
                .
              </p>
              <Show when={consentPolicy() === "opt_out"}>
                <p class="mt-2 text-sm leading-relaxed text-ink-700">
                  We do not sell personal information. Turning everything off here also records a "do not sell or share" request.
                </p>
              </Show>
              <Show when={gpcActive()}>
                <p class="mt-2 text-sm text-ink-700">
                  Your browser sends a Global Privacy Control signal
                  <Show when={consentFromGpc()} fallback=".">
                    , so everything optional is switched off.
                  </Show>{" "}
                  Switching anything on here overrides that signal for this site, and we ask you to confirm it.
                </p>
              </Show>

              <Show when={detail()}>
                <fieldset class="mt-4 space-y-3">
                  <legend class="sr-only">Optional categories</legend>
                  <div class="flex items-start gap-3">
                    <input type="checkbox" id="consent-necessary" class="mt-0.5 size-6 shrink-0 accent-teal-700" checked disabled />
                    <label for="consent-necessary" class="text-sm text-ink-800">
                      <span class="font-semibold">Necessary.</span> Remembers these choices and keeps forms working. Always on.
                    </label>
                  </div>
                  <div class="flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="consent-analytics"
                      class="mt-0.5 size-6 shrink-0 cursor-pointer accent-teal-700"
                      checked={analytics()}
                      onChange={(e) => setAnalytics(e.currentTarget.checked)}
                    />
                    <label for="consent-analytics" class="text-sm text-ink-800">
                      <span class="font-semibold">Analytics.</span> First-party counts of page views and tool usage, and which wording of a page you saw. No
                      third-party trackers.
                    </label>
                  </div>
                  <div class="flex items-start gap-3">
                    <input
                      type="checkbox"
                      id="consent-marketing"
                      class="mt-0.5 size-6 shrink-0 cursor-pointer accent-teal-700"
                      checked={marketing()}
                      onChange={(e) => setMarketing(e.currentTarget.checked)}
                    />
                    <label for="consent-marketing" class="text-sm text-ink-800">
                      <span class="font-semibold">Marketing.</span> Lets us measure which campaigns bring visitors. No marketing scripts are loaded today.
                    </label>
                  </div>
                  <Show when={needsOverride()}>
                    <div class="rounded-md border border-high/40 bg-high-tint px-3 py-3">
                      <div class="flex items-start gap-3">
                        <input
                          ref={overrideEl}
                          type="checkbox"
                          id="consent-gpc-override"
                          class="mt-0.5 size-6 shrink-0 cursor-pointer accent-teal-700"
                          checked={override()}
                          aria-invalid={overrideError() ? "true" : undefined}
                          aria-describedby={overrideError() ? "consent-gpc-override-error" : undefined}
                          onChange={(e) => {
                            setOverride(e.currentTarget.checked);
                            if (e.currentTarget.checked) setOverrideError(false);
                          }}
                        />
                        <label for="consent-gpc-override" class="text-sm text-ink-950">
                          <span class="font-semibold">Override my Global Privacy Control signal on this site.</span> My browser asks sites not to do this. I
                          want to allow the categories ticked above anyway.
                        </label>
                      </div>
                      <div role="alert">
                        <Show when={overrideError()}>
                          <p id="consent-gpc-override-error" class="field-error">
                            Tick this box to confirm, or untick the categories above.
                          </p>
                        </Show>
                      </div>
                    </div>
                  </Show>
                </fieldset>
              </Show>
            </div>

            <div class="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:max-w-xs lg:justify-end [&>:nth-child(3)]:col-span-2">
              <Switch>
                <Match when={detail()}>
                  <button type="button" class="btn btn-ink" onClick={saveDetail}>
                    Save choices
                  </button>
                  <button type="button" class="btn btn-ink" onClick={rejectAll}>
                    Reject all
                  </button>
                  <Show when={consent() !== null}>
                    <button type="button" class="btn btn-ghost" onClick={closeConsentBanner}>
                      Close
                    </button>
                  </Show>
                </Match>
                <Match when={consentImplied()}>
                  <button type="button" class="btn btn-ink" onClick={() => saveConsent({ analytics: true, marketing: false })}>
                    Keep it on
                  </button>
                  <button type="button" class="btn btn-ink" onClick={rejectAll}>
                    Turn it off
                  </button>
                  <button type="button" class="btn btn-ghost" onClick={() => setDetail(true)}>
                    Choose
                  </button>
                </Match>
                <Match when={true}>
                  <button type="button" class="btn btn-ink" onClick={() => saveConsent({ analytics: true, marketing: true })}>
                    Accept all
                  </button>
                  <button type="button" class="btn btn-ink" onClick={rejectAll}>
                    Reject all
                  </button>
                  <button type="button" class="btn btn-ghost" onClick={() => setDetail(true)}>
                    Choose
                  </button>
                </Match>
              </Switch>
            </div>
          </div>
        </div>
      </section>
    </Show>
  );
}
