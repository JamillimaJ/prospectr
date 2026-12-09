import { createEffect, createSignal, For, type JSX, type ParentProps, Show, splitProps } from "solid-js";
import { copyText } from "../lib/format";
import type { Meta } from "../lib/api";
import type { Severity } from "../lib/types";
import { Icon } from "./Icon";

/* ---------- Button ---------- */

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
  loading?: boolean;
};

const BUTTON_VARIANT = {
  primary: "bg-teal-700 text-white hover:bg-teal-800",
  secondary: "border border-ink-200 bg-surface text-ink-900 hover:bg-ink-50",
  danger: "border border-critical/30 bg-surface text-critical hover:bg-critical-tint",
  ghost: "text-ink-700 hover:bg-ink-100",
};

export function Button(props: ButtonProps) {
  const [local, rest] = splitProps(props, ["variant", "size", "loading", "class", "children", "disabled"]);
  return (
    <button
      type="button"
      {...rest}
      disabled={local.disabled || local.loading}
      aria-busy={local.loading ? "true" : undefined}
      class={`inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
        local.size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm"
      } ${BUTTON_VARIANT[local.variant ?? "secondary"]} ${local.class ?? ""}`}
    >
      <Show when={local.loading}>
        <Spinner size={14} />
      </Show>
      {local.children}
    </button>
  );
}

export function Spinner(props: { size?: number; class?: string }) {
  return (
    <svg
      width={props.size ?? 18}
      height={props.size ?? 18}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      class={`shrink-0 animate-spin ${props.class ?? ""}`}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="3" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
    </svg>
  );
}

/* ---------- Form controls ---------- */

const CONTROL =
  "rounded-md border border-ink-200 bg-surface px-3 text-ink-900 placeholder:text-ink-400 " +
  "focus:border-teal-600 focus:ring-2 focus:ring-teal-600/25 focus:outline-none disabled:bg-ink-50 disabled:text-ink-500 " +
  "aria-[invalid=true]:border-critical";

/** A full-width form control. */
export const INPUT = `${CONTROL} h-10 w-full text-sm`;
/** A compact control for table rows and card headers. Give it a width. */
export const INPUT_SM = `${CONTROL} h-8 text-[13px]`;

export function Field(props: ParentProps<{ label: string; for: string; error?: string; hint?: string; class?: string }>) {
  return (
    <div class={props.class}>
      <label for={props.for} class="mb-1.5 block text-[13px] font-medium text-ink-800">
        {props.label}
      </label>
      {props.children}
      <Show when={props.error}>
        <p id={`${props.for}-error`} role="alert" class="mt-1.5 text-[13px] text-critical">
          {props.error}
        </p>
      </Show>
      <Show when={props.hint && !props.error}>
        <p class="mt-1.5 text-[13px] text-ink-500">{props.hint}</p>
      </Show>
    </div>
  );
}

/* ---------- Surfaces ---------- */

export function Card(props: ParentProps<{ class?: string; title?: string; action?: JSX.Element; flush?: boolean }>) {
  return (
    <section class={`rounded-lg border border-ink-200 bg-surface shadow-card ${props.class ?? ""}`}>
      <Show when={props.title}>
        <header class="flex min-h-14 items-center justify-between gap-3 border-b border-ink-100 px-5 py-3">
          <h2 class="text-[15px] font-semibold text-ink-900">{props.title}</h2>
          {props.action}
        </header>
      </Show>
      <div class={props.flush ? "" : "p-5"}>{props.children}</div>
    </section>
  );
}

export function PageHeader(props: { title: string; description?: string; action?: JSX.Element }) {
  return (
    <div class="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div class="min-w-0">
        <h1 class="font-display text-[26px] leading-8 font-semibold tracking-tight text-ink-900">{props.title}</h1>
        <Show when={props.description}>
          <p class="mt-1 max-w-2xl text-sm text-ink-500">{props.description}</p>
        </Show>
      </div>
      <Show when={props.action}>
        <div class="flex shrink-0 items-center gap-2">{props.action}</div>
      </Show>
    </div>
  );
}

/* ---------- Badges ---------- */

export type Tone = "neutral" | "success" | "critical" | "high" | "medium" | "low" | "teal";

const TONE: Record<Tone, string> = {
  neutral: "bg-ink-100 text-ink-700",
  success: "bg-success-tint text-success",
  critical: "bg-critical-tint text-critical",
  high: "bg-high-tint text-high",
  medium: "bg-medium-tint text-medium",
  low: "bg-low-tint text-low",
  teal: "bg-teal-100 text-teal-900",
};

export function Badge(props: ParentProps<{ tone?: Tone; class?: string }>) {
  return (
    <span
      class={`inline-flex h-[22px] items-center rounded-full px-2 text-xs font-medium whitespace-nowrap ${TONE[props.tone ?? "neutral"]} ${props.class ?? ""}`}
    >
      {props.children}
    </span>
  );
}

const STATUS_TONE: Record<string, Tone> = {
  queued: "neutral",
  running: "low",
  completed: "success",
  failed: "critical",
  cancelled: "neutral",
  paused: "medium",
  new: "low",
  contacted: "teal",
  qualified: "success",
  closed: "neutral",
  spam: "critical",
  invited: "medium",
  active: "success",
  disabled: "neutral",
  granted: "success",
  denied: "neutral",
  withdrawn: "medium",
};

export function StatusBadge(props: { status: string }) {
  return (
    <Badge tone={STATUS_TONE[props.status] ?? "neutral"}>
      {props.status.charAt(0).toUpperCase() + props.status.slice(1)}
    </Badge>
  );
}

export function SeverityBadge(props: { severity: Severity; count?: number }) {
  return (
    <Badge tone={props.severity}>
      <Show when={props.count !== undefined}>
        <span class="tabular mr-1 font-mono">{props.count}</span>
      </Show>
      {props.severity}
    </Badge>
  );
}

/* ---------- States ---------- */

export function Loading(props: { label?: string }) {
  return (
    <div role="status" class="flex items-center justify-center gap-2.5 px-5 py-12 text-sm text-ink-500">
      <Spinner />
      {props.label ?? "Loading"}
    </div>
  );
}

export function Empty(props: { title: string; body?: string; action?: JSX.Element }) {
  return (
    <div class="px-5 py-12 text-center">
      <p class="text-sm font-medium text-ink-800">{props.title}</p>
      <Show when={props.body}>
        <p class="mx-auto mt-1 max-w-md text-sm text-ink-500">{props.body}</p>
      </Show>
      <Show when={props.action}>
        <div class="mt-4 flex justify-center">{props.action}</div>
      </Show>
    </div>
  );
}

export function Notice(props: ParentProps<{ tone?: "critical" | "success" | "medium" | "low"; class?: string }>) {
  const tone = () => props.tone ?? "critical";
  return (
    <div
      role={tone() === "critical" ? "alert" : "status"}
      class={`flex items-start gap-2.5 rounded-md px-3.5 py-3 text-sm ${TONE[tone()]} ${props.class ?? ""}`}
    >
      <Icon name={tone() === "success" ? "check" : "alert"} size={16} class="mt-0.5" />
      <div class="min-w-0 flex-1">{props.children}</div>
    </div>
  );
}

export function LoadError(props: { error: unknown; onRetry?: () => void }) {
  return (
    <div class="px-5 py-10 text-center">
      <p class="text-sm font-medium text-ink-800">This did not load</p>
      <p class="mt-1 text-sm text-ink-500">
        {props.error instanceof Error ? props.error.message : "Something went wrong."}
      </p>
      <Show when={props.onRetry}>
        <Button class="mt-4" size="sm" onClick={() => props.onRetry?.()}>
          Try again
        </Button>
      </Show>
    </div>
  );
}

/* ---------- Table helpers ---------- */

export const TH = "px-5 py-2.5 text-left text-xs font-medium tracking-wide text-ink-500 uppercase whitespace-nowrap";
export const TD = "px-5 py-3 align-middle text-sm text-ink-800";

export function TableWrap(props: ParentProps) {
  // relative: screen-reader-only labels inside a wide table are absolutely positioned, and
  // without a positioned ancestor they escape this scroller and widen the whole page.
  return <div class="relative overflow-x-auto">{props.children}</div>;
}

export function Pagination(props: { meta?: Meta; onPage: (page: number) => void }) {
  const total = () => props.meta?.total ?? 0;
  const size = () => props.meta?.page_size ?? 25;
  const page = () => props.meta?.page ?? 1;
  const pages = () => Math.max(1, Math.ceil(total() / size()));
  return (
    <Show when={total() > 0}>
      <div class="flex items-center justify-between gap-3 border-t border-ink-100 px-5 py-3 text-[13px] text-ink-500">
        <span class="tabular">
          {(page() - 1) * size() + 1} to {Math.min(total(), page() * size())} of {total()}
        </span>
        <Show when={pages() > 1}>
          <div class="flex items-center gap-2">
            <Button size="sm" disabled={page() <= 1} onClick={() => props.onPage(page() - 1)}>
              Previous
            </Button>
            <span class="tabular">
              Page {page()} of {pages()}
            </span>
            <Button size="sm" disabled={page() >= pages()} onClick={() => props.onPage(page() + 1)}>
              Next
            </Button>
          </div>
        </Show>
      </div>
    </Show>
  );
}

/* ---------- Tabs ---------- */

export function Tabs<T extends string>(props: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={props.label} class="flex gap-1 overflow-x-auto border-b border-ink-200">
      <For each={props.options}>
        {(option) => (
          <button
            type="button"
            role="tab"
            aria-selected={props.value === option.value}
            onClick={() => props.onChange(option.value)}
            class={`-mb-px flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors ${
              props.value === option.value
                ? "border-teal-700 text-ink-900"
                : "border-transparent text-ink-500 hover:text-ink-800"
            }`}
          >
            {option.label}
            <Show when={option.count !== undefined}>
              <span class="tabular rounded-full bg-ink-100 px-1.5 font-mono text-[11px] leading-[18px] text-ink-600">
                {option.count}
              </span>
            </Show>
          </button>
        )}
      </For>
    </div>
  );
}

/* ---------- Modal ---------- */

export function Modal(props: ParentProps<{ open: boolean; onClose: () => void; title: string; wide?: boolean }>) {
  let dialog!: HTMLDialogElement;
  createEffect(() => {
    if (props.open && !dialog.open) dialog.showModal();
    else if (!props.open && dialog.open) dialog.close();
  });
  return (
    <dialog
      ref={dialog}
      aria-label={props.title}
      onClose={() => props.open && props.onClose()}
      onClick={(event) => event.target === dialog && props.onClose()}
      class={`m-auto w-[calc(100vw-2rem)] rounded-lg bg-surface p-0 text-ink-900 shadow-overlay backdrop:bg-ink-950/55 ${
        props.wide ? "max-w-2xl" : "max-w-md"
      }`}
    >
      <Show when={props.open}>
        <header class="flex items-center justify-between gap-3 border-b border-ink-100 py-3 pr-3 pl-5">
          <h2 class="text-base font-semibold">{props.title}</h2>
          <button
            type="button"
            onClick={() => props.onClose()}
            class="grid size-8 place-items-center rounded-md text-ink-500 hover:bg-ink-100 hover:text-ink-900"
          >
            <Icon name="close" />
            <span class="sr-only">Close</span>
          </button>
        </header>
        <div class="max-h-[calc(100dvh-9rem)] overflow-y-auto p-5">{props.children}</div>
      </Show>
    </dialog>
  );
}

/* ---------- Copy ---------- */

export function CopyButton(props: { text: string; label?: string; size?: "sm" | "md" }) {
  const [copied, setCopied] = createSignal(false);
  const copy = async () => {
    if (await copyText(props.text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };
  return (
    <Button size={props.size ?? "sm"} onClick={copy}>
      <Icon name={copied() ? "check" : "copy"} size={15} />
      <span aria-live="polite">{copied() ? "Copied" : (props.label ?? "Copy")}</span>
    </Button>
  );
}

/* ---------- Definition rows ---------- */

export function Row(props: ParentProps<{ label: string }>) {
  return (
    <div class="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-2 text-sm">
      <dt class="text-ink-500">{props.label}</dt>
      <dd class="min-w-0 break-words text-ink-900">{props.children}</dd>
    </div>
  );
}
