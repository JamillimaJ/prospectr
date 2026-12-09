import { createResource, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js";
import { toast } from "../components/toast";
import {
  Badge,
  Button,
  Card,
  Empty,
  INPUT_SM,
  LoadError,
  Loading,
  PageHeader,
  Pagination,
  StatusBadge,
  TableWrap,
  TD,
  TH,
} from "../components/ui";
import { api, query } from "../lib/api";
import { ago, fmtDateTime, fmtDuration, humanize } from "../lib/format";
import { can } from "../lib/session";
import type { Job, JobStatus, WorkersView } from "../lib/types";

const JOB_STATUSES: JobStatus[] = ["queued", "running", "completed", "failed", "cancelled", "paused"];

export default function Workers() {
  const [status, setStatus] = createSignal<"" | JobStatus>("");
  const [page, setPage] = createSignal(1);
  const [acting, setActing] = createSignal("");

  const [view, viewActions] = createResource(() => api.get<WorkersView>("/workers"));
  const [jobs, jobActions] = createResource(
    () => ({ status: status(), page: page() }),
    (params) => api.list<Job>(`/jobs${query({ ...params, page_size: 20 })}`),
  );

  const refresh = () => {
    void viewActions.refetch();
    void jobActions.refetch();
  };
  const timer = setInterval(() => document.visibilityState === "visible" && !acting() && refresh(), 5000);
  onCleanup(() => clearInterval(timer));

  const act = async (job: Job, action: "retry" | "cancel") => {
    setActing(job.id);
    try {
      await api.post(`/jobs/${job.id}/${action}`);
      toast.success(action === "retry" ? "Job queued again" : "Job cancelled");
      refresh();
    } catch (err) {
      toast.error(err);
    } finally {
      setActing("");
    }
  };

  const target = (job: Job) => {
    const url = job.payload.url;
    return typeof url === "string" ? url.replace(/^https?:\/\//, "") : "";
  };

  return (
    <>
      <PageHeader
        title="Worker monitor"
        description="Background jobs run audits and, later, scraping and sending. This page refreshes every five seconds."
      />
      <Switch>
        <Match when={view.error}>
          <Card class="mb-6">
            <LoadError error={view.error} onRetry={viewActions.refetch} />
          </Card>
        </Match>
        <Match when={view.latest}>
          {(data) => (
            <>
              <dl class="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
                <For
                  each={[
                    { label: "Queued", value: data().queue.counts.queued ?? 0 },
                    { label: "Running", value: data().queue.counts.running ?? 0 },
                    { label: "Failed", value: data().queue.counts.failed ?? 0, bad: (data().queue.counts.failed ?? 0) > 0 },
                    {
                      label: "Oldest wait",
                      value: data().queue.oldest_queued_seconds === null ? "-" : fmtDuration(data().queue.oldest_queued_seconds),
                      bad: (data().queue.oldest_queued_seconds ?? 0) > 300,
                    },
                  ]}
                >
                  {(stat) => (
                    <div class="rounded-lg border border-ink-200 bg-surface p-5 shadow-card">
                      <dt class="text-[13px] font-medium text-ink-500">{stat.label}</dt>
                      <dd
                        class={`tabular mt-2 font-mono text-[28px] leading-8 font-medium ${
                          stat.bad ? "text-critical" : "text-ink-900"
                        }`}
                      >
                        {stat.value}
                      </dd>
                    </div>
                  )}
                </For>
              </dl>

              <Card title="Workers" flush class="mb-6">
                <Show
                  when={data().workers.length > 0}
                  fallback={
                    <Empty
                      title="No worker has ever reported in"
                      body="Start one with make worker. Queued jobs wait until a worker is running."
                    />
                  }
                >
                  <TableWrap>
                    <table class="w-full min-w-[640px]">
                      <thead class="border-b border-ink-100 bg-ink-50/60">
                        <tr>
                          <th class={TH}>Worker</th>
                          <th class={TH}>State</th>
                          <th class={TH}>Last heartbeat</th>
                          <th class={TH}>Started</th>
                          <th class={`${TH} text-right`}>Jobs done</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-ink-100">
                        <For each={data().workers}>
                          {(worker) => (
                            <tr>
                              <td class={TD}>
                                <span class="font-medium text-ink-900">{worker.hostname}</span>
                                <span class="tabular ml-2 font-mono text-xs text-ink-500">pid {worker.pid}</span>
                              </td>
                              <td class={TD}>
                                <Show when={worker.online} fallback={<Badge>Offline</Badge>}>
                                  <Badge tone={worker.current_job_id ? "low" : "success"}>
                                    {worker.current_job_id ? "Working" : "Idle"}
                                  </Badge>
                                </Show>
                              </td>
                              <td class={`${TD} whitespace-nowrap`}>{ago(worker.last_heartbeat_at)}</td>
                              <td class={`${TD} whitespace-nowrap`}>{fmtDateTime(worker.started_at)}</td>
                              <td class={`${TD} tabular text-right font-mono`}>{worker.jobs_done}</td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </TableWrap>
                </Show>
              </Card>
            </>
          )}
        </Match>
        <Match when={view.loading}>
          <Card class="mb-6">
            <Loading />
          </Card>
        </Match>
      </Switch>

      <Card
        title="Jobs"
        flush
        action={
          <div>
            <label for="job-status" class="sr-only">
              Filter jobs by status
            </label>
            <select
              id="job-status"
              class={`${INPUT_SM} w-40`}
              value={status()}
              onChange={(event) => (setStatus(event.currentTarget.value as "" | JobStatus), setPage(1))}
            >
              <option value="">Any status</option>
              <For each={JOB_STATUSES}>{(value) => <option value={value}>{humanize(value)}</option>}</For>
            </select>
          </div>
        }
      >
        <Switch>
          <Match when={jobs.error}>
            <LoadError error={jobs.error} onRetry={jobActions.refetch} />
          </Match>
          <Match when={jobs.latest}>
            {(result) => (
              <Show
                when={result().data.length > 0}
                fallback={<Empty title={status() ? "No jobs with this status" : "No jobs have run yet"} />}
              >
                <TableWrap>
                  <table class="w-full min-w-[820px]">
                    <thead class="border-b border-ink-100 bg-ink-50/60">
                      <tr>
                        <th class={TH}>Job</th>
                        <th class={TH}>Status</th>
                        <th class={`${TH} text-right`}>Attempts</th>
                        <th class={TH}>Created</th>
                        <th class={TH}>Last error</th>
                        <th class={TH}>
                          <span class="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-ink-100">
                      <For each={result().data}>
                        {(job) => (
                          <tr>
                            <td class={TD}>
                              <span class="font-medium text-ink-900">{humanize(job.type)}</span>
                              <Show when={target(job)}>
                                <span class="block max-w-[240px] truncate text-[13px] text-ink-500">{target(job)}</span>
                              </Show>
                            </td>
                            <td class={TD}>
                              <StatusBadge status={job.status} />
                            </td>
                            <td class={`${TD} tabular text-right font-mono`}>
                              {job.attempts}/{job.max_attempts}
                            </td>
                            <td class={`${TD} whitespace-nowrap`}>
                              <time datetime={job.created_at} title={fmtDateTime(job.created_at)}>
                                {ago(job.created_at)}
                              </time>
                            </td>
                            <td class={TD}>
                              <Show when={job.last_error} fallback={<span class="text-ink-400">-</span>}>
                                <span class="block max-w-[260px] truncate text-[13px] text-critical" title={job.last_error ?? ""}>
                                  {job.last_error}
                                </span>
                              </Show>
                            </td>
                            <td class={`${TD} text-right`}>
                              <Show when={can("workers.manage")}>
                                <Show when={job.status === "failed" || job.status === "cancelled"}>
                                  <Button size="sm" loading={acting() === job.id} onClick={() => act(job, "retry")}>
                                    Retry
                                  </Button>
                                </Show>
                                <Show when={job.status === "queued" || job.status === "running" || job.status === "paused"}>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    loading={acting() === job.id}
                                    onClick={() => act(job, "cancel")}
                                  >
                                    Cancel
                                  </Button>
                                </Show>
                              </Show>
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
          <Match when={jobs.loading}>
            <Loading />
          </Match>
        </Switch>
      </Card>
    </>
  );
}
