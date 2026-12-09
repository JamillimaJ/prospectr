import { createResource, createSignal, For, Match, Show, Switch } from "solid-js";
import { toast } from "../components/toast";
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
  StatusBadge,
  TableWrap,
  Tabs,
  TD,
  TH,
} from "../components/ui";
import { api, ApiError, messageOf, query } from "../lib/api";
import { fmtDateTime, humanize } from "../lib/format";
import { can } from "../lib/session";
import type { ConsentEntry, Suppression } from "../lib/types";

const REASONS = ["manual", "unsubscribe", "complaint", "bounce", "legal"] as const;

function Suppressions() {
  const [page, setPage] = createSignal(1);
  const [list, { refetch }] = createResource(page, (p) =>
    api.list<Suppression>(`/suppressions${query({ page: p, page_size: 25 })}`),
  );

  const [identifier, setIdentifier] = createSignal("");
  const [reason, setReason] = createSignal<(typeof REASONS)[number]>("manual");
  const [adding, setAdding] = createSignal(false);
  const [addError, setAddError] = createSignal("");

  const [probe, setProbe] = createSignal("");
  const [probing, setProbing] = createSignal(false);
  const [verdict, setVerdict] = createSignal<{ value: string; suppressed: boolean } | null>(null);
  const [probeError, setProbeError] = createSignal("");

  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    setAddError("");
    setAdding(true);
    try {
      const result = await api.post<{ added: boolean; identifier_hint: string }>("/suppressions", {
        identifier: identifier().trim(),
        reason: reason(),
      });
      toast.success(
        result.added ? `${result.identifier_hint} will never be contacted` : `${result.identifier_hint} was already on the list`,
      );
      setIdentifier("");
      setPage(1);
      void refetch();
    } catch (err) {
      setAddError(err instanceof ApiError ? (err.fieldErrors().identifier ?? err.message) : messageOf(err));
    } finally {
      setAdding(false);
    }
  };

  const check = async (event: SubmitEvent) => {
    event.preventDefault();
    setProbeError("");
    setVerdict(null);
    setProbing(true);
    try {
      const value = probe().trim();
      const result = await api.get<{ suppressed: boolean }>(`/suppressions/check${query({ identifier: value })}`);
      setVerdict({ value, suppressed: result.suppressed });
    } catch (err) {
      setProbeError(err instanceof ApiError ? (err.fieldErrors().identifier ?? err.message) : messageOf(err));
    } finally {
      setProbing(false);
    }
  };

  return (
    <div class="space-y-6">
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Show when={can("suppression.add")}>
          <Card title="Add an opt-out">
            <form onSubmit={add} novalidate>
              <Field
                label="Email address or domain"
                for="sup-identifier"
                error={addError()}
                hint="This is permanent. Nobody, in any role, can take an entry off the list."
              >
                <input
                  id="sup-identifier"
                  class={INPUT}
                  placeholder="owner@business.com"
                  autocapitalize="off"
                  spellcheck={false}
                  required
                  aria-invalid={addError() ? "true" : undefined}
                  value={identifier()}
                  onInput={(event) => setIdentifier(event.currentTarget.value)}
                />
              </Field>
              <Field label="Reason" for="sup-reason" class="mt-4">
                <select
                  id="sup-reason"
                  class={INPUT}
                  value={reason()}
                  onChange={(event) => setReason(event.currentTarget.value as (typeof REASONS)[number])}
                >
                  <For each={REASONS}>{(value) => <option value={value}>{humanize(value)}</option>}</For>
                </select>
              </Field>
              <Button type="submit" variant="primary" class="mt-5" loading={adding()} disabled={!identifier().trim()}>
                Add to the list
              </Button>
            </form>
          </Card>
        </Show>
        <Card title="Check before you contact">
          <form onSubmit={check} novalidate>
            <Field
              label="Email address or domain"
              for="sup-probe"
              error={probeError()}
              hint="Addresses are stored as a hash, so the list cannot be browsed for a full address. Look one up here."
            >
              <input
                id="sup-probe"
                class={INPUT}
                placeholder="owner@business.com"
                autocapitalize="off"
                spellcheck={false}
                required
                aria-invalid={probeError() ? "true" : undefined}
                value={probe()}
                onInput={(event) => (setProbe(event.currentTarget.value), setVerdict(null))}
              />
            </Field>
            <Button type="submit" class="mt-5" loading={probing()} disabled={!probe().trim()}>
              Check
            </Button>
          </form>
          <Show when={verdict()}>
            {(result) => (
              <Notice tone={result().suppressed ? "critical" : "success"} class="mt-4">
                {result().suppressed
                  ? `Do not contact ${result().value}. It is on the list.`
                  : `${result().value} is not on the list.`}
              </Notice>
            )}
          </Show>
        </Card>
      </div>

      <Card title="Suppression list" flush>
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
                    title="The list is empty"
                    body="Unsubscribes from the website and opt-outs added here appear on this list, and outreach skips them."
                  />
                }
              >
                <TableWrap>
                  <table class="w-full min-w-[560px]">
                    <thead class="border-b border-ink-100 bg-ink-50/60">
                      <tr>
                        <th class={TH}>Who</th>
                        <th class={TH}>Covers</th>
                        <th class={TH}>Reason</th>
                        <th class={TH}>Added</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-ink-100">
                      <For each={result().data}>
                        {(entry) => (
                          <tr>
                            <td class={`${TD} font-mono text-[13px]`}>{entry.identifier_hint}</td>
                            <td class={TD}>{humanize(entry.scope)}</td>
                            <td class={TD}>{humanize(entry.reason)}</td>
                            <td class={`${TD} whitespace-nowrap`}>{fmtDateTime(entry.created_at)}</td>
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
    </div>
  );
}

function ConsentLog() {
  const [page, setPage] = createSignal(1);
  const [list, { refetch }] = createResource(page, (p) =>
    api.list<ConsentEntry>(`/consent-log${query({ page: p, page_size: 50 })}`),
  );
  return (
    <Card title="Consent records" flush>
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
                  title="No consent recorded yet"
                  body="Each cookie choice and each form consent on the website is written here, with its time and source."
                />
              }
            >
              <TableWrap>
                <table class="w-full min-w-[640px]">
                  <thead class="border-b border-ink-100 bg-ink-50/60">
                    <tr>
                      <th class={TH}>Subject</th>
                      <th class={TH}>Purpose</th>
                      <th class={TH}>Choice</th>
                      <th class={TH}>Source</th>
                      <th class={TH}>When</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-ink-100">
                    <For each={result().data}>
                      {(entry) => (
                        <tr>
                          <td class={TD}>
                            <span class="block max-w-[240px] truncate font-mono text-[13px]" title={entry.subject}>
                              {entry.subject}
                            </span>
                          </td>
                          <td class={TD}>{humanize(entry.purpose)}</td>
                          <td class={TD}>
                            <StatusBadge status={entry.status} />
                          </td>
                          <td class={TD}>{humanize(entry.source)}</td>
                          <td class={`${TD} whitespace-nowrap`}>{fmtDateTime(entry.ts)}</td>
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
  );
}

export default function Compliance() {
  const [tab, setTab] = createSignal<"suppressions" | "consent">("suppressions");
  return (
    <>
      <PageHeader
        title="Compliance"
        description="Who must never be contacted, and what each visitor agreed to. Outreach checks the suppression list before every send."
      />
      <Show when={can("consent.view")}>
        <div class="mb-6">
          <Tabs
            label="Compliance records"
            value={tab()}
            onChange={setTab}
            options={[
              { value: "suppressions", label: "Suppression list" },
              { value: "consent", label: "Consent log" },
            ]}
          />
        </div>
      </Show>
      <Show when={tab() === "consent" && can("consent.view")} fallback={<Suppressions />}>
        <ConsentLog />
      </Show>
    </>
  );
}
