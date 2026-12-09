import { A, useParams } from "@solidjs/router";
import { createMemo, createResource, For, type JSX, Match, onCleanup, Show, Switch } from "solid-js";
import { Icon } from "../components/Icon";
import {
  Badge,
  Card,
  Empty,
  LoadError,
  Loading,
  Notice,
  SeverityBadge,
  Spinner,
  StatusBadge,
  TableWrap,
  TD,
  TH,
} from "../components/ui";
import { api } from "../lib/api";
import { fmtDate, fmtDateTime, fmtMs, humanize, scoreTone, shortUrl } from "../lib/format";
import type { AuditDetail as Audit, DeviceMetrics, Flaw, Severity } from "../lib/types";

const STEP_LABEL: Record<string, string> = {
  reachability: "Reaching the site",
  security: "Checking the connection",
  content: "Reading the pages",
  screenshots: "Rendering on phone and desktop",
};

const WEIGHT: Record<Severity, number> = { critical: 25, high: 15, medium: 8, low: 3 };

const RING = { success: "#067647", medium: "#b58a00", critical: "#b42318", neutral: "#b4bdcf" };

function ScoreDial(props: { score: number | null }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <div class="relative size-36 shrink-0">
      <svg viewBox="0 0 120 120" class="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={R} fill="none" stroke="#ebeef4" stroke-width="9" />
        <circle
          cx="60"
          cy="60"
          r={R}
          fill="none"
          stroke={RING[scoreTone(props.score)]}
          stroke-width="9"
          stroke-linecap="round"
          stroke-dasharray={`${C}`}
          stroke-dashoffset={`${C * (1 - (props.score ?? 0) / 100)}`}
        />
      </svg>
      <div class="absolute inset-0 grid place-content-center text-center">
        <span class="tabular font-mono text-4xl leading-none font-medium text-ink-900">{props.score ?? "-"}</span>
        <span class="mt-1 text-xs text-ink-500">out of 100</span>
      </div>
    </div>
  );
}

function Metric(props: { label: string; value: JSX.Element; tone?: "good" | "bad" }) {
  return (
    <div class="rounded-md border border-ink-100 bg-ink-50/60 px-3.5 py-3">
      <dt class="text-xs text-ink-500">{props.label}</dt>
      <dd
        class={`tabular mt-1 font-mono text-[15px] font-medium ${
          props.tone === "bad" ? "text-critical" : props.tone === "good" ? "text-success" : "text-ink-900"
        }`}
      >
        {props.value}
      </dd>
    </div>
  );
}

function DeviceBlock(props: { title: string; data?: DeviceMetrics }) {
  const overflow = () =>
    props.data?.scroll_width !== undefined &&
    props.data.client_width !== undefined &&
    props.data.scroll_width > props.data.client_width + 1;
  return (
    <Show when={props.data && Object.keys(props.data).length > 0}>
      <h3 class="mt-5 mb-2 text-[13px] font-medium text-ink-700 first:mt-0">{props.title}</h3>
      <dl class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <Metric
          label="Largest paint"
          value={fmtMs(props.data?.lcp_ms)}
          tone={props.data?.lcp_ms == null ? undefined : props.data.lcp_ms > 4000 ? "bad" : props.data.lcp_ms <= 2500 ? "good" : undefined}
        />
        <Metric
          label="Layout shift"
          value={props.data?.cls == null ? "-" : props.data.cls.toFixed(2)}
          tone={props.data?.cls == null ? undefined : props.data.cls > 0.25 ? "bad" : props.data.cls <= 0.1 ? "good" : undefined}
        />
        <Metric label="Full load" value={fmtMs(props.data?.load_ms)} />
        <Metric label="Sideways scroll" value={overflow() ? "Yes" : "No"} tone={overflow() ? "bad" : "good"} />
        <Metric
          label="Small tap targets"
          value={
            props.data?.tap_targets === undefined
              ? "-"
              : `${props.data.small_tap_targets ?? 0} of ${props.data.tap_targets}`
          }
        />
        <Metric
          label="Script errors"
          value={props.data?.console_errors ?? "-"}
          tone={(props.data?.console_errors ?? 0) > 0 ? "bad" : undefined}
        />
      </dl>
    </Show>
  );
}

function FlawItem(props: { flaw: Flaw }) {
  const evidence = () => Object.entries(props.flaw.evidence ?? {});
  return (
    <li class="px-5 py-4">
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <SeverityBadge severity={props.flaw.severity} />
        <h3 class="text-sm font-medium text-ink-900">{props.flaw.title}</h3>
        <span class="tabular ml-auto font-mono text-xs text-ink-400">-{WEIGHT[props.flaw.severity]}</span>
      </div>
      <p class="mt-1.5 max-w-3xl text-sm text-ink-600">{props.flaw.detail}</p>
      <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-400">
        <span>{humanize(props.flaw.category)}</span>
        <span class="font-mono">{props.flaw.rule_id}</span>
      </p>
      <Show when={evidence().length > 0}>
        <details class="mt-2">
          <summary class="w-fit cursor-pointer rounded text-xs font-medium text-teal-700 hover:text-teal-800">
            Evidence
          </summary>
          <pre class="mt-2 max-h-56 overflow-auto rounded-md bg-ink-50 p-3 font-mono text-xs whitespace-pre-wrap break-all text-ink-800">
            {JSON.stringify(props.flaw.evidence, null, 2)}
          </pre>
        </details>
      </Show>
    </li>
  );
}

export default function AuditDetail() {
  const params = useParams();
  const [audit, { refetch }] = createResource(
    () => params.id,
    (id) => api.get<Audit>(`/audits/${id}`),
  );

  const active = () => audit.latest?.status === "queued" || audit.latest?.status === "running";
  const timer = setInterval(() => active() && !audit.loading && void refetch(), 1000);
  onCleanup(() => clearInterval(timer));

  const shots = createMemo(() => {
    const evidence = audit.latest?.evidence ?? [];
    return {
      desktop: evidence.find((e) => e.type === "screenshot_desktop"),
      mobile: evidence.find((e) => e.type === "screenshot_mobile"),
    };
  });

  return (
    <>
      <A href="/audits" class="mb-4 inline-flex items-center gap-1 rounded text-[13px] font-medium text-ink-500 hover:text-ink-900">
        <Icon name="chevron" size={14} class="rotate-180" />
        All audits
      </A>
      <Switch>
        <Match when={audit.error}>
          <Card>
            <LoadError error={audit.error} onRetry={refetch} />
          </Card>
        </Match>
        <Match when={audit.latest}>
          {(a) => (
            <div class="space-y-6">
              <header class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div class="min-w-0">
                  <h1 class="font-display text-[26px] leading-8 font-semibold tracking-tight break-all text-ink-900">
                    {shortUrl(a().final_url ?? a().url)}
                  </h1>
                  <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-ink-500">
                    <StatusBadge status={a().status} />
                    <Badge tone={a().kind === "deep" ? "teal" : "neutral"}>
                      {a().kind === "deep" ? "Deep audit" : "Free check"}
                    </Badge>
                    <Show when={a().niche}>
                      <span>{a().niche}</span>
                    </Show>
                    <span>{fmtDateTime(a().created_at)}</span>
                    <Show when={a().rule_version}>
                      <span class="font-mono text-xs">rules {a().rule_version}</span>
                    </Show>
                  </div>
                </div>
                <a
                  href={a().final_url ?? a().url}
                  target="_blank"
                  rel="noreferrer noopener"
                  class="inline-flex h-10 shrink-0 items-center gap-2 rounded-md border border-ink-200 bg-surface px-4 text-sm font-medium text-ink-900 hover:bg-ink-50"
                >
                  Open the site
                  <Icon name="external" size={15} />
                </a>
              </header>

              <Show when={a().status === "failed"}>
                <Notice>
                  <p class="font-medium">This audit did not finish.</p>
                  <p class="mt-0.5">{a().error ?? "The site could not be checked."}</p>
                </Notice>
              </Show>

              <Show when={active()}>
                <Card title="In progress">
                  <ol class="space-y-3" aria-live="polite">
                    <For each={a().progress}>
                      {(step) => (
                        <li class="flex items-center gap-3 text-sm">
                          <span class="grid size-5 place-items-center">
                            <Switch>
                              <Match when={step.status === "done"}>
                                <Icon name="check" size={16} class="text-success" />
                              </Match>
                              <Match when={step.status === "running"}>
                                <Spinner size={16} class="text-teal-700" />
                              </Match>
                              <Match when={true}>
                                <span class="size-1.5 rounded-full bg-ink-300" />
                              </Match>
                            </Switch>
                          </span>
                          <span class={step.status === "pending" ? "text-ink-400" : "text-ink-900"}>
                            {STEP_LABEL[step.step] ?? humanize(step.step)}
                          </span>
                        </li>
                      )}
                    </For>
                    <Show when={a().progress.length === 0}>
                      <li class="flex items-center gap-3 text-sm text-ink-600">
                        <Spinner size={16} class="text-teal-700" />
                        Waiting for a worker to pick this up
                      </li>
                    </Show>
                  </ol>
                </Card>
              </Show>

              <Show when={a().status === "completed"}>
                <Card>
                  <div class="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
                    <ScoreDial score={a().score} />
                    <div class="min-w-0 flex-1 text-center sm:text-left">
                      <p class="text-base font-medium text-ink-900">
                        {a().flaws.length === 0
                          ? "No problems found by the current rules"
                          : `${a().flaws.length} finding${a().flaws.length === 1 ? "" : "s"}`}
                      </p>
                      <p class="mt-1 text-sm text-ink-500">
                        The score starts at 100 and drops 25 per critical, 15 per high, 8 per medium and 3 per low
                        finding.
                      </p>
                      <div class="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                        <For each={(["critical", "high", "medium", "low"] as Severity[]).filter((s) => a().flaw_counts[s])}>
                          {(severity) => <SeverityBadge severity={severity} count={a().flaw_counts[severity]} />}
                        </For>
                      </div>
                    </div>
                  </div>
                </Card>

                <Card title="Findings" flush>
                  <Show
                    when={a().flaws.length > 0}
                    fallback={<Empty title="Nothing to report" body="Every rule in this version passed." />}
                  >
                    <ul class="divide-y divide-ink-100">
                      <For each={a().flaws}>{(flaw) => <FlawItem flaw={flaw} />}</For>
                    </ul>
                  </Show>
                </Card>

                <Show when={shots().desktop || shots().mobile}>
                  <Card title="How it renders">
                    <div class="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
                      <Show when={shots().desktop}>
                        {(shot) => (
                          <figure class="min-w-0">
                            <a href={shot().url} target="_blank" rel="noreferrer noopener" class="block rounded-md">
                              <img
                                src={shot().url}
                                width={shot().meta.width ?? 1440}
                                height={shot().meta.height ?? 900}
                                loading="lazy"
                                alt="Desktop screenshot of the home page"
                                class="h-auto w-full rounded-md border border-ink-200"
                              />
                            </a>
                            <figcaption class="mt-2 flex items-center gap-1.5 text-xs text-ink-500">
                              <Icon name="monitor" size={14} />
                              Desktop, {shot().meta.width ?? 1440} px wide
                            </figcaption>
                          </figure>
                        )}
                      </Show>
                      <Show when={shots().mobile}>
                        {(shot) => (
                          <figure class="mx-auto w-full max-w-[220px] min-w-0">
                            <a href={shot().url} target="_blank" rel="noreferrer noopener" class="block rounded-md">
                              <img
                                src={shot().url}
                                width={shot().meta.width ?? 390}
                                height={shot().meta.height ?? 844}
                                loading="lazy"
                                alt="Phone screenshot of the home page"
                                class="h-auto w-full rounded-md border border-ink-200"
                              />
                            </a>
                            <figcaption class="mt-2 flex items-center gap-1.5 text-xs text-ink-500">
                              <Icon name="phone" size={14} />
                              Phone, {shot().meta.width ?? 390} px wide
                            </figcaption>
                          </figure>
                        )}
                      </Show>
                    </div>
                  </Card>
                </Show>

                <Card title="Measurements">
                  <dl class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                    <Metric
                      label="Response"
                      value={a().metrics.status ?? "-"}
                      tone={a().metrics.status && a().metrics.status! >= 400 ? "bad" : undefined}
                    />
                    <Metric label="First byte" value={fmtMs(a().metrics.ttfb_ms)} />
                    <Metric
                      label="Certificate"
                      value={
                        a().metrics.tls?.ok
                          ? a().metrics.tls?.days_left !== undefined
                            ? `${a().metrics.tls?.days_left} days`
                            : "Valid"
                          : a().metrics.tls
                            ? "Invalid"
                            : "-"
                      }
                      tone={a().metrics.tls ? (a().metrics.tls?.ok ? "good" : "bad") : undefined}
                    />
                    <Metric label="Protocol" value={a().metrics.tls?.protocol ?? "-"} />
                    <Metric
                      label="robots.txt"
                      value={a().metrics.robots_txt === undefined ? "-" : a().metrics.robots_txt ? "Found" : "Missing"}
                    />
                    <Metric
                      label="sitemap.xml"
                      value={a().metrics.sitemap_xml === undefined ? "-" : a().metrics.sitemap_xml ? "Found" : "Missing"}
                    />
                  </dl>
                  <Show when={a().metrics.tls?.expires_at}>
                    <p class="mt-3 text-xs text-ink-500">Certificate expires {fmtDate(a().metrics.tls?.expires_at)}.</p>
                  </Show>
                  <div class="mt-5">
                    <DeviceBlock title="On a phone" data={a().metrics.mobile} />
                    <DeviceBlock title="On a desktop" data={a().metrics.desktop} />
                  </div>
                  <p class="mt-4 text-xs text-ink-400">
                    Timings come from one unthrottled lab run, so treat them as a guide and not as field data.
                  </p>
                </Card>

                <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <Card title="Technology detected">
                    <Show
                      when={a().stack.length > 0}
                      fallback={<p class="text-sm text-ink-500">No known platform or library was recognised.</p>}
                    >
                      <ul class="flex flex-wrap gap-2">
                        <For each={a().stack}>
                          {(tech) => (
                            <li class="rounded-md border border-ink-200 px-2.5 py-1.5 text-sm">
                              <span class="font-medium text-ink-900">{tech.name}</span>
                              <Show when={tech.version}>
                                <span class="tabular ml-1.5 font-mono text-xs text-ink-500">{tech.version}</span>
                              </Show>
                              <span class="ml-2 text-xs text-ink-400">{humanize(tech.category)}</span>
                            </li>
                          )}
                        </For>
                      </ul>
                    </Show>
                  </Card>
                  <Card title="Redirects">
                    <Show
                      when={(a().metrics.redirect_chain?.length ?? 0) > 0}
                      fallback={<p class="text-sm text-ink-500">Not recorded.</p>}
                    >
                      <ol class="space-y-2">
                        <For each={a().metrics.redirect_chain}>
                          {(hop) => (
                            <li class="flex items-baseline gap-3 text-sm">
                              <span class="tabular w-9 shrink-0 font-mono text-ink-500">{hop.status}</span>
                              <span class="min-w-0 flex-1 break-all text-ink-900">{hop.url}</span>
                              <span class="tabular shrink-0 font-mono text-xs text-ink-400">{fmtMs(hop.ms)}</span>
                            </li>
                          )}
                        </For>
                      </ol>
                    </Show>
                  </Card>
                </div>

                <Show when={a().pages.length > 0}>
                  <Card title="Pages checked" flush>
                    <TableWrap>
                      <table class="w-full min-w-[520px]">
                        <thead class="border-b border-ink-100 bg-ink-50/60">
                          <tr>
                            <th class={TH}>Address</th>
                            <th class={`${TH} text-right`}>Response</th>
                            <th class={`${TH} text-right`}>Time</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-ink-100">
                          <For each={a().pages}>
                            {(page) => (
                              <tr>
                                <td class={`${TD} break-all`}>{page.url}</td>
                                <td
                                  class={`${TD} tabular text-right font-mono ${
                                    page.status === null || page.status >= 400 ? "text-critical" : ""
                                  }`}
                                >
                                  {page.status ?? "No answer"}
                                </td>
                                <td class={`${TD} tabular text-right font-mono`}>{fmtMs(page.ms)}</td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </TableWrap>
                  </Card>
                </Show>
              </Show>
            </div>
          )}
        </Match>
        <Match when={audit.loading}>
          <Card>
            <Loading />
          </Card>
        </Match>
      </Switch>
    </>
  );
}
