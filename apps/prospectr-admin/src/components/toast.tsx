import { createSignal, For } from "solid-js";
import { messageOf } from "../lib/api";
import { Icon } from "./Icon";

type Toast = { id: number; tone: "success" | "critical"; text: string };

const [toasts, setToasts] = createSignal<Toast[]>([]);
let nextId = 1;

function push(tone: Toast["tone"], text: string): void {
  const id = nextId++;
  setToasts((list) => [...list, { id, tone, text }]);
  setTimeout(() => dismiss(id), tone === "critical" ? 7000 : 4000);
}

function dismiss(id: number): void {
  setToasts((list) => list.filter((t) => t.id !== id));
}

export const toast = {
  success: (text: string) => push("success", text),
  error: (error: unknown) => push("critical", typeof error === "string" ? error : messageOf(error)),
};

export function Toaster() {
  return (
    <div
      aria-live="polite"
      class="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end"
    >
      <For each={toasts()}>
        {(item) => (
          <div class="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-md bg-ink-900 py-3 pr-2 pl-3.5 text-sm text-white shadow-raised">
            <Icon
              name={item.tone === "success" ? "check" : "alert"}
              size={16}
              class={`mt-0.5 ${item.tone === "success" ? "text-teal-300" : "text-[#ffb4ab]"}`}
            />
            <p class="min-w-0 flex-1 break-words">{item.text}</p>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              class="grid size-6 place-items-center rounded text-ink-300 hover:bg-white/10 hover:text-white"
            >
              <Icon name="close" size={14} />
              <span class="sr-only">Dismiss</span>
            </button>
          </div>
        )}
      </For>
    </div>
  );
}
