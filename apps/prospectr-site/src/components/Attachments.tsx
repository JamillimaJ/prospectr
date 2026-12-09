import { createSignal, For, Match, onCleanup, Show, Switch, type JSX } from "solid-js";
import { createStore, produce } from "solid-js/store";
import { ApiError, publicApi, rateLimitMessage } from "~/lib/api";
import { submitWithFormToken, type FormTokenSource } from "~/lib/formToken";

/*
 * Optional attachments for an enquiry (FR-WEB-033): a project brief, a screenshot, a
 * price list. Each file uploads the moment it is chosen, shows its own progress and
 * its own error, and can be removed. The form sends the ids of the files that made it.
 *
 * The limits here mirror the server's, so most mistakes are caught before any bytes
 * leave the browser. The server still checks and scans everything.
 */

export const MAX_FILES = 3;
export const MAX_BYTES = 10 * 1024 * 1024;
const EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "webp", "docx", "xlsx", "txt"] as const;
const ACCEPT = EXTENSIONS.map((e) => `.${e}`).join(",");
const TYPES_TEXT = "PDF, PNG, JPG, WebP, DOCX, XLSX or TXT";

type Status = "uploading" | "done" | "error";

interface Item {
  key: number;
  name: string;
  size: number;
  status: Status;
  /** 0 to 100 while uploading. */
  percent: number;
  id?: string;
  error?: string;
}

interface AttachmentsProps {
  idPrefix: string;
  tokens: FormTokenSource;
  /** Called whenever the set of uploaded ids, or whether anything is still uploading, changes. */
  onChange: (ids: string[], uploading: boolean) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function uploadErrorText(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "FILE_TOO_LARGE":
        return "This file is larger than 10 MB.";
      case "FILE_TYPE_NOT_ALLOWED":
        return `This type of file is not accepted. Use ${TYPES_TEXT}.`;
      case "FILE_REJECTED":
        return "This file did not pass our safety scan, so it was not kept.";
      case "RATE_LIMITED":
        return rateLimitMessage(err.retryAfterSeconds);
      default:
        return err.message;
    }
  }
  return "The upload failed. Remove the file and try again.";
}

export function Attachments(props: AttachmentsProps): JSX.Element {
  const [items, setItems] = createStore<Item[]>([]);
  const [notice, setNotice] = createSignal("");
  const [announce, setAnnounce] = createSignal("");
  const controllers = new Map<number, AbortController>();
  let nextKey = 1;
  let inputEl: HTMLInputElement | undefined;

  onCleanup(() => controllers.forEach((c) => c.abort()));

  const inputId = `${props.idPrefix}-attachments`;
  const kept = (): Item[] => items.filter((i) => i.status !== "error");
  const full = (): boolean => kept().length >= MAX_FILES;

  function publish(): void {
    props.onChange(
      items.filter((i) => i.status === "done" && i.id).map((i) => i.id as string),
      items.some((i) => i.status === "uploading"),
    );
  }

  function patch(key: number, change: Partial<Item>): void {
    setItems(
      (i) => i.key === key,
      produce((item) => Object.assign(item, change)),
    );
  }

  async function upload(key: number, file: File): Promise<void> {
    const controller = new AbortController();
    controllers.set(key, controller);
    try {
      const saved = await submitWithFormToken(props.tokens, (token) =>
        publicApi.uploadFile(file, token, (fraction) => patch(key, { percent: Math.round(fraction * 100) }), controller.signal),
      );
      patch(key, { status: "done", percent: 100, id: saved.id });
      setAnnounce(`${file.name} uploaded.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const text = uploadErrorText(err);
      patch(key, { status: "error", error: text });
      setAnnounce(`${file.name} was not uploaded. ${text}`);
    } finally {
      controllers.delete(key);
      publish();
    }
  }

  function add(files: FileList | null): void {
    setNotice("");
    if (!files || files.length === 0) return;
    let room = MAX_FILES - kept().length;
    const skipped: string[] = [];
    for (const file of Array.from(files)) {
      if (room <= 0) {
        skipped.push(file.name);
        continue;
      }
      const key = nextKey++;
      const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
      const base: Item = { key, name: file.name, size: file.size, status: "uploading", percent: 0 };
      if (!(EXTENSIONS as readonly string[]).includes(extension)) {
        setItems(items.length, { ...base, status: "error", error: `This type of file is not accepted. Use ${TYPES_TEXT}.` });
      } else if (file.size > MAX_BYTES) {
        setItems(items.length, { ...base, status: "error", error: "This file is larger than 10 MB." });
      } else if (file.size === 0) {
        setItems(items.length, { ...base, status: "error", error: "This file is empty." });
      } else {
        room -= 1;
        setItems(items.length, base);
        void upload(key, file);
      }
    }
    if (skipped.length > 0) setNotice(`Only ${MAX_FILES} files can be attached. Not added: ${skipped.join(", ")}.`);
    // Let the same file be chosen again after it is removed.
    if (inputEl) inputEl.value = "";
    publish();
  }

  function remove(key: number, name: string): void {
    controllers.get(key)?.abort();
    controllers.delete(key);
    setItems((list) => list.filter((i) => i.key !== key));
    setNotice("");
    setAnnounce(`${name} removed.`);
    publish();
    inputEl?.focus();
  }

  return (
    <div>
      <label for={inputId} class="field-label">
        Attach a brief <span class="font-normal text-ink-600">(optional)</span>
      </label>
      <input
        ref={inputEl}
        id={inputId}
        type="file"
        multiple
        accept={ACCEPT}
        disabled={full()}
        aria-describedby={`${inputId}-hint`}
        class="block w-full cursor-pointer rounded-md border border-dashed border-ink-400 bg-surface text-sm text-ink-800 file:mr-3 file:min-h-11 file:cursor-pointer file:border-0 file:border-r file:border-solid file:border-ink-300 file:bg-ink-50 file:px-4 file:text-sm file:font-semibold file:text-ink-950 hover:border-ink-600 disabled:cursor-not-allowed disabled:opacity-60"
        onChange={(e) => add(e.currentTarget.files)}
      />
      <p id={`${inputId}-hint`} class="field-hint">
        Up to {MAX_FILES} files, 10 MB each. {TYPES_TEXT}. Files upload as soon as you choose them.
      </p>
      <Show when={notice()}>
        <p class="field-error">{notice()}</p>
      </Show>

      <Show when={items.length > 0}>
        <ul class="mt-3 grid gap-2" aria-label="Attached files">
          <For each={items}>
            {(item) => (
              <li
                class="flex items-start gap-3 rounded-md border bg-surface px-3 py-2.5"
                classList={{ "border-ink-200": item.status !== "error", "border-critical/40 bg-critical-tint": item.status === "error" }}
                data-status={item.status}
              >
                <div class="min-w-0 flex-1">
                  <p class="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span class="break-all font-medium text-ink-950">{item.name}</span>
                    <span class="num text-xs text-ink-600">{formatSize(item.size)}</span>
                  </p>
                  <Switch>
                    <Match when={item.status === "uploading"}>
                      <div class="mt-1.5 flex items-center gap-2">
                        <progress class="upload-progress h-1.5 flex-1" max="100" value={item.percent} aria-label={`Uploading ${item.name}`} />
                        <span class="num w-10 text-right text-xs text-ink-700">{item.percent}%</span>
                      </div>
                    </Match>
                    <Match when={item.status === "done"}>
                      <p class="mt-0.5 text-xs font-medium text-success">Uploaded</p>
                    </Match>
                    <Match when={item.status === "error"}>
                      <p class="mt-0.5 text-xs font-medium text-critical">Not uploaded. {item.error}</p>
                    </Match>
                  </Switch>
                </div>
                <button
                  type="button"
                  class="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-ink-300 bg-surface text-ink-800 hover:border-ink-600 hover:text-ink-950"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => remove(item.key, item.name)}
                >
                  <svg viewBox="0 0 16 16" class="size-3.5" fill="none" aria-hidden="true">
                    <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
                  </svg>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <p class="sr-only" role="status" aria-live="polite">
        {announce()}
      </p>
    </div>
  );
}
