import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useNavigate, useSearchParams } from "@solidjs/router";
import { createEffect, createSignal, Show } from "solid-js";
import { Icon } from "../components/Icon";
import { AuthFrame } from "../components/security";
import { Button, Field, INPUT, Notice } from "../components/ui";
import { api, ApiError, messageOf } from "../lib/api";
import { loadMe, me, ready } from "../lib/session";
import type { Challenge } from "../lib/types";

/** Only follow a same-app path, never an absolute URL handed in through the query string. */
function safeNext(value: unknown): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export default function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = createSignal<"passkey" | "code">("passkey");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [fields, setFields] = createSignal<Record<string, string>>({});
  const [email, setEmail] = createSignal("");
  const [code, setCode] = createSignal("");

  // Read the destination once. Reading it again after navigating would see the new
  // page's empty query string and bounce the person on to the dashboard.
  const destination = safeNext(params.next);

  // The one place that leaves this page: as soon as a profile exists, whether it was
  // already there on arrival or has just been loaded by a successful sign-in.
  createEffect(() => {
    if (ready() && me()) navigate(destination, { replace: true });
  });

  const withPasskey = async () => {
    setError("");
    setBusy(true);
    try {
      const challenge = await api.post<Challenge<PublicKeyCredentialRequestOptionsJSON>>("/auth/passkey/login/options");
      const credential = await startAuthentication({ optionsJSON: challenge.options });
      await api.post("/auth/passkey/login/verify", { challenge_id: challenge.challenge_id, credential });
      await loadMe();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const withCode = async (event: SubmitEvent) => {
    event.preventDefault();
    setError("");
    setFields({});
    setBusy(true);
    try {
      await api.post("/auth/totp/login", { email: email().trim(), code: code().trim() });
      await loadMe();
    } catch (err) {
      if (err instanceof ApiError && err.code === "VALIDATION_ERROR") setFields(err.fieldErrors());
      else setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title="Sign in" lead="Access is by invitation. There is no password to remember.">
      <Show when={error()}>
        <Notice class="mb-5">{error()}</Notice>
      </Show>
      <Show
        when={mode() === "passkey"}
        fallback={
          <form onSubmit={withCode} novalidate>
            <Field label="Work email" for="email" error={fields().email}>
              <input
                id="email"
                type="email"
                class={INPUT}
                autocomplete="username"
                required
                aria-invalid={fields().email ? "true" : undefined}
                value={email()}
                onInput={(event) => setEmail(event.currentTarget.value)}
              />
            </Field>
            <Field
              label="Authenticator or recovery code"
              for="code"
              class="mt-4"
              error={fields().code}
              hint="Six digits from your app, or one of your recovery codes."
            >
              <input
                id="code"
                class={`${INPUT} tabular font-mono`}
                autocomplete="one-time-code"
                required
                aria-invalid={fields().code ? "true" : undefined}
                value={code()}
                onInput={(event) => setCode(event.currentTarget.value)}
              />
            </Field>
            <Button type="submit" variant="primary" class="mt-6 w-full" loading={busy()}>
              Sign in
            </Button>
            <Button variant="ghost" class="mt-2 w-full" onClick={() => (setError(""), setMode("passkey"))}>
              Use a passkey instead
            </Button>
          </form>
        }
      >
        <Button variant="primary" class="w-full" loading={busy()} onClick={withPasskey}>
          <Icon name="key" />
          Sign in with a passkey
        </Button>
        <p class="mt-3 text-center text-[13px] text-ink-500">
          Your device asks for a fingerprint, face or PIN. Nothing is typed.
        </p>
        <div class="my-6 flex items-center gap-3 text-xs text-ink-400">
          <span class="h-px flex-1 bg-ink-200" />
          or
          <span class="h-px flex-1 bg-ink-200" />
        </div>
        <Button class="w-full" onClick={() => (setError(""), setMode("code"))}>
          Use an authenticator code
        </Button>
      </Show>
    </AuthFrame>
  );
}
