import QRCode from "qrcode";
import { createResource, createSignal, For, type ParentProps, Show } from "solid-js";
import { downloadText } from "../lib/format";
import { Brand } from "./Shell";
import { Icon } from "./Icon";
import { Button, CopyButton, Notice } from "./ui";

/** The frame around sign-in and invite screens. */
export function AuthFrame(props: ParentProps<{ title: string; lead?: string; wide?: boolean }>) {
  return (
    <div class="grid min-h-dvh place-items-center bg-ink-50 px-4 py-10">
      <main class={`w-full ${props.wide ? "max-w-lg" : "max-w-[26rem]"}`}>
        <div class="mb-6 flex justify-center">
          <Brand />
        </div>
        <div class="rounded-lg border border-ink-200 bg-surface p-6 shadow-card sm:p-8">
          <h1 class="font-display text-2xl font-semibold tracking-tight text-ink-900">{props.title}</h1>
          <Show when={props.lead}>
            <p class="mt-1.5 text-sm text-ink-500">{props.lead}</p>
          </Show>
          <div class="mt-6">{props.children}</div>
        </div>
      </main>
    </div>
  );
}

/** QR code plus the typed-in key, for adding the account to an authenticator app. */
export function TotpEnrol(props: { secret: string; uri: string }) {
  const [qr] = createResource(
    () => props.uri,
    (uri) => QRCode.toDataURL(uri, { margin: 1, width: 352, color: { dark: "#0e1a33", light: "#ffffff" } }),
  );
  const grouped = () => props.secret.replace(/(.{4})/g, "$1 ").trim();
  return (
    <div class="flex flex-col items-center gap-4 rounded-md border border-ink-200 bg-ink-50 p-4 sm:flex-row sm:items-start">
      <div class="size-44 shrink-0 rounded-md bg-white p-2">
        <Show when={qr()}>
          <img src={qr()} width="160" height="160" alt="QR code to add this account to an authenticator app" />
        </Show>
      </div>
      <div class="min-w-0 text-sm">
        <p class="text-ink-700">
          Scan this with an authenticator app such as Google Authenticator, 1Password or Authy. No camera? Enter the
          key by hand.
        </p>
        <p class="tabular mt-3 font-mono text-[13px] break-all text-ink-900">{grouped()}</p>
        <div class="mt-3">
          <CopyButton text={props.secret} label="Copy key" />
        </div>
      </div>
    </div>
  );
}

/** Recovery codes appear once. The person must say they kept them before moving on. */
export function RecoveryCodes(props: { codes: string[]; onDone: () => void; doneLabel?: string }) {
  const [kept, setKept] = createSignal(false);
  const text = () =>
    `Prospectr recovery codes\nEach code works once, in place of an authenticator code.\n\n${props.codes.join("\n")}\n`;
  return (
    <div>
      <Notice tone="medium">
        These codes are shown once. Each one signs you in a single time if you lose your passkey and authenticator.
      </Notice>
      <ul class="tabular mt-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-md border border-ink-200 bg-ink-50 p-4 font-mono text-sm text-ink-900">
        <For each={props.codes}>{(code) => <li>{code}</li>}</For>
      </ul>
      <div class="mt-3 flex flex-wrap gap-2">
        <CopyButton text={props.codes.join("\n")} label="Copy all" />
        <Button size="sm" onClick={() => downloadText("prospectr-recovery-codes.txt", text())}>
          <Icon name="download" size={15} />
          Download
        </Button>
      </div>
      <label class="mt-5 flex cursor-pointer items-start gap-2.5 text-sm text-ink-800">
        <input
          type="checkbox"
          class="mt-0.5 size-4 accent-teal-700"
          checked={kept()}
          onChange={(event) => setKept(event.currentTarget.checked)}
        />
        I have stored these codes somewhere safe
      </label>
      <Button variant="primary" class="mt-5 w-full" disabled={!kept()} onClick={() => props.onDone()}>
        {props.doneLabel ?? "Continue"}
      </Button>
    </div>
  );
}
