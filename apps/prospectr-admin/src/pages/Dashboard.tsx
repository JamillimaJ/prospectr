import { A } from "@solidjs/router";
import { createMemo, createResource, For, type JSX, Match, onCleanup, Show, Switch } from "solid-js";
import { Card, Empty, LoadError, Loading, PageHeader } from "../components/ui";
import { api } from "../lib/api";
import { ago, fmtDay, humanize } from "../lib/format";
import { can, me } from "../lib/session";
import type { Summary } from "../lib/types";

function Stat(props: { label: string; value: JSX.Element; note?: JSX.Element; href?: string; alert?: boolean }) {
  const body = (
    <>
      <p class="text-[13px] font-medium text-ink-500">{props.label}</p>
      <p class="tabular mt-2 font-mono text-[32px] leading-9 font-medium tracking-tight text-ink-900">{props.value}</p>
      <p class={`mt-2 min-h-5 text-[13px] ${props.alert ? "font-medium text-critical" : "text-ink-500"}`}>
        {props.note}
      </p>
    </>
  );
  const frame = "block rounded-lg border border-ink-200 bg-surface p-5 shadow-card";
  return (
    <Show when={props.href} fallback={<div class={frame}>{body}</div>}>
      <A href={props.href as string} class={`${frame} transition-colors hover:border-ink-300`}>
        {body}
      </A>
    </Show>
  );
}

/** Two series over 14 days. Bars share one scale so the two can be compared directly. */
function Trend(props: { data: Summary["trend"] }) {
  const max = createMemo(() => Math.max(1, ...props.data.flatMap((d) => [d.inquiries, d.audits])));
  const total = createMemo(() => props.data.reduce((sum, d) => sum + d.inquiries + d.audits, 0));
  const H = 140;
  const height = (value: number) => (value === 0 ? 0 : Math.max(3, (value / max()) * H));
  return (
    <Show
      when={total() > 0}
      fallback={<Empty title="Nothing in the last 14 days" body="Inquiries and audits appear here as they come in." />}
    >
      <figure>
        <figcaption class="mb-4 flex items-center gap-5 text-[13px] text-ink-600">
          <span class="flex items-center gap-1.5">
            <span class="size-2.5 rounded-sm bg-teal-600" />
            Audits
          </span>
          <span class="flex items-center gap-1.5">
            <span class="size-2.5 rounded-sm bg-ink-700" />
            Inquiries
          </span>
          <span class="tabular ml-auto font-mono text-xs text-ink-400">peak {max()}</span>
        </figcaption>
        <ol class="flex items-end gap-1 sm:gap-2" style={{ height: `${H + 22}px` }}>
          <For each={props.data}>
            {(day, index) => (
              <li
                class="group flex min-w-0 flex-1 flex-col items-center justify-end"
                title={`${fmtDay(day.day)}: ${day.audits} audits, ${day.inquiries} inquiries`}
              >
                <div class="flex w-full items-end justify-center gap-0.5 border-b border-ink-200" style={{ height: `${H}px` }}>
                  <span class="w-1/2 max-w-3 rounded-t-sm bg-teal-600" style={{ height: `${height(day.audits)}px` }} />
                  <span class="w-1/2 max-w-3 rounded-t-sm bg-ink-700" style={{ height: `${height(day.inquiries)}px` }} />
                </div>
                <span
                  class={`tabular mt-1.5 h-4 text-[11px] whitespace-nowrap text-ink-400 ${
                    index() % 2 === 1 ? "max-sm:invisible" : ""
                  }`}
                >
                  {fmtDay(day.day)}
                </span>
                <span class="sr-only">
                  {day.audits} audits, {day.inquiries} inquiries
                </span>
              </li>
            )}
          </For>
        </ol>
      </figure>
    </Show>
  );
}

export default function Dashboard() {
  const [summary, { refetch }] = createResource(() => api.get<Summary>("/dashboard/summary"));
  const timer = setInterval(() => document.visibilityState === "visible" && void refetch(), 30_000);
  onCleanup(() => clearInterval(timer));

  const firstName = () => me()?.full_name.split(/\s+/)[0] ?? "";

  return (
    <>
      <PageHeader
        title={firstName() ? `Hello, ${firstName()}` : "Dashboard"}
        description="What came in, what was checked, and whether the machinery is healthy."
      />
      <Switch>
        <Match when={summary.error}>
          <Card>
            <LoadError error={summary.error} onRetry={refetch} />
          </Card>
        </Match>
        <Match when={summary.latest}>
          {(data) => (
            <div class="space-y-6">
              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Stat
                  label="New inquiries"
                  value={data().inquiries.new}
                  href={can("inquiries.view") ? "/inquiries" : undefined}
                  alert={data().inquiries.sla_breached > 0}
                  note={
                    data().inquiries.sla_breached > 0
                      ? `${data().inquiries.sla_breached} past the ${data().inquiries.sla_minutes} minute target`
                      : `${data().inquiries.last_7_days} in the last 7 days`
                  }
                />
                <Stat
                  label="Audits, last 7 days"
                  value={data().audits.last_7_days}
                  href={can("audits.view") ? "/audits" : undefined}
                  note={
                    data().audits.average_score === null
                      ? "No completed audits yet"
                      : `Average score ${Math.round(data().audits.average_score as number)}`
                  }
                />
                <Stat
                  label="Free checks, last 7 days"
                  value={data().audits.teaser_runs}
                  note={
                    data().audits.teaser_runs > 0
                      ? `${data().audits.teaser_unlocked} unlocked with an email (${Math.round(
                          (data().audits.teaser_unlocked / data().audits.teaser_runs) * 100,
                        )}%)`
                      : "None run from the website yet"
                  }
                />
                <Stat
                  label="Jobs in the queue"
                  value={data().jobs.queued + data().jobs.running}
                  href={can("workers.view") ? "/workers" : undefined}
                  alert={data().jobs.workers_online === 0 || data().jobs.failed > 0}
                  note={
                    data().jobs.workers_online === 0
                      ? "No worker is online"
                      : data().jobs.failed > 0
                        ? `${data().jobs.failed} failed`
                        : `${data().jobs.workers_online} worker${data().jobs.workers_online === 1 ? "" : "s"} online`
                  }
                />
              </div>

              <div class="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Card title="Last 14 days">
                  <Trend data={data().trend} />
                </Card>
                <Card
                  title="Recent activity"
                  flush
                  action={
                    <Show when={can("audit_log.view_own")}>
                      <A href="/audit-log" class="rounded text-[13px] font-medium text-teal-700 hover:text-teal-800">
                        Open the log
                      </A>
                    </Show>
                  }
                >
                  <Show when={data().activity.length > 0} fallback={<Empty title="No activity recorded yet" />}>
                    <ul class="divide-y divide-ink-100">
                      <For each={data().activity}>
                        {(entry) => (
                          <li class="flex items-baseline justify-between gap-4 px-5 py-2.5">
                            <div class="min-w-0">
                              <p class="truncate text-sm text-ink-900">{humanize(entry.action)}</p>
                              <p class="truncate text-[13px] text-ink-500">{entry.actor ?? "System"}</p>
                            </div>
                            <time datetime={entry.ts} class="tabular shrink-0 text-[13px] text-ink-400">
                              {ago(entry.ts)}
                            </time>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </Card>
              </div>
            </div>
          )}
        </Match>
        <Match when={summary.loading}>
          <Card>
            <Loading />
          </Card>
        </Match>
      </Switch>
    </>
  );
}
