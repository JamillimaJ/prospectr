import { A } from "@solidjs/router";
import { createResource, createSignal, For, Match, Show, Switch } from "solid-js";
import { toast } from "../components/toast";
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  INPUT,
  LoadError,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  Row,
  StatusBadge,
  TableWrap,
  Tabs,
  TD,
  TH,
} from "../components/ui";
import { api, query } from "../lib/api";
import { ago, fmtDateTime, fmtDuration, humanize, shortUrl } from "../lib/format";
import { debounced } from "../lib/debounce";
import { can } from "../lib/session";
import type { Inquiry, InquiryStatus } from "../lib/types";

const STATUSES: InquiryStatus[] = ["new", "contacted", "qualified", "closed", "spam"];

function Sla(props: { inquiry: Inquiry }) {
  const sla = () => props.inquiry.sla;
  return (
    <Switch>
      <Match when={props.inquiry.status === "spam"}>
        <span class="text-ink-400">-</span>
      </Match>
      <Match when={sla().breached && !sla().responded}>
        <Badge tone="critical">Overdue</Badge>
      </Match>
      <Match when={sla().responded}>
        <Badge tone={sla().breached ? "high" : "success"}>
          Answered in {fmtDuration((sla().minutes ?? 0) * 60)}
        </Badge>
      </Match>
      <Match when={true}>
        <Badge tone="low">
          {Math.max(0, sla().target_minutes - Math.floor(sla().minutes ?? 0))} min left
        </Badge>
      </Match>
    </Switch>
  );
}

function Detail(props: { inquiry: Inquiry; onSaved: () => void; onClose: () => void }) {
  const [status, setStatus] = createSignal<InquiryStatus>(props.inquiry.status);
  const [assignee, setAssignee] = createSignal(props.inquiry.assigned_to ?? "");
  const [saving, setSaving] = createSignal(false);
  const [people] = createResource(() =>
    can("inquiries.manage") ? api.get<{ id: string; name: string }[]>("/inquiries/meta/assignees") : [],
  );

  const dirty = () => status() !== props.inquiry.status || assignee() !== (props.inquiry.assigned_to ?? "");

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body: Record<string, unknown> = {};
      if (status() !== props.inquiry.status) body.status = status();
      if (assignee() !== (props.inquiry.assigned_to ?? "")) {
        if (assignee()) body.assigned_to = assignee();
        else body.unassign = true;
      }
      await api.patch(`/inquiries/${props.inquiry.id}`, body);
      toast.success("Inquiry updated");
      props.onSaved();
    } catch (err) {
      toast.error(err);
    } finally {
      setSaving(false);
    }
  };

  const utm = () => Object.entries(props.inquiry.utm ?? {});

  return (
    <div>
      <dl class="divide-y divide-ink-100">
        <Row label="Email">
          <a class="rounded text-teal-700 underline-offset-2 hover:underline" href={`mailto:${props.inquiry.email}`}>
            {props.inquiry.email}
          </a>
        </Row>
        <Show when={props.inquiry.phone}>
          <Row label="Phone">
            <a class="rounded text-teal-700 underline-offset-2 hover:underline" href={`tel:${props.inquiry.phone}`}>
              {props.inquiry.phone}
            </a>
          </Row>
        </Show>
        <Show when={props.inquiry.url}>
          <Row label="Website">
            <a
              class="rounded text-teal-700 underline-offset-2 hover:underline"
              href={props.inquiry.url as string}
              target="_blank"
              rel="noreferrer noopener"
            >
              {shortUrl(props.inquiry.url as string)}
            </a>
          </Row>
        </Show>
        <Show when={props.inquiry.niche}>
          <Row label="Industry">{props.inquiry.niche}</Row>
        </Show>
        <Row label="Source">{humanize(props.inquiry.source)}</Row>
        <Row label="Received">{fmtDateTime(props.inquiry.created_at)}</Row>
        <Row label="Response">
          <Sla inquiry={props.inquiry} />
        </Row>
        <Row label="Marketing consent">{props.inquiry.consent ? "Given" : "Not given"}</Row>
        <Show when={props.inquiry.audit_id && can("audits.view")}>
          <Row label="Website check">
            <A
              class="rounded text-teal-700 underline-offset-2 hover:underline"
              href={`/audits/${props.inquiry.audit_id}`}
            >
              Open the audit
            </A>
          </Row>
        </Show>
        <Show when={utm().length > 0}>
          <Row label="Campaign">
            <ul class="space-y-0.5 font-mono text-[13px]">
              <For each={utm()}>
                {([key, value]) => (
                  <li class="break-all">
                    <span class="text-ink-500">{key}:</span> {value}
                  </li>
                )}
              </For>
            </ul>
          </Row>
        </Show>
      </dl>
      <Show when={props.inquiry.notes}>
        <h3 class="mt-4 text-[13px] font-medium text-ink-500">Message</h3>
        <p class="mt-1.5 rounded-md bg-ink-50 p-3 text-sm whitespace-pre-wrap text-ink-900">{props.inquiry.notes}</p>
      </Show>

      <Show when={can("inquiries.manage")}>
        <form onSubmit={save} class="mt-5 border-t border-ink-100 pt-5">
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Status" for="inq-status">
              <select
                id="inq-status"
                class={INPUT}
                value={status()}
                onChange={(event) => setStatus(event.currentTarget.value as InquiryStatus)}
              >
                <For each={STATUSES}>{(value) => <option value={value}>{humanize(value)}</option>}</For>
              </select>
            </Field>
            <Field label="Assigned to" for="inq-assignee">
              <select
                id="inq-assignee"
                class={INPUT}
                value={assignee()}
                onChange={(event) => setAssignee(event.currentTarget.value)}
              >
                <option value="">Nobody</option>
                <For each={people() ?? []}>{(person) => <option value={person.id}>{person.name}</option>}</For>
              </select>
            </Field>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <Button onClick={() => props.onClose()}>Close</Button>
            <Button type="submit" variant="primary" loading={saving()} disabled={!dirty()}>
              Save changes
            </Button>
          </div>
        </form>
      </Show>
    </div>
  );
}

export default function Inquiries() {
  const [status, setStatus] = createSignal<"" | InquiryStatus>("");
  const [search, setSearch] = createSignal("");
  const [page, setPage] = createSignal(1);
  const term = debounced(search, () => setPage(1));
  const [openId, setOpenId] = createSignal<string | null>(null);


  const [list, { refetch }] = createResource(
    () => ({ status: status(), q: term(), page: page() }),
    (params) => api.list<Inquiry>(`/inquiries${query({ ...params, page_size: 25 })}`),
  );

  const counts = () => list.latest?.meta.status_counts ?? {};
  const all = () => Object.values(counts()).reduce((sum, n) => sum + n, 0);
  const open = () => list.latest?.data.find((item) => item.id === openId()) ?? null;

  return (
    <>
      <PageHeader
        title="Inquiries"
        description="Everything sent through the website: contact forms, free checks and the calculator. The target is a first response within 15 minutes."
      />
      <Card flush>
        <div class="px-5 pt-3">
          <Tabs
            label="Filter by status"
            value={status()}
            onChange={(value) => (setStatus(value), setPage(1))}
            options={[
              { value: "", label: "All", count: all() },
              ...STATUSES.map((value) => ({ value, label: humanize(value), count: counts()[value] ?? 0 })),
            ]}
          />
        </div>
        <div class="border-b border-ink-100 px-5 py-3">
          <label for="inq-search" class="sr-only">
            Search inquiries
          </label>
          <input
            id="inq-search"
            type="search"
            class={`${INPUT} max-w-sm`}
            placeholder="Search name, email or website"
            value={search()}
            onInput={(event) => setSearch(event.currentTarget.value)}
          />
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
                    title={term() || status() ? "Nothing matches these filters" : "No inquiries yet"}
                    body={
                      term() || status()
                        ? "Clear the search or pick another status."
                        : "When someone submits a form on the website it lands here, with the clock already running."
                    }
                  />
                }
              >
                <TableWrap>
                  <table class={`w-full min-w-[760px] ${list.loading ? "opacity-60" : ""}`}>
                    <thead class="border-b border-ink-100 bg-ink-50/60">
                      <tr>
                        <th class={TH}>Who</th>
                        <th class={TH}>Source</th>
                        <th class={TH}>Received</th>
                        <th class={TH}>Response</th>
                        <th class={TH}>Status</th>
                        <th class={TH}>Assigned to</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-ink-100">
                      <For each={result().data}>
                        {(item) => (
                          <tr class="hover:bg-ink-50/60">
                            <td class={TD}>
                              <button
                                type="button"
                                class="block max-w-[260px] rounded text-left"
                                onClick={() => setOpenId(item.id)}
                              >
                                <span class="block truncate font-medium text-ink-900 hover:text-teal-700">
                                  {item.name}
                                </span>
                                <span class="block truncate text-[13px] text-ink-500">{item.email}</span>
                              </button>
                            </td>
                            <td class={TD}>{humanize(item.source)}</td>
                            <td class={`${TD} whitespace-nowrap`}>
                              <time datetime={item.created_at} title={fmtDateTime(item.created_at)}>
                                {ago(item.created_at)}
                              </time>
                            </td>
                            <td class={TD}>
                              <Sla inquiry={item} />
                            </td>
                            <td class={TD}>
                              <StatusBadge status={item.status} />
                            </td>
                            <td class={`${TD} whitespace-nowrap`}>
                              {item.assignee_name ?? <span class="text-ink-400">Nobody</span>}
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

      <Modal open={open() !== null} onClose={() => setOpenId(null)} title={open()?.name ?? "Inquiry"} wide>
        <Show when={open()} keyed>
          {(item) => (
            <Detail
              inquiry={item}
              onClose={() => setOpenId(null)}
              onSaved={() => (setOpenId(null), void refetch())}
            />
          )}
        </Show>
      </Modal>
    </>
  );
}
