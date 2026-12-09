import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { createSignal, Show } from "solid-js";
import { api, messageOf } from "../lib/api";
import { loadMe, me } from "../lib/session";
import type { Challenge } from "../lib/types";
import { Icon } from "./Icon";
import { Button, Field, INPUT, Modal, Notice } from "./ui";

/**
 * Sensitive actions need a fresh proof of identity. The API client calls
 * requestStepUp() when the server asks for one, then repeats the original request.
 */
const [pending, setPending] = createSignal<((ok: boolean) => void) | null>(null);

export function requestStepUp(): Promise<boolean> {
  // A second sensitive call while the prompt is open rides on the same answer.
  const existing = pending();
  if (existing) {
    return new Promise((resolve) => {
      setPending(() => (ok: boolean) => {
        existing(ok);
        resolve(ok);
      });
    });
  }
  return new Promise((resolve) => setPending(() => resolve));
}

export function StepUpDialog() {
  const [code, setCode] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal<"" | "passkey" | "totp">("");

  const finish = (ok: boolean) => {
    const resolve = pending();
    setPending(null);
    setCode("");
    setError("");
    setBusy("");
    resolve?.(ok);
  };

  const withPasskey = async () => {
    setError("");
    setBusy("passkey");
    try {
      const challenge = await api.post<Challenge<PublicKeyCredentialRequestOptionsJSON>>(
        "/auth/step-up/passkey/options",
      );
      const credential = await startAuthentication({ optionsJSON: challenge.options });
      await api.post("/auth/step-up/passkey/verify", { challenge_id: challenge.challenge_id, credential });
      await loadMe();
      finish(true);
    } catch (err) {
      setError(messageOf(err));
      setBusy("");
    }
  };

  const withCode = async (event: SubmitEvent) => {
    event.preventDefault();
    setError("");
    setBusy("totp");
    try {
      await api.post("/auth/step-up/totp", { code: code().trim() });
      await loadMe();
      finish(true);
    } catch (err) {
      setError(messageOf(err));
      setBusy("");
    }
  };

  return (
    <Modal open={pending() !== null} onClose={() => finish(false)} title="Confirm it is you">
      <p class="text-sm text-ink-600">
        This action changes access or security settings, so it needs a fresh confirmation. The confirmation lasts 10
        minutes.
      </p>
      <Show when={error()}>
        <Notice class="mt-4">{error()}</Notice>
      </Show>
      <Show when={(me()?.passkey_count ?? 0) > 0}>
        <Button
          variant="primary"
          class="mt-5 w-full"
          loading={busy() === "passkey"}
          disabled={busy() !== ""}
          onClick={withPasskey}
        >
          <Icon name="key" />
          Confirm with passkey
        </Button>
      </Show>
      <Show when={me()?.has_totp}>
        <form onSubmit={withCode} class="mt-5 border-t border-ink-100 pt-5 first:mt-0 first:border-0 first:pt-0">
          <Field label="Authenticator code" for="stepup-code">
            <input
              id="stepup-code"
              class={`${INPUT} tabular font-mono tracking-widest`}
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength={6}
              pattern="[0-9]{6}"
              placeholder="000000"
              required
              value={code()}
              onInput={(event) => setCode(event.currentTarget.value)}
            />
          </Field>
          <Button type="submit" class="mt-3 w-full" loading={busy() === "totp"} disabled={busy() !== ""}>
            Confirm with code
          </Button>
        </form>
      </Show>
    </Modal>
  );
}
