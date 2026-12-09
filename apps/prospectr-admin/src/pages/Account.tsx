import { startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { createResource, createSignal, For, Show } from "solid-js";
import { Icon } from "../components/Icon";
import { RecoveryCodes, TotpEnrol } from "../components/security";
import { toast } from "../components/toast";
import { Badge, Button, Card, Field, INPUT, Loading, Modal, Notice, PageHeader, Row } from "../components/ui";
import { api, ApiError, messageOf } from "../lib/api";
import { ago, fmtDateTime } from "../lib/format";
import { loadMe, me } from "../lib/session";
import type { Challenge, Passkey, SessionRow } from "../lib/types";

const cancelled = (err: unknown) => err instanceof ApiError && err.code === "STEP_UP_CANCELLED";

/** A short label for a session's browser, read from its user agent. */
function device(agent: string | null): string {
  if (!agent) return "Unknown device";
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox\//.test(agent)
      ? "Firefox"
      : /Chrome\//.test(agent)
        ? "Chrome"
        : /Safari\//.test(agent)
          ? "Safari"
          : "Browser";
  const system = /Windows/.test(agent)
    ? "Windows"
    : /Android/.test(agent)
      ? "Android"
      : /iPhone|iPad/.test(agent)
        ? "iOS"
        : /Mac OS X/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : "";
  return system ? `${browser} on ${system}` : browser;
}

function Passkeys() {
  const [keys, { refetch }] = createResource(() => api.get<Passkey[]>("/auth/passkeys"));
  const [naming, setNaming] = createSignal(false);
  const [name, setName] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [removing, setRemoving] = createSignal<Passkey | null>(null);

  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const challenge = await api.post<Challenge<PublicKeyCredentialCreationOptionsJSON>>("/auth/passkeys/options");
      const credential = await startRegistration({ optionsJSON: challenge.options });
      await api.post("/auth/passkeys/verify", {
        challenge_id: challenge.challenge_id,
        credential,
        name: name().trim() || undefined,
      });
      toast.success("Passkey added");
      setNaming(false);
      setName("");
      await Promise.all([refetch(), loadMe()]);
    } catch (err) {
      if (!cancelled(err)) setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (key: Passkey) => {
    setRemoving(null);
    try {
      await api.delete(`/auth/passkeys/${key.id}`);
      toast.success("Passkey removed");
      await Promise.all([refetch(), loadMe()]);
    } catch (err) {
      if (!cancelled(err)) toast.error(err);
    }
  };

  return (
    <Card
      title="Passkeys"
      flush
      action={
        <Button size="sm" onClick={() => (setError(""), setNaming(true))}>
          <Icon name="plus" size={15} />
          Add a passkey
        </Button>
      }
    >
      <Show when={!keys.loading} fallback={<Loading />}>
        <Show
          when={(keys.latest ?? []).length > 0}
          fallback={
            <p class="px-5 py-5 text-sm text-ink-600">
              No passkey yet. Add one to sign in with a fingerprint, face or device PIN. It cannot be phished.
            </p>
          }
        >
          <ul class="divide-y divide-ink-100">
            <For each={keys.latest}>
              {(key) => (
                <li class="flex items-center justify-between gap-4 px-5 py-3">
                  <div class="flex min-w-0 items-center gap-3">
                    <Icon name="key" class="text-ink-400" />
                    <div class="min-w-0">
                      <p class="truncate text-sm font-medium text-ink-900">{key.name}</p>
                      <p class="text-[13px] text-ink-500">
                        Added {fmtDateTime(key.created_at)}
                        {key.last_used_at ? `, last used ${ago(key.last_used_at)}` : ", never used"}
                      </p>
                    </div>
                  </div>
                  <Button size="sm" variant="danger" onClick={() => setRemoving(key)}>
                    Remove
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>

      <Modal open={naming()} onClose={() => setNaming(false)} title="Add a passkey">
        <form onSubmit={add}>
          <Show when={error()}>
            <Notice class="mb-4">{error()}</Notice>
          </Show>
          <Field label="Name for this passkey" for="passkey-name" hint="Something you will recognise, such as Work laptop.">
            <input
              id="passkey-name"
              class={INPUT}
              maxlength={60}
              placeholder="Work laptop"
              value={name()}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </Field>
          <div class="mt-6 flex justify-end gap-2">
            <Button onClick={() => setNaming(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={busy()}>
              Continue
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={removing() !== null} onClose={() => setRemoving(null)} title="Remove this passkey?">
        <Show when={removing()}>
          {(key) => (
            <>
              <p class="text-sm text-ink-600">
                "{key().name}" stops working for sign-in straight away. The passkey may still show in your device's
                password manager, where you can delete it.
              </p>
              <div class="mt-6 flex justify-end gap-2">
                <Button onClick={() => setRemoving(null)}>Keep it</Button>
                <Button variant="danger" onClick={() => remove(key())}>
                  Remove passkey
                </Button>
              </div>
            </>
          )}
        </Show>
      </Modal>
    </Card>
  );
}

function Authenticator() {
  const [setup, setSetup] = createSignal<{ secret: string; otpauth_uri: string } | null>(null);
  const [code, setCode] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [confirmOff, setConfirmOff] = createSignal(false);

  const begin = async () => {
    setError("");
    setCode("");
    setBusy(true);
    try {
      setSetup(await api.post<{ secret: string; otpauth_uri: string }>("/auth/totp/setup"));
    } catch (err) {
      if (!cancelled(err)) toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (event: SubmitEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.post("/auth/totp/confirm", { code: code().trim() });
      toast.success("Authenticator app turned on");
      setSetup(null);
      await loadMe();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setConfirmOff(false);
    try {
      await api.delete("/auth/totp");
      toast.success("Authenticator app turned off");
      await loadMe();
    } catch (err) {
      if (!cancelled(err)) toast.error(err);
    }
  };

  return (
    <Card title="Authenticator app">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="min-w-0">
          <p class="flex items-center gap-2 text-sm font-medium text-ink-900">
            Six-digit codes
            <Badge tone={me()?.has_totp ? "success" : "neutral"}>{me()?.has_totp ? "On" : "Off"}</Badge>
          </p>
          <p class="mt-1 max-w-xl text-sm text-ink-500">
            The fallback for a device without your passkey. On its own it is a single factor, so keep a passkey as your
            everyday sign-in.
          </p>
        </div>
        <Show
          when={me()?.has_totp}
          fallback={
            <Button loading={busy() && !setup()} onClick={begin}>
              Turn on
            </Button>
          }
        >
          <Button variant="danger" onClick={() => setConfirmOff(true)}>
            Turn off
          </Button>
        </Show>
      </div>

      <Modal open={setup() !== null} onClose={() => setSetup(null)} title="Set up an authenticator app" wide>
        <Show when={setup()}>
          {(data) => (
            <form onSubmit={confirm} novalidate>
              <Show when={error()}>
                <Notice class="mb-4">{error()}</Notice>
              </Show>
              <TotpEnrol secret={data().secret} uri={data().otpauth_uri} />
              <Field label="Code from the app" for="totp-code" class="mt-4">
                <input
                  id="totp-code"
                  class={`${INPUT} tabular font-mono tracking-widest`}
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  maxlength={6}
                  placeholder="000000"
                  required
                  value={code()}
                  onInput={(event) => setCode(event.currentTarget.value)}
                />
              </Field>
              <div class="mt-6 flex justify-end gap-2">
                <Button onClick={() => setSetup(null)}>Cancel</Button>
                <Button type="submit" variant="primary" loading={busy()} disabled={code().trim().length !== 6}>
                  Turn on
                </Button>
              </div>
            </form>
          )}
        </Show>
      </Modal>

      <Modal open={confirmOff()} onClose={() => setConfirmOff(false)} title="Turn off the authenticator app?">
        <p class="text-sm text-ink-600">
          Codes from your app stop working. You will sign in with a passkey only, so make sure you have one on a device
          you keep.
        </p>
        <div class="mt-6 flex justify-end gap-2">
          <Button onClick={() => setConfirmOff(false)}>Keep it on</Button>
          <Button variant="danger" onClick={turnOff}>
            Turn off
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

function Recovery() {
  const [left, { refetch }] = createResource(() => api.get<{ remaining: number }>("/auth/recovery-codes"));
  const [confirming, setConfirming] = createSignal(false);
  const [codes, setCodes] = createSignal<string[] | null>(null);
  const [busy, setBusy] = createSignal(false);

  const regenerate = async () => {
    setConfirming(false);
    setBusy(true);
    try {
      const result = await api.post<{ recovery_codes: string[] }>("/auth/recovery-codes");
      setCodes(result.recovery_codes);
      void refetch();
    } catch (err) {
      if (!cancelled(err)) toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Recovery codes">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="min-w-0">
          <p class="flex items-center gap-2 text-sm font-medium text-ink-900">
            Single-use codes
            <Show when={left.latest}>
              {(data) => (
                <Badge tone={data().remaining <= 2 ? "high" : "neutral"}>
                  <span class="tabular font-mono">{data().remaining}</span>&nbsp;left
                </Badge>
              )}
            </Show>
          </p>
          <p class="mt-1 max-w-xl text-sm text-ink-500">
            Your way back in if you lose every device. Each code works once. Making a new set cancels the old one.
          </p>
        </div>
        <Button loading={busy()} onClick={() => setConfirming(true)}>
          Make new codes
        </Button>
      </div>

      <Modal open={confirming()} onClose={() => setConfirming(false)} title="Replace your recovery codes?">
        <p class="text-sm text-ink-600">
          Any codes you saved before stop working the moment the new set is made.
        </p>
        <div class="mt-6 flex justify-end gap-2">
          <Button onClick={() => setConfirming(false)}>Cancel</Button>
          <Button variant="primary" onClick={regenerate}>
            Make new codes
          </Button>
        </div>
      </Modal>

      {/* No dismiss on backdrop or Esc: the codes cannot be shown again. */}
      <Modal open={codes() !== null} onClose={() => undefined} title="Your new recovery codes" wide>
        <Show when={codes()}>{(list) => <RecoveryCodes codes={list()} onDone={() => setCodes(null)} doneLabel="Done" />}</Show>
      </Modal>
    </Card>
  );
}

function Sessions() {
  const [sessions, { refetch }] = createResource(() => api.get<SessionRow[]>("/auth/sessions"));
  const [revoking, setRevoking] = createSignal("");

  const revoke = async (session: SessionRow) => {
    setRevoking(session.id);
    try {
      await api.delete(`/auth/sessions/${session.id}`);
      toast.success("That device is signed out");
      await refetch();
    } catch (err) {
      toast.error(err);
    } finally {
      setRevoking("");
    }
  };

  return (
    <Card title="Where you are signed in" flush>
      <Show when={!sessions.loading || sessions.latest} fallback={<Loading />}>
        <ul class="divide-y divide-ink-100">
          <For each={sessions.latest}>
            {(session) => (
              <li class="flex items-center justify-between gap-4 px-5 py-3">
                <div class="min-w-0">
                  <p class="flex items-center gap-2 text-sm font-medium text-ink-900">
                    <span class="truncate">{device(session.user_agent)}</span>
                    <Show when={session.current}>
                      <Badge tone="teal">This device</Badge>
                    </Show>
                  </p>
                  <p class="text-[13px] text-ink-500">
                    <span class="tabular font-mono">{session.ip ?? "unknown address"}</span>, signed in with{" "}
                    {session.method === "totp" ? "a code" : session.method === "recovery" ? "a recovery code" : "a passkey"}
                    , active {ago(session.last_seen_at)}
                  </p>
                </div>
                <Show when={!session.current}>
                  <Button size="sm" variant="danger" loading={revoking() === session.id} onClick={() => revoke(session)}>
                    Sign out
                  </Button>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </Card>
  );
}

export default function Account() {
  return (
    <>
      <PageHeader title="Your account" description="How you sign in, and where you are signed in now." />
      <div class="space-y-6">
        <Card title="Profile">
          <dl class="divide-y divide-ink-100">
            <Row label="Name">{me()?.full_name || "-"}</Row>
            <Row label="Email">{me()?.email}</Row>
            <Row label="Role">{me()?.role_label}</Row>
            <Row label="Workspace">{me()?.tenant.name}</Row>
          </dl>
          <p class="mt-3 text-[13px] text-ink-500">A Super Admin changes roles from the Team page.</p>
        </Card>
        <Passkeys />
        <Authenticator />
        <Recovery />
        <Sessions />
      </div>
    </>
  );
}
