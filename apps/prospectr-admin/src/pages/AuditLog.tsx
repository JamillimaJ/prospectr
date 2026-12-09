import { createResource, createSignal, For, Match, Show, Switch } from "solid-js";
import { Icon } from "../components/Icon";
import {
  Button,
  Card,
  Empty,
  Field,
  INPUT,
  LoadError,
  Loading,
  Notice,
  PageHeader,
  Pagination,
  TableWrap,
  TD,
  TH,
} from "../components/ui";
import { api, messageOf, query } from "../lib/api";
import { fmtDateTime, humanize } from "../lib/format";
import { can } from "../lib/session";
import type { ChainCheck, LogEntry } from "../lib/types";

type Filters = { action: string; entity_type: string; actor: string; since: string; until: string };
const BLANK: Filters = { action: "", entity_type: "", actor: "", since: "", until: "" };

/** A date input gives a local calendar day; the API wants an instant. */
function dayStart(day: string): string {
  return day ? new Date(`${day}T00:00:00`).toISOString() : "";
}
function dayEnd(day: string): string {
  return day ? new Date(`${day}T23:59:59.999`).toISOString() : "";
}

export default function AuditLog() {
  const all = () => can("audit_log.view_all");
  const [draft, setDraft] = createSignal<Filters>({ ...BLANK });
  const [filters, setFilters] = createSignal<Filters>({ ...BLANK });
  const [page, setPage] = createSignal(1);
  const [expanded, setExpanded] = createSignal<number | null>(null);
  const [check, setCheck] = createSignal<ChainCheck | null>(null);
  const [checkError, setCheckError] = createSignal("");
  const [checking, setChecking] = createSignal(false);

  const params = () => {
    const f = filters();
    return { action: f.action, entity_type: f.entity_type, actor: f.actor, since: dayStart(f.since), until: dayEnd(f.until) };
  };

  const [log, { refetch }] = createResource(
    () => ({ ...params(), page: page() }),
    (p) => api.list<LogEntry>(`/audit-log${query({ ...p, page_size: 50 })}`),
  );

  const apply = (event: SubmitEvent) => {
    event.preventDefault();
    setFilters({ ...draft() });
    setPage(1);
  };
  const reset = () => {
    setDraft({ ...BLANK });
    setFilters({ ...BLANK });
    setPage(1);
  };
  const edit = (key: keyof Filters) => (event: InputEvent & { currentTarget: HTMLInputElement }) =>
    setDraft({ ...draft(), [key]: event.currentTarget.value });
  const filtered = () => Object.values(filters()).some(Boolean);

  const verify = async () => {
    setChecking(true);
    setCheckError("");
    try {
      setCheck(await api.get<ChainCheck>("/audit-log/verify"));
    } catch (err) {
      setCheck(null);
      setCheckError(messageOf(err));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Audit log"
        description={
          all()
            ? "Every sign-in, change and export, in order. Entries are chained by hash and cannot be edited or removed, even by the database owner."
            : "Your own recorded actions. Entries cannot be edited or removed."
        }
        action={
          <Show when={all()}>
            <Button loading={checking()} onClick={verify}>
              <Icon name="shield" />
              Verify chain
            </Button>
            <a
              href={`/api/v1/audit-log/export.csv${query(params())}`}
              class="inline-flex h-10 items-center gap-2 rounded-md border border-ink-200 bg-surface px-4 text-sm font-medium text-ink-900 hover:bg-ink-50"
            >
              <Icon name="download" />
              Export CSV
            </a>
          </Show>
        }
      />

      <Show when={checkError()}>
        <Notice class="mb-6">{checkError()}</Notice>
      </Show>
      <Show when={check()}>
        {(result) => (
          <Notice tone={result().intact ? "success" : "critical"} class="mb-6">
            <Show
              when={result().intact}
              fallback={
                <>
                  <p class="font-medium">The chain is broken at entry {result().first_broken_seq}.</p>
                  <p class="mt-0.5">
                    Something altered or removed a record outside the application. Treat this as a security incident.
                  </p>
                </>
              }
            >
              <p class="font-medium">
                The chain is intact across {result().entries} {result().entries === 1 ? "entry" : "entries"}.
              </p>
              <Show when={result().head_hash}>
                <p class="mt-0.5 font-mono text-xs break-all">head {result().head_hash}</p>
              </Show>
            </Show>
          </Notice>
        )}
      </Show>

      <Card flush>
        <form onSubmit={apply} class="grid items-end gap-3 border-b border-ink-100 px-5 py-4 sm:grid-cols-2 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
          <Field label="Action starts with" for="log-action">
            <input id="log-action" class={INPUT} placeholder="auth." value={draft().action} onInput={edit("action")} />
          </Field>
          <Field label="Record type" for="log-entity">
            <input id="log-entity" class={INPUT} placeholder="user" value={draft().entity_type} onInput={edit("entity_type")} />
          </Field>
          <Show when={all()}>
            <Field label="Actor" for="log-actor">
              <input id="log-actor" class={INPUT} placeholder="name@company.com" value={draft().actor} onInput={edit("actor")} />
            </Field>
          </Show>
          <Field label="From" for="log-since">
            <input id="log-since" type="date" class={INPUT} max={draft().until || undefined} value={draft().since} onInput={edit("since")} />
          </Field>
          <Field label="To" for="log-until">
            <input id="log-until" type="date" class={INPUT} min={draft().since || undefined} value={draft().until} onInput={edit("until")} />
          </Field>
          <div class="flex gap-2">
            <Button type="submit" variant="primary">
              Apply
            </Button>
            <Show when={filtered()}>
              <Button variant="ghost" onClick={reset}>
                Clear
              </Button>
            </Show>
          </div>
        </form>
        <Switch>
          <Match when={log.error}>
            <LoadError error={log.error} onRetry={refetch} />
          </Match>
          <Match when={log.latest}>
            {(result) => (
              <Show
                when={result().data.length > 0}
                fallback={
                  <Empty
                    title={filtered() ? "No entries match these filters" : "Nothing recorded yet"}
                    body={filtered() ? "Widen the dates or clear a filter." : undefined}
                  />
                }
              >
                <TableWrap>
                  <table class={`w-full min-w-[820px] ${log.loading ? "opacity-60" : ""}`}>
                    <thead class="border-b border-ink-100 bg-ink-50/60">
                      <tr>
                        <th class={`${TH} text-right`}>No.</th>
                        <th class={TH}>When</th>
                        <th class={TH}>Actor</th>
                        <th class={TH}>Action</th>
                        <th class={TH}>Record</th>
                        <th class={TH}>IP</th>
                        <th class={TH}>
                          <span class="sr-only">Details</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={result().data}>
                        {(entry) => (
                          <>
                            <tr class="border-t border-ink-100 first:border-t-0">
                              <td class={`${TD} tabular text-right font-mono text-ink-500`}>{entry.seq}</td>
                              <td class={`${TD} whitespace-nowrap`}>
                                <time datetime={entry.ts}>{fmtDateTime(entry.ts)}</time>
                              </td>
                              <td class={TD}>
                                <span class="block max-w-[220px] truncate">{entry.actor ?? "System"}</span>
                              </td>
                              <td class={TD}>
                                <span class="font-mono text-[13px] text-ink-900">{entry.action}</span>
                              </td>
                              <td class={TD}>{entry.entity_type ? humanize(entry.entity_type) : "-"}</td>
                              <td class={`${TD} tabular font-mono text-[13px] whitespace-nowrap`}>{entry.ip ?? "-"}</td>
                              <td class={`${TD} text-right`}>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-expanded={expanded() === entry.seq}
                                  onClick={() => setExpanded(expanded() === entry.seq ? null : entry.seq)}
                                >
                                  {expanded() === entry.seq ? "Hide" : "Details"}
                                </Button>
                              </td>
                            </tr>
                            <Show when={expanded() === entry.seq}>
                              <tr class="bg-ink-50/60">
                                <td colspan="7" class="px-5 pt-1 pb-4">
                                  <dl class="grid grid-cols-1 gap-x-6 gap-y-2 text-[13px] md:grid-cols-[auto_minmax(0,1fr)]">
                                    <Show when={entry.entity_id}>
                                      <dt class="text-ink-500">Record ID</dt>
                                      <dd class="font-mono break-all text-ink-900">{entry.entity_id}</dd>
                                    </Show>
                                    <dt class="text-ink-500">Hash</dt>
                                    <dd class="font-mono break-all text-ink-900">{entry.hash}</dd>
                                    <dt class="text-ink-500">Previous hash</dt>
                                    <dd class="font-mono break-all text-ink-900">{entry.prev_hash ?? "none (first entry)"}</dd>
                                    <Show when={entry.diff && Object.keys(entry.diff).length > 0}>
                                      <dt class="text-ink-500">Change</dt>
                                      <dd>
                                        <pre class="overflow-auto font-mono text-xs whitespace-pre-wrap break-all text-ink-900">
                                          {JSON.stringify(entry.diff, null, 2)}
                                        </pre>
                                      </dd>
                                    </Show>
                                  </dl>
                                </td>
                              </tr>
                            </Show>
                          </>
                        )}
                      </For>
                    </tbody>
                  </table>
                </TableWrap>
                <Pagination meta={result().meta} onPage={setPage} />
              </Show>
            )}
          </Match>
          <Match when={log.loading}>
            <Loading />
          </Match>
        </Switch>
      </Card>
    </>
  );
}
