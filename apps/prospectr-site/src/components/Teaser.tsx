import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, For, Match, onCleanup, onMount, Show, Switch, type JSX } from "solid-js";
import { categoryLabels, severityLabels, severityOrder, severityWeights, stepLabels, stepOrder, type Severity } from "~/content/audit";
import { track } from "~/lib/analytics";
import { ApiError, publicApi, rateLimitMessage, type RevenueLeak, type TeaserFlaw, type TeaserNiche, type TeaserView } from "~/lib/api";
import { getAttribution } from "~/lib/attribution";
import { trackConversion } from "~/lib/experiments";
import { displayUrl, formatMs, looksLikeEmail } from "~/lib/format";
import { createFormToken, submitWithFormToken, type FormTokenSource } from "~/lib/formToken";
import { locale } from "~/content/pricing";
import { scoreBand, ScoreDial, SeverityBadge } from "./Audit";
import { Checkbox, Honeypot, Spinner, TextField } from "./Field";

/*
 * The free website check (FR-WEB-005).
 *
 *   idle -> starting -> running -> completed -> (unlock) -> completed, unlocked
 *                 \-> idle with a field error (422), a rate-limit wait (429) or a retryable error
 *           running -> failed   the audit itself could not finish
 *           running -> lost     polling kept failing, or ran past the time limit
 *           running -> expired  the token is unknown (404)
 *
 * Progress arrives over a server-sent event stream. If the stream cannot be opened,
 * breaks, or the browser has no EventSource, the same view is polled once a second
 * instead, so the visitor sees the same thing either way.
 *
 * The token lives in the address bar (?t=), so a refresh or a shared link resumes
 * the same check instead of spending another of the visitor's hourly attempts.
 */

type Phase = "idle" | "starting" | "running" | "completed" | "failed" | "lost" | "expired";

/** Trades the check has an extra rule pack for. The value is what the API expects. */
const nicheOptions: { value: TeaserNiche; label: string }[] = [
  { value: "dental", label: "Dental clinic" },
  { value: "home_services", label: "Plumbing, HVAC or other home services" },
  { value: "gym", label: "Gym or fitness studio" },
  { value: "retail", label: "Retail shop" },
  { value: "other", label: "Something else" },
];

function isNiche(value: string | undefined): value is TeaserNiche {
  return nicheOptions.some((o) => o.value === value);
}

const POLL_MS = 1000;
const MAX_CONSECUTIVE_FAILURES = 5;
const GIVE_UP_AFTER_MS = 120_000;
const SLOW_AFTER_S = 30;

function countdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function failureText(error: unknown): string {
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && "message" in error && typeof (error as { message: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return "The site did not respond in a way we could test.";
}

export function Teaser(): JSX.Element {
  const [params, setParams] = useSearchParams<{ t?: string; url?: string; niche?: string }>();

  const [phase, setPhase] = createSignal<Phase>("idle");
  const [view, setView] = createSignal<TeaserView | null>(null);
  const [url, setUrl] = createSignal("");
  const [niche, setNiche] = createSignal<TeaserNiche | "">(isNiche(params.niche) ? params.niche : "");
  const tokens = createFormToken();
  const [honeypot, setHoneypot] = createSignal("");
  const [urlError, setUrlError] = createSignal("");
  const [formError, setFormError] = createSignal("");
  const [waitSeconds, setWaitSeconds] = createSignal(0);
  const [elapsed, setElapsed] = createSignal(0);
  const [status, setStatus] = createSignal("");

  let token = "";
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let tickTimer: ReturnType<typeof setInterval> | undefined;
  let waitTimer: ReturnType<typeof setInterval> | undefined;
  let controller: AbortController | undefined;
  let stream: EventSource | undefined;
  let failures = 0;
  let startedAt = 0;
  let watchedLive = false;
  let disposed = false;
  let inputEl: HTMLInputElement | undefined;
  let resultHeading: HTMLHeadingElement | undefined;
  let problemHeading: HTMLHeadingElement | undefined;

  function closeStream(): void {
    stream?.close();
    stream = undefined;
  }

  function stopPolling(): void {
    clearTimeout(pollTimer);
    clearInterval(tickTimer);
    controller?.abort();
    closeStream();
  }

  onCleanup(() => {
    disposed = true;
    stopPolling();
    clearInterval(waitTimer);
  });

  function settle(next: Phase, message: string): void {
    stopPolling();
    setPhase(next);
    setStatus(message);
    // Bring keyboard and screen reader users to the outcome.
    queueMicrotask(() => (next === "completed" ? resultHeading : problemHeading)?.focus());
  }

  /** Show a view from either transport. Returns true once the check has finished, either way. */
  function apply(next: TeaserView): boolean {
    failures = 0;
    setView(next);
    if (next.status === "completed") {
      if (watchedLive) track("teaser_completed");
      settle("completed", `Check complete. Score ${next.score ?? 0} out of 100, ${next.total_flaws} ${next.total_flaws === 1 ? "finding" : "findings"}.`);
      return true;
    }
    if (next.status === "failed") {
      settle("failed", "The check could not be completed.");
      return true;
    }
    watchedLive = true;
    setPhase("running");
    const current = next.progress.find((p) => p.status === "running");
    setStatus(current ? `Running: ${stepLabels[current.step]?.title ?? current.step}.` : "Waiting for a free worker.");
    return false;
  }

  /**
   * Follow the check over server-sent events. Any trouble at all (no EventSource,
   * the stream refused, a dropped connection, the server's 90 second cut-off) hands
   * over to polling, which also works out whether the token is simply unknown.
   */
  function follow(): void {
    if (typeof EventSource === "undefined") {
      void poll();
      return;
    }
    const mine = new EventSource(publicApi.teaserStreamUrl(token));
    stream = mine;
    const handOver = (): void => {
      if (stream !== mine) return;
      closeStream();
      if (!disposed && phase() === "running") void poll();
    };
    mine.addEventListener("update", (event) => {
      if (stream !== mine || disposed) return;
      try {
        const parsed = JSON.parse((event as MessageEvent<string>).data) as TeaserView | { data: TeaserView };
        apply("data" in parsed ? parsed.data : parsed);
      } catch {
        handOver();
      }
    });
    // "end" says the check is over. One ordinary read confirms the final state.
    mine.addEventListener("end", handOver);
    mine.onerror = handOver;
  }

  async function poll(): Promise<void> {
    controller = new AbortController();
    let delay = POLL_MS;
    try {
      const next = await publicApi.getTeaser(token, controller.signal);
      if (disposed) return;
      if (apply(next)) return;
    } catch (err) {
      if (disposed || (err instanceof DOMException && err.name === "AbortError")) return;
      if (err instanceof ApiError && err.status === 404) {
        settle("expired", "This check is no longer available.");
        return;
      }
      if (err instanceof ApiError && err.isRateLimited) {
        // Back off for as long as the server asks, without counting it as a failure.
        delay = Math.max(2000, (err.retryAfterSeconds ?? 5) * 1000);
      } else {
        failures += 1;
        if (failures >= MAX_CONSECUTIVE_FAILURES) {
          settle("lost", "We lost contact with the check.");
          return;
        }
      }
    }
    if (Date.now() - startedAt > GIVE_UP_AFTER_MS) {
      settle("lost", "The check is taking much longer than it should.");
      return;
    }
    pollTimer = setTimeout(() => void poll(), delay);
  }

  function watch(nextToken: string): void {
    stopPolling();
    token = nextToken;
    failures = 0;
    startedAt = Date.now();
    setElapsed(0);
    setPhase("running");
    tickTimer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    follow();
  }

  function startWait(seconds: number): void {
    clearInterval(waitTimer);
    setWaitSeconds(Math.ceil(seconds));
    waitTimer = setInterval(() => {
      const left = waitSeconds() - 1;
      setWaitSeconds(Math.max(0, left));
      if (left <= 0) {
        clearInterval(waitTimer);
        setFormError("");
      }
    }, 1000);
  }

  async function start(raw: string): Promise<void> {
    const value = raw.trim();
    setFormError("");
    setUrlError("");
    if (!value) {
      setUrlError("Enter your website address, for example yourbusiness.com.");
      inputEl?.focus();
      return;
    }
    if (waitSeconds() > 0) return;

    setPhase("starting");
    setStatus("Starting the check.");
    try {
      const chosen = niche();
      const started = await submitWithFormToken(
        tokens,
        (formToken) => publicApi.startTeaser({ url: value, company_website: honeypot(), form_token: formToken, niche: chosen || undefined }),
        () => setStatus("That did not go through the first time. Trying once more."),
      );
      if (disposed) return;
      watchedLive = true;
      track("teaser_started");
      trackConversion("teaser_started");
      setView(null);
      setParams({ t: started.token, url: undefined, niche: undefined }, { replace: true });
      watch(started.token);
    } catch (err) {
      if (disposed) return;
      setPhase("idle");
      setStatus("");
      if (err instanceof ApiError && err.isRateLimited) {
        setFormError(rateLimitMessage(err.retryAfterSeconds));
        if (err.retryAfterSeconds && err.retryAfterSeconds > 0) startWait(err.retryAfterSeconds);
      } else if (err instanceof ApiError && err.isBotSuspected) {
        setFormError(err.message);
      } else if (err instanceof ApiError && err.status === 422) {
        setUrlError(err.fieldErrors.url ?? err.message);
        queueMicrotask(() => inputEl?.focus());
      } else if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError("Something went wrong starting the check. Please try again.");
      }
    }
  }

  function reset(): void {
    stopPolling();
    token = "";
    watchedLive = false;
    setView(null);
    setPhase("idle");
    setStatus("");
    setParams({ t: undefined, url: undefined, niche: undefined }, { replace: true });
    queueMicrotask(() => inputEl?.focus());
  }

  onMount(() => {
    if (params.t) {
      watch(params.t);
    } else if (params.url) {
      // Arrived from an address box elsewhere on the site.
      setUrl(params.url);
      void start(params.url);
    }
  });

  const steps = createMemo(() => {
    const reported = new Map((view()?.progress ?? []).map((p) => [p.step, p.status]));
    return stepOrder.map((step) => ({ step, status: reported.get(step) ?? "pending" }));
  });

  return (
    <div>
      <p class="sr-only" role="status" aria-live="polite">
        {status()}
      </p>

      <Switch>
        {/* ---- Address form ---- */}
        <Match when={phase() === "idle" || phase() === "starting"}>
          <form
            class="card p-5 sm:p-7"
            noValidate
            aria-busy={phase() === "starting"}
            onSubmit={(e) => {
              e.preventDefault();
              void start(url());
            }}
          >
            <div class="grid gap-x-3 gap-y-4 md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)_auto] md:items-end">
              <div class="min-w-0">
                <label for="teaser-url" class="field-label">
                  Your website address
                </label>
                <input
                  ref={inputEl}
                  id="teaser-url"
                  name="url"
                  type="text"
                  inputmode="url"
                  autocomplete="url"
                  autocapitalize="none"
                  spellcheck={false}
                  required
                  placeholder="yourbusiness.com"
                  class="field-input num !min-h-12"
                  value={url()}
                  onInput={(e) => {
                    setUrl(e.currentTarget.value);
                    if (urlError()) setUrlError("");
                  }}
                  aria-invalid={urlError() ? "true" : undefined}
                  aria-describedby={`teaser-url-hint${urlError() ? " teaser-url-error" : ""}`}
                />
              </div>
              <div class="min-w-0">
                <label for="teaser-niche" class="field-label">
                  Type of business <span class="font-normal text-ink-600">(optional)</span>
                </label>
                <select
                  id="teaser-niche"
                  name="niche"
                  class="field-input !min-h-12"
                  aria-describedby="teaser-niche-hint"
                  value={niche()}
                  onChange={(e) => setNiche(isNiche(e.currentTarget.value) ? e.currentTarget.value : "")}
                >
                  <option value="">Not specified</option>
                  <For each={nicheOptions}>{(option) => <option value={option.value}>{option.label}</option>}</For>
                </select>
              </div>
              <button type="submit" class="btn btn-primary !min-h-12 shrink-0 px-6" disabled={phase() === "starting" || waitSeconds() > 0}>
                <Show when={phase() === "starting"}>
                  <Spinner />
                </Show>
                <Switch fallback="Run the check">
                  <Match when={phase() === "starting"}>Starting</Match>
                  <Match when={waitSeconds() > 0}>
                    <span>
                      Wait <span class="num">{countdown(waitSeconds())}</span>
                    </span>
                  </Match>
                </Switch>
              </button>
            </div>
            <div role="alert" aria-live="assertive">
              <Show when={urlError()}>
                <p id="teaser-url-error" class="field-error">
                  {urlError()}
                </p>
              </Show>
              <Show when={formError()}>
                <p class="mt-3 rounded-md border border-critical/30 bg-critical-tint px-4 py-3 text-sm font-medium text-critical">{formError()}</p>
              </Show>
            </div>
            <p id="teaser-url-hint" class="field-hint">
              We test the public home page only. Up to 5 checks an hour from one connection.
            </p>
            <p id="teaser-niche-hint" class="field-hint">
              Naming your trade adds the checks written for it. Leave it out and the core rules still run.
            </p>
            <Honeypot idPrefix="teaser" value={honeypot()} onInput={setHoneypot} />
          </form>
        </Match>

        {/* ---- Live progress ---- */}
        <Match when={phase() === "running"}>
          <div class="card p-5 sm:p-7">
            <div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 class="text-xl font-semibold text-ink-950">
                Checking <span class="num break-all text-lg font-medium">{displayUrl(view()?.url ?? params.url ?? "your site")}</span>
              </h2>
              <p class="num text-sm text-ink-600" aria-hidden="true">
                {elapsed()} s
              </p>
            </div>
            <ol class="mt-5 divide-y divide-ink-100 border-y border-ink-100">
              <For each={steps()}>
                {(item, i) => (
                  <li class="flex items-center gap-4 py-3">
                    <span class="flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
                      <Switch fallback={<span class="size-2.5 rounded-full border-2 border-ink-300" />}>
                        <Match when={item.status === "done"}>
                          <svg viewBox="0 0 20 20" class="size-5 text-success" fill="none">
                            <path d="m4.5 10.5 3.5 3.5 7.5-8" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" />
                          </svg>
                        </Match>
                        <Match when={item.status === "running"}>
                          <span class="pulse-dot size-2.5 rounded-full bg-teal-600" />
                        </Match>
                      </Switch>
                    </span>
                    <span class="num w-6 text-xs text-ink-500" aria-hidden="true">
                      {String(i() + 1).padStart(2, "0")}
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block text-sm font-semibold" classList={{ "text-ink-950": item.status !== "pending", "text-ink-600": item.status === "pending" }}>
                        {stepLabels[item.step]?.title ?? item.step}
                      </span>
                      <span class="block text-sm text-ink-600">{stepLabels[item.step]?.detail}</span>
                    </span>
                    <span class="font-mono text-xs uppercase tracking-wider" classList={{ "text-success": item.status === "done", "text-teal-800": item.status === "running", "text-ink-500": item.status === "pending" }}>
                      {item.status === "done" ? "Done" : item.status === "running" ? "Running" : "Waiting"}
                    </span>
                  </li>
                )}
              </For>
            </ol>
            <p class="mt-4 text-sm text-ink-700">
              <Show when={elapsed() >= SLOW_AFTER_S} fallback="Most checks finish in 5 to 15 seconds. You can leave this page open.">
                This one is taking longer than usual. Slow sites take longer to test. Still working.
              </Show>
            </p>
          </div>
        </Match>

        {/* ---- Result ---- */}
        <Match when={phase() === "completed" && view()}>{(v) => <Result view={v()} token={token} tokens={tokens} onUnlocked={setView} onReset={reset} headingRef={(el) => (resultHeading = el)} />}</Match>

        {/* ---- The audit ran and failed ---- */}
        <Match when={phase() === "failed"}>
          <Problem
            headingRef={(el) => (problemHeading = el)}
            title="We could not check that site"
            body={failureText(view()?.error)}
            extra="Common causes: the address has a typo, the site is down, or it blocks automated visitors. That is worth knowing in itself, because search engines and some customers will hit the same wall."
          >
            <button type="button" class="btn btn-primary" onClick={reset}>
              Try another address
            </button>
            <a href="/contact" class="btn btn-ghost">
              Ask us to look
            </a>
          </Problem>
        </Match>

        {/* ---- Polling gave up ---- */}
        <Match when={phase() === "lost"}>
          <Problem
            headingRef={(el) => (problemHeading = el)}
            title="We lost contact with the check"
            body="The check may still be running. Your connection dropped, or our server is slow to answer."
          >
            <button type="button" class="btn btn-primary" onClick={() => watch(token)}>
              Keep waiting
            </button>
            <button type="button" class="btn btn-ghost" onClick={reset}>
              Start again
            </button>
          </Problem>
        </Match>

        {/* ---- Unknown token ---- */}
        <Match when={phase() === "expired"}>
          <Problem
            headingRef={(el) => (problemHeading = el)}
            title="This check is no longer available"
            body="The link has expired or was mistyped. Run a new check to get a fresh result."
          >
            <button type="button" class="btn btn-primary" onClick={reset}>
              Run a new check
            </button>
          </Problem>
        </Match>
      </Switch>
    </div>
  );
}

function Problem(props: { title: string; body: string; extra?: string; children: JSX.Element; headingRef: (el: HTMLHeadingElement) => void }): JSX.Element {
  return (
    <div class="card border-l-4 border-l-high p-5 sm:p-7">
      <h2 ref={props.headingRef} tabindex="-1" class="text-xl font-semibold text-ink-950 focus:outline-none">
        {props.title}
      </h2>
      <p class="mt-2 text-ink-800">{props.body}</p>
      <Show when={props.extra}>
        <p class="mt-2 text-sm text-ink-700">{props.extra}</p>
      </Show>
      <div class="mt-5 flex flex-col gap-2 sm:flex-row">{props.children}</div>
    </div>
  );
}

function FlawRow(props: { flaw: TeaserFlaw; index: number }): JSX.Element {
  return (
    <li class="grid gap-x-4 gap-y-2 py-4 sm:grid-cols-[2rem_1fr_auto]">
      <span class="num hidden pt-0.5 text-xs text-ink-500 sm:block" aria-hidden="true">
        {String(props.index + 1).padStart(2, "0")}
      </span>
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={props.flaw.severity} />
          <span class="font-mono text-xs uppercase tracking-wider text-ink-600">{categoryLabels[props.flaw.category] ?? props.flaw.category}</span>
        </div>
        <h4 class="mt-2 font-sans text-base font-semibold text-ink-950">{props.flaw.title}</h4>
        <p class="mt-1 text-sm leading-relaxed text-ink-700">{props.flaw.detail}</p>
        <Show when={props.flaw.recommendation}>
          <p class="mt-2 border-l-2 border-teal-600 pl-3 text-sm leading-relaxed text-ink-900">
            <span class="font-semibold">What to do: </span>
            {props.flaw.recommendation}
          </p>
        </Show>
        <p class="mt-1.5 break-all font-mono text-xs text-ink-600">Rule {props.flaw.rule_id}</p>
      </div>
      <p class="num text-sm font-medium text-ink-800 sm:text-right">
        <span class="sr-only">Costs </span>
        <span aria-hidden="true">-</span>
        {severityWeights[props.flaw.severity] ?? 0} <span class="font-sans text-xs font-normal text-ink-600">points</span>
      </p>
    </li>
  );
}

/** Money in the currency the estimate came in, which need not be the site's own. */
function leakMoney(value: number, currency: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(Math.round(value));
  } catch {
    return `${Math.round(value)} ${currency}`;
  }
}

function RevenueLeakCard(props: { leak: RevenueLeak | { locked: true } }): JSX.Element {
  const open = (): RevenueLeak | null => ("locked" in props.leak ? null : props.leak);
  return (
    <section class="card p-5 sm:p-7" aria-labelledby="teaser-leak-title">
      <p class="eyebrow">Estimate</p>
      <h3 id="teaser-leak-title" class="mt-1 text-xl font-semibold text-ink-950">
        Revenue these findings may be costing
      </h3>
      <Show
        when={open()}
        fallback={
          <p class="mt-3 flex items-start gap-3 rounded-md border border-dashed border-ink-300 bg-ink-50 px-4 py-3 text-sm text-ink-800">
            <svg viewBox="0 0 20 20" class="mt-0.5 size-4 shrink-0 text-ink-600" fill="none" aria-hidden="true">
              <rect x="4" y="9" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.75" />
              <path d="M7 9V6.5a3 3 0 0 1 6 0V9" stroke="currentColor" stroke-width="1.75" />
            </svg>
            <span>A monthly range, with every assumption behind it, opens with the full report below.</span>
          </p>
        }
      >
        {(leak) => (
          <>
            <p class="num mt-3 text-3xl font-semibold leading-tight text-ink-950">
              {Math.round(leak().monthly_low) === Math.round(leak().monthly_high)
                ? leakMoney(leak().monthly_low, leak().currency)
                : `${leakMoney(leak().monthly_low, leak().currency)} to ${leakMoney(leak().monthly_high, leak().currency)}`}
            </p>
            <p class="mt-1 text-sm text-ink-700">per month, estimated</p>
            <p class="mt-4 text-[0.9375rem] leading-relaxed text-ink-800">{leak().basis}</p>
            <Show when={leak().assumptions.length > 0}>
              <h4 class="mt-5 font-sans text-base font-semibold text-ink-950">Assumptions behind the range</h4>
              <ul class="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink-800">
                <For each={leak().assumptions}>{(item) => <li>{item}</li>}</For>
              </ul>
            </Show>
            <p class="mt-4 rounded-md border border-high/30 bg-high-tint px-4 py-3 text-sm text-high">
              <strong class="font-semibold">An estimate, not a measurement.</strong> It follows from the assumptions listed, not from your sales figures. The{" "}
              <a href="/tools/roi-calculator" class="font-medium underline underline-offset-3">
                ROI calculator
              </a>{" "}
              lets you redo the sum with your own numbers.
            </p>
          </>
        )}
      </Show>
    </section>
  );
}

function Result(props: {
  view: TeaserView;
  token: string;
  tokens: FormTokenSource;
  onUnlocked: (view: TeaserView) => void;
  onReset: () => void;
  headingRef: (el: HTMLHeadingElement) => void;
}): JSX.Element {
  const score = () => props.view.score ?? 0;
  const band = () => scoreBand(score());
  const hidden = () => Math.max(0, props.view.total_flaws - props.view.flaws.length);
  const shot = (kind: "desktop" | "mobile") => props.view.screenshots.find((s) => s.endsWith(`/${kind}`));
  const counts = createMemo(() => {
    const out: Partial<Record<Severity, number>> = {};
    for (const f of props.view.flaws) out[f.severity] = (out[f.severity] ?? 0) + 1;
    return out;
  });
  const [brokenShots, setBrokenShots] = createSignal<string[]>([]);
  const site = () => props.view.final_url ?? props.view.url;

  return (
    <div class="grid gap-6">
      {/* Summary */}
      <section class="card p-5 sm:p-7" aria-labelledby="teaser-result-title">
        <div class="flex flex-col gap-6 sm:flex-row sm:items-center">
          <ScoreDial score={score()} />
          <div class="min-w-0 flex-1">
            <p class="eyebrow">Result</p>
            <h2 id="teaser-result-title" ref={props.headingRef} tabindex="-1" class="mt-1 text-2xl font-semibold text-ink-950 focus:outline-none sm:text-3xl">
              <span class={band().text}>{band().label}.</span>{" "}
              {props.view.total_flaws === 0 ? "No findings." : `${props.view.total_flaws} ${props.view.total_flaws === 1 ? "finding" : "findings"}.`}
            </h2>
            <p class="num mt-2 break-all text-sm text-ink-700">{displayUrl(site())}</p>
          </div>
        </div>

        <dl class="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-ink-200 bg-ink-200 sm:grid-cols-4 lg:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.4fr)]">
          <div class="bg-surface px-4 py-3">
            <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Findings</dt>
            <dd class="num mt-1 text-xl font-semibold text-ink-950">{props.view.total_flaws}</dd>
          </div>
          <div class="bg-surface px-4 py-3">
            <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">
              <abbr title="Largest contentful paint: how long the main content takes to appear on a phone" class="no-underline">
                LCP
              </abbr>
            </dt>
            <dd class="num mt-1 text-xl font-semibold text-ink-950">{props.view.vitals?.lcp_ms != null ? formatMs(props.view.vitals.lcp_ms) : "n/a"}</dd>
          </div>
          <div class="bg-surface px-4 py-3">
            <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">
              <abbr title="Cumulative layout shift: how much the page jumps while loading. Lower is better." class="no-underline">
                CLS
              </abbr>
            </dt>
            <dd class="num mt-1 text-xl font-semibold text-ink-950">{props.view.vitals?.cls != null ? props.view.vitals.cls.toFixed(2) : "n/a"}</dd>
          </div>
          <div class="bg-surface px-4 py-3">
            <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">
              <abbr title="Interaction to next paint: how long the page takes to respond to a tap. Lower is better." class="no-underline">
                INP
              </abbr>
            </dt>
            <dd class="num mt-1 text-xl font-semibold text-ink-950">{props.view.vitals?.inp_ms != null ? formatMs(props.view.vitals.inp_ms) : "n/a"}</dd>
          </div>
          <div class="col-span-2 bg-surface px-4 py-3 sm:col-span-4 lg:col-span-1">
            <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Rule set</dt>
            <dd class="num mt-1 truncate text-sm font-medium leading-7 text-ink-950">{props.view.rule_version ?? "n/a"}</dd>
          </div>
        </dl>
        <p class="mt-3 text-sm text-ink-600">
          Measured once, from our server, on the home page, in a throttled mobile profile. Speed figures vary between visits; treat them as a reading,
          not a verdict. A reading shown as n/a could not be taken on this page.
        </p>
        <Show when={(props.view.rule_packs?.length ?? 0) > 0}>
          <p class="mt-2 text-sm text-ink-600">
            Rule packs applied: <span class="num text-ink-800">{props.view.rule_packs?.join(", ")}</span>
          </p>
        </Show>
      </section>

      {/* Findings */}
      <section class="card p-5 sm:p-7" aria-labelledby="teaser-findings-title">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="teaser-findings-title" class="text-xl font-semibold text-ink-950">
            <Switch fallback="Most severe findings">
              <Match when={props.view.total_flaws === 0}>Findings</Match>
              <Match when={props.view.unlocked || hidden() === 0}>All findings</Match>
            </Switch>
          </h3>
          <Show when={props.view.unlocked && props.view.flaws.length > 0}>
            <p class="flex flex-wrap gap-x-3 text-sm text-ink-700">
              <For each={severityOrder.filter((s) => counts()[s])}>
                {(sev) => (
                  <span>
                    <span class="num font-medium text-ink-950">{counts()[sev]}</span> {severityLabels[sev].toLowerCase()}
                  </span>
                )}
              </For>
            </p>
          </Show>
        </div>

        <Show
          when={props.view.total_flaws > 0}
          fallback={<p class="mt-3 text-ink-800">The home page passed every rule in this check. A deeper audit covers the pages linked from it.</p>}
        >
          <ol class="mt-2 divide-y divide-ink-100">
            <For each={props.view.flaws}>{(flaw, i) => <FlawRow flaw={flaw} index={i()} />}</For>
          </ol>
          <Show when={!props.view.unlocked && hidden() > 0}>
            <ul class="grid gap-2 border-t border-ink-100 pt-4" aria-label={`${hidden()} more findings, locked`}>
              <For each={Array.from({ length: Math.min(hidden(), 4) })}>
                {(_, i) => (
                  <li class="flex items-center gap-3 rounded-md border border-dashed border-ink-300 bg-ink-50 px-4 py-3 text-sm text-ink-700">
                    <svg viewBox="0 0 20 20" class="size-4 shrink-0 text-ink-500" fill="none" aria-hidden="true">
                      <rect x="4" y="9" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.75" />
                      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" stroke="currentColor" stroke-width="1.75" />
                    </svg>
                    <span>
                      Finding <span class="num">{props.view.flaws.length + i() + 1}</span> of <span class="num">{props.view.total_flaws}</span>
                      <Show when={i() === 3 && hidden() > 4}>
                        <span> and {hidden() - 4} more</span>
                      </Show>
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>

        <Show when={props.view.unlocked && props.view.stack.length > 0}>
          <div class="mt-6 border-t border-ink-100 pt-5">
            <h4 class="font-sans text-base font-semibold text-ink-950">Technology detected</h4>
            <ul class="mt-3 flex flex-wrap gap-2">
              <For each={props.view.stack}>
                {(item) => (
                  <li class="rounded-md border border-ink-200 bg-ink-50 px-2.5 py-1 text-sm text-ink-900">
                    {item.name}
                    <Show when={item.version}>
                      <span class="num text-xs text-ink-600"> {item.version}</span>
                    </Show>
                    <Show when={item.category}>
                      <span class="font-mono text-xs uppercase text-ink-600"> / {item.category}</span>
                    </Show>
                  </li>
                )}
              </For>
            </ul>
          </div>
        </Show>
      </section>

      {/* Revenue leak estimate: hidden entirely when the engine has none for this site */}
      <Show when={props.view.revenue_leak}>{(leak) => <RevenueLeakCard leak={leak()} />}</Show>

      {/* Unlock, or what happens next */}
      <Show
        when={!props.view.unlocked}
        fallback={
          <section class="card border-l-4 border-l-success p-5 sm:p-7" aria-labelledby="teaser-next-title">
            <h3 id="teaser-next-title" class="text-xl font-semibold text-ink-950">
              Full report unlocked
            </h3>
            <p class="mt-2 text-ink-800">
              Every finding is listed above. If you would like our view on which ones to fix first, and what that would cost, ask and we will go through
              it with you.
            </p>
            <div class="mt-5 flex flex-col gap-2 sm:flex-row">
              <a href={`/contact?url=${encodeURIComponent(site())}`} class="btn btn-primary" onClick={() => track("cta_clicked")}>
                Talk to us about fixing these
              </a>
              <button type="button" class="btn btn-ghost" onClick={props.onReset}>
                Check another site
              </button>
            </div>
          </section>
        }
      >
        <UnlockForm token={props.token} tokens={props.tokens} hidden={hidden()} total={props.view.total_flaws} onUnlocked={props.onUnlocked} />
      </Show>

      {/* Screenshots */}
      <Show when={props.view.screenshots.length > 0 && brokenShots().length < props.view.screenshots.length}>
        <section class="card p-5 sm:p-7" aria-labelledby="teaser-shots-title">
          <h3 id="teaser-shots-title" class="text-xl font-semibold text-ink-950">
            What we saw
          </h3>
          <p class="mt-1 text-sm text-ink-700">Screenshots taken during this check, at desktop and phone widths.</p>
          <div class="mt-5 grid items-start gap-5 sm:grid-cols-[1fr_minmax(0,11rem)]">
            <Show when={shot("desktop")} keyed>
              {(src) => (
                <Show when={!brokenShots().includes(src)}>
                  <figure>
                    <div class="overflow-hidden rounded-md border border-ink-200 bg-ink-50">
                      <img
                        src={src}
                        alt={`Desktop screenshot of ${displayUrl(site())}`}
                        loading="lazy"
                        decoding="async"
                        class="aspect-[16/10] w-full object-cover object-top"
                        onError={() => setBrokenShots((list) => [...list, src])}
                      />
                    </div>
                    <figcaption class="mt-2 font-mono text-xs uppercase tracking-wider text-ink-600">Desktop</figcaption>
                  </figure>
                </Show>
              )}
            </Show>
            <Show when={shot("mobile")} keyed>
              {(src) => (
                <Show when={!brokenShots().includes(src)}>
                  <figure class="mx-auto w-full max-w-[11rem]">
                    <div class="overflow-hidden rounded-lg border border-ink-200 bg-ink-50">
                      <img
                        src={src}
                        alt={`Phone screenshot of ${displayUrl(site())}`}
                        loading="lazy"
                        decoding="async"
                        class="aspect-[390/844] w-full object-cover object-top"
                        onError={() => setBrokenShots((list) => [...list, src])}
                      />
                    </div>
                    <figcaption class="mt-2 font-mono text-xs uppercase tracking-wider text-ink-600">Phone, 390 px</figcaption>
                  </figure>
                </Show>
              )}
            </Show>
          </div>
        </section>
      </Show>

      <Show when={!props.view.unlocked}>
        <p class="text-sm text-ink-700">
          <button type="button" class="link" onClick={props.onReset}>
            Check another site
          </button>
        </p>
      </Show>
    </div>
  );
}

function UnlockForm(props: { token: string; tokens: FormTokenSource; hidden: number; total: number; onUnlocked: (view: TeaserView) => void }): JSX.Element {
  const [email, setEmail] = createSignal("");
  const [name, setName] = createSignal("");
  const [agreed, setAgreed] = createSignal(false);
  const [errors, setErrors] = createSignal<{ email?: string; name?: string; consent?: string }>({});
  const [formError, setFormError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  let formEl: HTMLFormElement | undefined;

  async function onSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy()) return;
    setFormError("");

    const found: { email?: string; consent?: string } = {};
    if (!looksLikeEmail(email())) found.email = "Enter an email address to send the report to.";
    if (!agreed()) found.consent = "Tick the box so we are allowed to email you.";
    setErrors(found);
    if (found.email || found.consent) {
      formEl?.querySelector<HTMLElement>(found.email ? "#unlock-email" : "#unlock-consent")?.focus();
      return;
    }

    setBusy(true);
    try {
      const full = await submitWithFormToken(props.tokens, (formToken) =>
        publicApi.unlockTeaser(props.token, {
          email: email().trim(),
          name: name().trim() || undefined,
          consent: true,
          utm: getAttribution(),
          form_token: formToken,
        }),
      );
      track("teaser_unlocked");
      props.onUnlocked(full);
      queueMicrotask(() => document.getElementById("teaser-findings-title")?.scrollIntoView({ block: "start" }));
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.isRateLimited) {
          setFormError(rateLimitMessage(err.retryAfterSeconds));
        } else if (err.status === 409) {
          setFormError("The check has not finished yet. Give it a moment and try again.");
        } else if (err.status === 404) {
          setFormError("This check has expired. Run a new one to unlock the report.");
        } else if (err.isBotSuspected) {
          setFormError(err.message);
        } else if (Object.keys(err.fieldErrors).length > 0) {
          const { email: emailError, name: nameError, consent: consentError, ...rest } = err.fieldErrors;
          setErrors({ email: emailError, name: nameError, consent: consentError });
          const other = Object.values(rest).join(" ");
          if (other) setFormError(other);
          formEl?.querySelector<HTMLElement>(emailError ? "#unlock-email" : nameError ? "#unlock-name" : "#unlock-consent")?.focus();
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError("Something went wrong on our side. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="card border-t-4 border-t-teal-700 p-5 sm:p-7" aria-labelledby="teaser-unlock-title">
      <h3 id="teaser-unlock-title" class="text-xl font-semibold text-ink-950">
        <Show when={props.hidden > 0} fallback="Get the full report">
          See the other {props.hidden} {props.hidden === 1 ? "finding" : "findings"}
        </Show>
      </h3>
      <p class="mt-2 max-w-2xl text-ink-800">
        <Show
          when={props.hidden > 0}
          fallback="Every finding is already shown above. Leave an email address to see the technology we detected on the site and to hear from us about it."
        >
          Enter an email address to open the full list of {props.total} and the technology we detected on the site. We may follow up about the result. One
          click unsubscribes you for good.
        </Show>
      </p>

      <form ref={formEl} onSubmit={onSubmit} noValidate class="mt-5 grid gap-5" aria-busy={busy()}>
        <div role="alert" aria-live="assertive">
          <Show when={formError()}>
            <p class="rounded-md border border-critical/30 bg-critical-tint px-4 py-3 text-sm font-medium text-critical">{formError()}</p>
          </Show>
        </div>
        <div class="grid gap-5 sm:grid-cols-2">
          <TextField
            id="unlock-email"
            name="email"
            label="Email"
            type="email"
            inputmode="email"
            autocomplete="email"
            spellcheck={false}
            value={email()}
            onInput={(e) => setEmail(e.currentTarget.value)}
            error={errors().email}
          />
          <TextField id="unlock-name" name="name" label="Your name" optional autocomplete="name" value={name()} onInput={(e) => setName(e.currentTarget.value)} error={errors().name} />
        </div>
        <Checkbox id="unlock-consent" checked={agreed()} onChange={setAgreed} error={errors().consent} required>
          I agree that you may email me about this report, as described in the{" "}
          <a href="/privacy" class="link">
            privacy policy
          </a>
          .
        </Checkbox>
        <div>
          <button type="submit" class="btn btn-primary w-full sm:w-auto" disabled={busy()}>
            <Show when={busy()}>
              <Spinner />
            </Show>
            {busy() ? "Unlocking" : "Unlock the full report"}
          </button>
        </div>
      </form>
    </section>
  );
}
