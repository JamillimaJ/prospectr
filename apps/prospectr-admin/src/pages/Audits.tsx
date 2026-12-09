import { A, useNavigate } from "@solidjs/router";
import { createResource, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js";
import { Icon } from "../components/Icon";
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  INPUT,
  LoadError,
  Loading,
  PageHeader,
  Pagination,
  SeverityBadge,
  StatusBadge,
  TableWrap,
  TD,
  TH,
} from "../components/ui";
import { api, ApiError, messageOf, query } from "../lib/api";
import { ago, fmtDateTime, scoreTone, shortUrl } from "../lib/format";
import { debounced } from "../lib/debounce";
import { can } from "../lib/session";
import type { AuditSummary, RunStatus, Severity } from "../lib/types";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

const SCORE_TEXT = { success: "text-success", medium: "text-medium", critical: "text-critical", neutral: "text-ink-400" };

export function Score(props: { value: number | null; class?: string }) {
  return (
    <span class={`tabular font-mono font-medium ${SCORE_TEXT[scoreTone(props.value)]} ${props.class ?? ""}`}>
      {props.value ?? "-"}
    </span>
  );
}

function RunForm(props: { onStarted: (audit: AuditSummary) => void }) {
  const [url, setUrl] = createSignal("");
  const [niche, setNiche] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      props.onStarted(
        await api.post<AuditSummary>("/audits", { url: url().trim(), niche: niche().trim() || undefined }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? (err.fieldErrors().url ?? err.message) : messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Run a deep audit" class="mb-6">
      <form onSubmit={submit} class="grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]" novalidate>
        <Field
          label="Website address"
          for="audit-url"
          error={error()}
          hint="The home page plus up to nine linked pages are checked."
        >
          <input
            id="audit-url"
            type="url"
            inputmode="url"
            class={INPUT}
            placeholder="https://example.com"
            required
            autocapitalize="off"
            spellcheck={false}
            aria-invalid={error() ? "true" : undefined}
            value={url()}
            onInput={(event) => setUrl(event.currentTarget.value)}
          />
        </Field>
        <Field label="Industry (optional)" for="audit-niche">
          <input
            id="audit-niche"
            class={INPUT}
            placeholder="Dental practice"
            maxlength={80}
            value={niche()}
            onInput={(event) => setNiche(event.currentTarget.value)}
          />
        </Field>
        <Button type="submit" variant="primary" class="md:mt-[26px]" loading={busy()} disabled={!url().trim()}>
          <Icon name="scan" />
          Run audit
        </Button>
      </form>
    </Card>
  );
}

export default function Audits() {
  const navigate = useNavigate();
  const [kind, setKind] = createSignal<"" | "deep" | "teaser">("");
  const [status, setStatus] = createSignal<"" | RunStatus>("");
  const [search, setSearch] = createSignal("");
  const [page, setPage] = createSignal(1);
  const term = debounced(search, () => setPage(1));


  const [list, { refetch }] = createResource(
    () => ({ kind: kind(), status: status(), q: term(), page: page() }),
    (params) => api.list<AuditSummary>(`/audits${query({ ...params, page_size: 25 })}`),
  );

  // Keep the table moving while anything on this page is still being worked on.
  const timer = setInterval(() => {
    const active = list.latest?.data.some((a) => a.status === "queued" || a.status === "running");
    if (active && !list.loading && document.visibilityState === "visible") void refetch();
  }, 3000);
  onCleanup(() => clearInterval(timer));

  const filtered = () => Boolean(kind() || status() || term());

  return (
    <>
      <PageHeader
        title="Auditor"
        description="Every finding comes from a fixed rule with stored evidence. The same site and rule version always produce the same result."
      />
      <Show when={can("audits.run")}>
        <RunForm onStarted={(audit) => navigate(`/audits/${audit.id}`)} />
      </Show>
      <Card flush>
        <div class="flex flex-wrap items-end gap-3 border-b border-ink-100 px-5 py-3">
          <div class="min-w-48 flex-1 sm:max-w-xs">
            <label for="audit-search" class="sr-only">
              Search audits
            </label>
            <input
              id="audit-search"
              type="search"
              class={INPUT}
              placeholder="Search by address"
              value={search()}
              onInput={(event) => setSearch(event.currentTarget.value)}
            />
          </div>
          <div>
            <label for="audit-kind" class="sr-only">
              Type
            </label>
            <select
              id="audit-kind"
              class={`${INPUT} w-40`}
              value={kind()}
              onChange={(event) => (setKind(event.currentTarget.value as "" | "deep" | "teaser"), setPage(1))}
            >
              <option value="">All types</option>
              <option value="deep">Deep audits</option>
              <option value="teaser">Free checks</option>
            </select>
          </div>
          <div>
            <label for="audit-status" class="sr-only">
              Status
            </label>
            <select
              id="audit-status"
              class={`${INPUT} w-40`}
              value={status()}
              onChange={(event) => (setStatus(event.currentTarget.value as "" | RunStatus), setPage(1))}
            >
              <option value="">Any status</option>
              <option value="queued">Queued</option>
              <option value="running">Running</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>
        <Switch>
          <Match when={list.error}>
            <LoadError error={list.error} onRetry={refetch} />
          </Match>
          <Match when={list.latest}>
            {(result) => (
              <Show
                when={result().data.length > 0}
                fallback={
                  <Empty
                    title={filtered() ? "Nothing matches these filters" : "No audits yet"}
                    body={
                      filtered()
                        ? "Clear the search or widen the filters."
                        : "Run one above, or wait for a visitor to use the free check on the website."
                    }
                  />
                }
              >
                <TableWrap>
                  <table class="w-full min-w-[760px]">
                    <thead class="border-b border-ink-100 bg-ink-50/60">
                      <tr>
                        <th class={TH}>Website</th>
                        <th class={TH}>Type</th>
                        <th class={TH}>Status</th>
                        <th class={`${TH} text-right`}>Score</th>
                        <th class={TH}>Findings</th>
                        <th class={TH}>Started</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-ink-100">
                      <For each={result().data}>
                        {(audit) => (
                          <tr class="hover:bg-ink-50/60">
                            <td class={TD}>
                              <A
                                href={`/audits/${audit.id}`}
                                class="block max-w-[300px] truncate rounded font-medium text-ink-900 hover:text-teal-700"
                              >
                                {shortUrl(audit.final_url ?? audit.url)}
                              </A>
                              <Show when={audit.niche}>
                                <span class="block max-w-[300px] truncate text-[13px] text-ink-500">{audit.niche}</span>
                              </Show>
                            </td>
                            <td class={TD}>
                              <Badge tone={audit.kind === "deep" ? "teal" : "neutral"}>
                                {audit.kind === "deep" ? "Deep" : "Free check"}
                              </Badge>
                            </td>
                            <td class={TD}>
                              <StatusBadge status={audit.status} />
                            </td>
                            <td class={`${TD} text-right`}>
                              <Score value={audit.score} class="text-base" />
                            </td>
                            <td class={TD}>
                              <div class="flex flex-wrap gap-1">
                                <For each={SEVERITIES.filter((s) => (audit.flaw_counts[s] ?? 0) > 0)}>
                                  {(severity) => <SeverityBadge severity={severity} count={audit.flaw_counts[severity]} />}
                                </For>
                                <Show when={audit.status === "completed" && SEVERITIES.every((s) => !audit.flaw_counts[s])}>
                                  <span class="text-[13px] text-ink-500">None</span>
                                </Show>
                              </div>
                            </td>
                            <td class={`${TD} whitespace-nowrap`}>
                              <time datetime={audit.created_at} title={fmtDateTime(audit.created_at)}>
                                {ago(audit.created_at)}
                              </time>
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </TableWrap>
                <Pagination meta={result().meta} onPage={setPage} />
              </Show>
            )}
          </Match>
          <Match when={list.loading}>
            <Loading />
          </Match>
        </Switch>
      </Card>
    </>
  );
}
