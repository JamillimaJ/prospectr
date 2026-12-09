import { createResource, createSignal, For, Match, Show, Switch } from "solid-js";
import { Icon } from "../components/Icon";
import { toast } from "../components/toast";
import {
  Button,
  Card,
  CopyButton,
  Empty,
  Field,
  INPUT,
  INPUT_SM,
  LoadError,
  Loading,
  Modal,
  Notice,
  PageHeader,
  StatusBadge,
  TableWrap,
  TD,
  TH,
} from "../components/ui";
import { api, ApiError, messageOf } from "../lib/api";
import { ago, fmtDateTime } from "../lib/format";
import { me } from "../lib/session";
import { ROLE_LABELS, type Role, type User } from "../lib/types";

const ROLES = Object.keys(ROLE_LABELS) as Role[];

const ROLE_NOTE: Record<Role, string> = {
  super_admin: "Everything, including the team, the full audit log and compliance records.",
  scraper_operator: "Runs audits and manages the job queue.",
  sdr: "Works inquiries, runs audits and adds opt-outs.",
  delivery: "Sees the dashboard and inquiries, read only.",
};

type Issued = { user: User; invite_link: string };

function InviteLink(props: { issued: Issued; onDone: () => void }) {
  return (
    <div>
      <Notice tone="medium">
        Email sending is not connected yet, so pass this link to {props.issued.user.email} yourself. It is shown once,
        works once, and expires {fmtDateTime(props.issued.user.invite_expires_at) === "-" ? "in 72 hours" : `on ${fmtDateTime(props.issued.user.invite_expires_at)}`}.
      </Notice>
      <p class="mt-4 rounded-md border border-ink-200 bg-ink-50 p-3 font-mono text-[13px] break-all text-ink-900">
        {props.issued.invite_link}
      </p>
      <div class="mt-4 flex justify-between gap-2">
        <CopyButton text={props.issued.invite_link} label="Copy link" size="md" />
        <Button variant="primary" onClick={() => props.onDone()}>
          Done
        </Button>
      </div>
    </div>
  );
}

function InviteForm(props: { onIssued: (issued: Issued) => void; onCancel: () => void }) {
  const [email, setEmail] = createSignal("");
  const [name, setName] = createSignal("");
  const [role, setRole] = createSignal<Role>("sdr");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [fields, setFields] = createSignal<Record<string, string>>({});

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    setError("");
    setFields({});
    setBusy(true);
    try {
      props.onIssued(
        await api.post<Issued>("/users/invite", { email: email().trim(), role: role(), full_name: name().trim() }),
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === "VALIDATION_ERROR") setFields(err.fieldErrors());
      else if (err instanceof ApiError && err.code === "EMAIL_TAKEN") setFields({ email: err.message });
      else if (!(err instanceof ApiError && err.code === "STEP_UP_CANCELLED")) setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} novalidate>
      <Show when={error()}>
        <Notice class="mb-4">{error()}</Notice>
      </Show>
      <Field label="Work email" for="invite-email" error={fields().email}>
        <input
          id="invite-email"
          type="email"
          class={INPUT}
          autocomplete="off"
          required
          aria-invalid={fields().email ? "true" : undefined}
          value={email()}
          onInput={(event) => setEmail(event.currentTarget.value)}
        />
      </Field>
      <Field label="Name (optional)" for="invite-name" class="mt-4" error={fields().full_name}>
        <input
          id="invite-name"
          class={INPUT}
          autocomplete="off"
          maxlength={120}
          value={name()}
          onInput={(event) => setName(event.currentTarget.value)}
        />
      </Field>
      <Field label="Role" for="invite-role" class="mt-4" hint={ROLE_NOTE[role()]}>
        <select
          id="invite-role"
          class={INPUT}
          value={role()}
          onChange={(event) => setRole(event.currentTarget.value as Role)}
        >
          <For each={ROLES}>{(value) => <option value={value}>{ROLE_LABELS[value]}</option>}</For>
        </select>
      </Field>
      <div class="mt-6 flex justify-end gap-2">
        <Button onClick={() => props.onCancel()}>Cancel</Button>
        <Button type="submit" variant="primary" loading={busy()} disabled={!email().trim()}>
          Create invite
        </Button>
      </div>
    </form>
  );
}

export default function Team() {
  const [users, { refetch }] = createResource(() => api.get<User[]>("/users"));
  const [inviting, setInviting] = createSignal(false);
  const [issued, setIssued] = createSignal<Issued | null>(null);
  const [acting, setActing] = createSignal("");
  const [confirm, setConfirm] = createSignal<User | null>(null);

  const run = async (user: User, work: () => Promise<void>) => {
    setActing(user.id);
    try {
      await work();
      await refetch();
    } catch (err) {
      if (!(err instanceof ApiError && err.code === "STEP_UP_CANCELLED")) toast.error(err);
      // A select shows the attempted value until the list is reloaded.
      await refetch();
    } finally {
      setActing("");
    }
  };

  const changeRole = (user: User, role: Role) =>
    run(user, async () => {
      await api.patch(`/users/${user.id}`, { role });
      toast.success(`${user.full_name || user.email} is now ${ROLE_LABELS[role]}`);
    });

  const setStatus = (user: User, status: "active" | "disabled") =>
    run(user, async () => {
      await api.patch(`/users/${user.id}`, { status });
      toast.success(status === "disabled" ? "Account disabled and signed out everywhere" : "Account enabled");
    });

  const reinvite = (user: User) =>
    run(user, async () => {
      setIssued(await api.post<Issued>(`/users/${user.id}/reinvite`));
    });

  return (
    <>
      <PageHeader
        title="Team"
        description="Nobody can register. People join by invite, and each role sees only what it needs."
        action={
          <Button variant="primary" onClick={() => setInviting(true)}>
            <Icon name="plus" />
            Invite someone
          </Button>
        }
      />
      <Card flush>
        <Switch>
          <Match when={users.error}>
            <LoadError error={users.error} onRetry={refetch} />
          </Match>
          <Match when={users.latest}>
            {(list) => (
              <Show when={list().length > 0} fallback={<Empty title="Nobody here yet" />}>
                <TableWrap>
                  <table class="w-full min-w-[820px]">
                    <thead class="border-b border-ink-100 bg-ink-50/60">
                      <tr>
                        <th class={TH}>Person</th>
                        <th class={TH}>Role</th>
                        <th class={TH}>Status</th>
                        <th class={TH}>Last sign-in</th>
                        <th class={TH}>
                          <span class="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-ink-100">
                      <For each={list()}>
                        {(user) => {
                          const self = () => user.id === me()?.id;
                          return (
                            <tr>
                              <td class={TD}>
                                <span class="block max-w-[260px] truncate font-medium text-ink-900">
                                  {user.full_name || user.email}
                                  <Show when={self()}>
                                    <span class="ml-2 text-xs font-normal text-ink-500">you</span>
                                  </Show>
                                </span>
                                <Show when={user.full_name}>
                                  <span class="block max-w-[260px] truncate text-[13px] text-ink-500">{user.email}</span>
                                </Show>
                              </td>
                              <td class={TD}>
                                <Show when={!self()} fallback={user.role_label}>
                                  <label class="sr-only" for={`role-${user.id}`}>
                                    Role for {user.full_name || user.email}
                                  </label>
                                  <select
                                    id={`role-${user.id}`}
                                    class={`${INPUT_SM} w-44`}
                                    value={user.role}
                                    disabled={acting() === user.id}
                                    onChange={(event) => changeRole(user, event.currentTarget.value as Role)}
                                  >
                                    <For each={ROLES}>{(value) => <option value={value}>{ROLE_LABELS[value]}</option>}</For>
                                  </select>
                                </Show>
                              </td>
                              <td class={TD}>
                                <StatusBadge status={user.status} />
                                <Show when={user.status === "invited"}>
                                  <span class="mt-0.5 block text-xs text-ink-500">
                                    {user.invite_expires_at && new Date(user.invite_expires_at) > new Date()
                                      ? `Link expires ${fmtDateTime(user.invite_expires_at)}`
                                      : "Link expired"}
                                  </span>
                                </Show>
                              </td>
                              <td class={`${TD} whitespace-nowrap`}>
                                <Show when={user.last_login_at} fallback={<span class="text-ink-400">Never</span>}>
                                  <time datetime={user.last_login_at ?? ""} title={fmtDateTime(user.last_login_at)}>
                                    {ago(user.last_login_at)}
                                  </time>
                                </Show>
                              </td>
                              <td class={`${TD} text-right`}>
                                <Show when={!self()}>
                                  <Switch>
                                    <Match when={user.status === "invited"}>
                                      <Button size="sm" loading={acting() === user.id} onClick={() => reinvite(user)}>
                                        New link
                                      </Button>
                                    </Match>
                                    <Match when={user.status === "active"}>
                                      <Button
                                        size="sm"
                                        variant="danger"
                                        disabled={acting() === user.id}
                                        onClick={() => setConfirm(user)}
                                      >
                                        Disable
                                      </Button>
                                    </Match>
                                    <Match when={user.status === "disabled"}>
                                      <Button
                                        size="sm"
                                        loading={acting() === user.id}
                                        onClick={() => setStatus(user, "active")}
                                      >
                                        Enable
                                      </Button>
                                    </Match>
                                  </Switch>
                                </Show>
                              </td>
                            </tr>
                          );
                        }}
                      </For>
                    </tbody>
                  </table>
                </TableWrap>
              </Show>
            )}
          </Match>
          <Match when={users.loading}>
            <Loading />
          </Match>
        </Switch>
      </Card>

      <Modal open={inviting()} onClose={() => setInviting(false)} title="Invite someone">
        <InviteForm
          onCancel={() => setInviting(false)}
          onIssued={(result) => {
            setInviting(false);
            setIssued(result);
            void refetch();
          }}
        />
      </Modal>

      <Modal open={issued() !== null} onClose={() => setIssued(null)} title="Invite link" wide>
        <Show when={issued()}>{(result) => <InviteLink issued={result()} onDone={() => setIssued(null)} />}</Show>
      </Modal>

      <Modal open={confirm() !== null} onClose={() => setConfirm(null)} title="Disable this account?">
        <Show when={confirm()}>
          {(user) => (
            <>
              <p class="text-sm text-ink-600">
                {user().full_name || user().email} is signed out on every device at once and cannot sign in again until
                you enable the account. Their past work and audit trail stay intact.
              </p>
              <div class="mt-6 flex justify-end gap-2">
                <Button onClick={() => setConfirm(null)}>Keep active</Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    const target = user();
                    setConfirm(null);
                    void setStatus(target, "disabled");
                  }}
                >
                  Disable account
                </Button>
              </div>
            </>
          )}
        </Show>
      </Modal>
    </>
  );
}
