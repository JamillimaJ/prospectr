import { startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { A, useNavigate, useSearchParams } from "@solidjs/router";
import { createResource, createSignal, Match, Show, Switch } from "solid-js";
import { Icon } from "../components/Icon";
import { AuthFrame, RecoveryCodes, TotpEnrol } from "../components/security";
import { Button, Field, INPUT, Loading, Notice } from "../components/ui";
import { api, ApiError, messageOf } from "../lib/api";
import { loadMe } from "../lib/session";
import { type Challenge, ROLE_LABELS, type Role } from "../lib/types";

type Invite = { email: string; role: Role; full_name: string };
type Totp = { secret: string; otpauth_uri: string };

export default function AcceptInvite() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = () => (typeof params.token === "string" ? params.token : "");
  const base = () => `/auth/invites/${encodeURIComponent(token())}`;

  const [invite] = createResource(token, async (value) => {
    const found = await api.get<Invite>(`/auth/invites/${encodeURIComponent(value)}`);
    setName(found.full_name);
    return found;
  });

  const [name, setName] = createSignal("");
  const [nameError, setNameError] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal<"" | "passkey" | "totp-setup" | "totp-verify">("");
  const [totp, setTotp] = createSignal<Totp | null>(null);
  const [code, setCode] = createSignal("");
  const [codes, setCodes] = createSignal<string[] | null>(null);

  const checkName = () => {
    const ok = name().trim().length >= 2;
    setNameError(ok ? "" : "Enter your name so teammates can recognise you.");
    return ok;
  };

  const fail = (err: unknown) => {
    if (err instanceof ApiError && err.code === "VALIDATION_ERROR") {
      const fields = err.fieldErrors();
      if (fields.full_name) return setNameError(fields.full_name);
      if (fields.code) return setError(fields.code);
    }
    setError(messageOf(err));
  };

  const withPasskey = async () => {
    if (!checkName()) return;
    setError("");
    setBusy("passkey");
    try {
      const full_name = name().trim();
      const challenge = await api.post<Challenge<PublicKeyCredentialCreationOptionsJSON>>(
        `${base()}/passkey/options`,
        { full_name },
      );
      const credential = await startRegistration({ optionsJSON: challenge.options });
      const result = await api.post<{ recovery_codes: string[] }>(`${base()}/passkey/verify`, {
        challenge_id: challenge.challenge_id,
        credential,
        full_name,
      });
      setCodes(result.recovery_codes);
    } catch (err) {
      fail(err);
    } finally {
      setBusy("");
    }
  };

  const startTotp = async () => {
    if (!checkName()) return;
    setError("");
    setBusy("totp-setup");
    try {
      setTotp(await api.post<Totp>(`${base()}/totp/setup`));
    } catch (err) {
      fail(err);
    } finally {
      setBusy("");
    }
  };

  const verifyTotp = async (event: SubmitEvent) => {
    event.preventDefault();
    if (!checkName()) return;
    setError("");
    setBusy("totp-verify");
    try {
      const result = await api.post<{ recovery_codes: string[] }>(`${base()}/totp/verify`, {
        full_name: name().trim(),
        code: code().trim(),
      });
      setCodes(result.recovery_codes);
    } catch (err) {
      fail(err);
    } finally {
      setBusy("");
    }
  };

  const enter = async () => {
    await loadMe();
    navigate("/", { replace: true });
  };

  return (
    <Switch>
      <Match when={!token() || invite.error}>
        <AuthFrame title="This invite cannot be used">
          <p class="text-sm text-ink-600">
            The link is wrong, has expired, or was already used. Invites last 72 hours and work once. Ask a Super Admin
            to send a new one.
          </p>
          <A
            href="/login"
            class="mt-6 inline-flex h-10 w-full items-center justify-center rounded-md border border-ink-200 text-sm font-medium text-ink-900 hover:bg-ink-50"
          >
            Go to sign in
          </A>
        </AuthFrame>
      </Match>
      <Match when={invite.loading}>
        <AuthFrame title="Checking your invite">
          <Loading />
        </AuthFrame>
      </Match>
      <Match when={codes()}>
        {(list) => (
          <AuthFrame title="Keep your recovery codes" lead="Your account is ready. One last step." wide>
            <RecoveryCodes codes={list()} onDone={enter} doneLabel="Open Prospectr" />
          </AuthFrame>
        )}
      </Match>
      <Match when={invite()}>
        {(found) => (
          <AuthFrame
            title="Set up your account"
            lead={`You are joining as ${ROLE_LABELS[found().role]} with ${found().email}.`}
            wide
          >
            <Show when={error()}>
              <Notice class="mb-5">{error()}</Notice>
            </Show>
            <Field label="Your name" for="full_name" error={nameError()}>
              <input
                id="full_name"
                class={INPUT}
                autocomplete="name"
                maxlength={120}
                required
                aria-invalid={nameError() ? "true" : undefined}
                value={name()}
                onInput={(event) => setName(event.currentTarget.value)}
                onBlur={() => name() && checkName()}
              />
            </Field>

            <Show
              when={totp()}
              fallback={
                <>
                  <h2 class="mt-7 text-sm font-semibold text-ink-900">Choose how you sign in</h2>
                  <p class="mt-1 text-sm text-ink-500">
                    A passkey is the stronger choice: it cannot be phished and nothing is typed. You can add the other
                    method later.
                  </p>
                  <Button
                    variant="primary"
                    class="mt-4 w-full"
                    loading={busy() === "passkey"}
                    disabled={busy() !== ""}
                    onClick={withPasskey}
                  >
                    <Icon name="key" />
                    Create a passkey
                  </Button>
                  <Button
                    class="mt-2 w-full"
                    loading={busy() === "totp-setup"}
                    disabled={busy() !== ""}
                    onClick={startTotp}
                  >
                    Use an authenticator app instead
                  </Button>
                </>
              }
            >
              {(setup) => (
                <form onSubmit={verifyTotp} class="mt-6" novalidate>
                  <TotpEnrol secret={setup().secret} uri={setup().otpauth_uri} />
                  <Field label="Code from the app" for="code" class="mt-4">
                    <input
                      id="code"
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
                  <Button
                    type="submit"
                    variant="primary"
                    class="mt-5 w-full"
                    loading={busy() === "totp-verify"}
                    disabled={busy() !== "" || code().trim().length !== 6}
                  >
                    Finish setup
                  </Button>
                  <Button variant="ghost" class="mt-2 w-full" onClick={() => (setTotp(null), setError(""))}>
                    Back
                  </Button>
                </form>
              )}
            </Show>
          </AuthFrame>
        )}
      </Match>
    </Switch>
  );
}
