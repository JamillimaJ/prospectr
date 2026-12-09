import { useNavigate } from "@solidjs/router";
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type JSX } from "solid-js";
import type { SearchEntry } from "~/content/search-index";
import { track } from "~/lib/analytics";

/*
 * Instant search (FR-WEB-009). The index is built from the typed content when the
 * site is bundled and loaded as its own chunk the first time the box takes focus,
 * so searching never calls a server.
 *
 * The markup follows the ARIA combobox pattern with a listbox popup: focus stays in
 * the input, the arrow keys move `aria-activedescendant`, Enter opens the active
 * result, Escape closes the list and then clears the box.
 */

const MAX_RESULTS = 8;
const TRACK_AFTER_MS = 1200;

interface Hit {
  entry: SearchEntry;
  /** A heading that matched, shown instead of the summary when the title did not match. */
  heading?: string;
  score: number;
}

function normalise(text: string): string {
  return text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
}

/** Every word of the query must appear somewhere in the entry. Title matches rank first. */
export function searchEntries(entries: readonly SearchEntry[], query: string): Hit[] {
  const words = normalise(query).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length === 0) return [];
  const hits: Hit[] = [];
  for (const entry of entries) {
    const title = normalise(entry.title);
    const summary = normalise(entry.summary);
    const headings = entry.headings.map(normalise);
    const path = normalise(entry.path);
    let score = 0;
    let matchedHeading: string | undefined;
    let all = true;
    for (const word of words) {
      if (title.startsWith(word)) score += 12;
      else if (title.includes(` ${word}`)) score += 9;
      else if (title.includes(word)) score += 6;
      else {
        const at = headings.findIndex((h) => h.includes(word));
        if (at >= 0) {
          score += 4;
          matchedHeading ??= entry.headings[at];
        } else if (summary.includes(word)) score += 2;
        else if (path.includes(word)) score += 1;
        else {
          all = false;
          break;
        }
      }
    }
    if (all) hits.push({ entry, heading: matchedHeading, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title)).slice(0, MAX_RESULTS);
}

interface SearchBoxProps {
  /** Unique per instance: the header holds one for wide screens and one in the drawer. */
  id: string;
  /** Called after a result is opened, so a drawer can close. */
  onNavigate?: () => void;
  /** Receives the input element, for the "/" and Ctrl+K shortcuts. */
  inputRef?: (el: HTMLInputElement) => void;
  /** Lay the results out in the page flow instead of floating them (used inside the drawer). */
  inline?: boolean;
  class?: string;
}

export function SearchBox(props: SearchBoxProps): JSX.Element {
  const navigate = useNavigate();
  const [query, setQuery] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [active, setActive] = createSignal(-1);
  const [index, setIndex] = createSignal<readonly SearchEntry[] | null>(null);
  const [failed, setFailed] = createSignal(false);
  let rootEl: HTMLDivElement | undefined;
  let inputEl: HTMLInputElement | undefined;
  let trackTimer: ReturnType<typeof setTimeout> | undefined;
  let lastTracked = "";
  let loading = false;

  onCleanup(() => clearTimeout(trackTimer));

  function loadIndex(): void {
    if (index() || loading) return;
    loading = true;
    setFailed(false);
    import("~/content/search-index")
      .then((m) => setIndex(m.searchEntries))
      .catch(() => setFailed(true))
      .finally(() => {
        loading = false;
      });
  }

  const trimmed = (): string => query().trim();
  const hits = createMemo<Hit[]>(() => {
    const entries = index();
    return entries ? searchEntries(entries, trimmed()) : [];
  });

  // A new result list starts with nothing highlighted.
  createEffect(on(hits, () => setActive(-1), { defer: true }));

  function report(): void {
    const q = trimmed();
    if (q.length < 2 || q === lastTracked || !index()) return;
    lastTracked = q;
    track("search_used", { props: { query: q, value: String(hits().length) } });
  }

  // Count a search once the visitor pauses, not on every keystroke.
  createEffect(
    on(trimmed, () => {
      clearTimeout(trackTimer);
      trackTimer = setTimeout(report, TRACK_AFTER_MS);
    }),
  );

  function go(hit: Hit): void {
    clearTimeout(trackTimer);
    report();
    setOpen(false);
    setQuery("");
    inputEl?.blur();
    props.onNavigate?.();
    navigate(hit.entry.path);
  }

  function move(to: number): void {
    const count = hits().length;
    if (count === 0) return;
    const next = (to + count) % count;
    setActive(next);
    document.getElementById(`${props.id}-option-${next}`)?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(event: KeyboardEvent): void {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open()) setOpen(true);
        else move(active() + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (open()) move(active() < 0 ? hits().length - 1 : active() - 1);
        break;
      case "Home":
        if (open() && hits().length > 0 && active() >= 0) {
          event.preventDefault();
          move(0);
        }
        break;
      case "End":
        if (open() && hits().length > 0 && active() >= 0) {
          event.preventDefault();
          move(hits().length - 1);
        }
        break;
      case "Enter": {
        const hit = hits()[active() >= 0 ? active() : 0];
        if (open() && hit) {
          event.preventDefault();
          go(hit);
        }
        break;
      }
      case "Escape":
        if (open()) {
          // First press closes the list, and stops the header from also closing the drawer.
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        } else if (query()) {
          event.preventDefault();
          event.stopPropagation();
          setQuery("");
        }
        break;
    }
  }

  const listId = `${props.id}-list`;
  const statusText = (): string => {
    if (!open()) return "";
    if (failed()) return "Search could not load.";
    if (!index()) return "Loading search.";
    if (trimmed() === "") return "";
    const n = hits().length;
    return n === 0 ? "No results." : `${n} ${n === 1 ? "result" : "results"}. Use the up and down arrow keys to choose one.`;
  };

  return (
    <div
      ref={rootEl}
      class={`relative ${props.class ?? ""}`}
      onFocusOut={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label for={props.id} class="sr-only">
        Search this site
      </label>
      <div class="relative">
        <svg viewBox="0 0 20 20" class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-600" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="5.5" stroke="currentColor" stroke-width="1.75" />
          <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
        </svg>
        <input
          ref={(el) => {
            inputEl = el;
            props.inputRef?.(el);
          }}
          id={props.id}
          type="text"
          role="combobox"
          aria-expanded={open()}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open() && active() >= 0 ? `${props.id}-option-${active()}` : undefined}
          aria-describedby={`${props.id}-status`}
          autocomplete="off"
          autocapitalize="none"
          spellcheck={false}
          enterkeyhint="search"
          placeholder="Search"
          class="field-input !min-h-11 !pl-9 !pr-12 !text-[0.9375rem]"
          value={query()}
          onFocus={() => {
            loadIndex();
            setOpen(true);
          }}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            loadIndex();
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd
          class="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded-sm border border-ink-300 bg-ink-50 px-1.5 font-mono text-xs leading-5 text-ink-700 xl:block"
          aria-hidden="true"
        >
          /
        </kbd>
      </div>

      <div
        class={
          props.inline
            ? "mt-2"
            : "absolute right-0 top-full z-50 mt-2 w-[min(30rem,calc(100vw-2.5rem))] rounded-lg border border-ink-200 bg-surface p-2 shadow-raised"
        }
        classList={{ hidden: !open() }}
      >
        <ul id={listId} role="listbox" aria-label="Search results" class="max-h-[min(26rem,60dvh)] overflow-y-auto" classList={{ hidden: hits().length === 0 }}>
          <For each={hits()}>
            {(hit, i) => (
              <li
                id={`${props.id}-option-${i()}`}
                role="option"
                aria-selected={active() === i()}
                class="cursor-pointer rounded-md px-3 py-2.5"
                classList={{ "bg-teal-50 outline-2 -outline-offset-2 outline-teal-700": active() === i(), "hover:bg-ink-50": active() !== i() }}
                // Keep focus in the input so the list does not close before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i())}
                onClick={() => go(hit)}
              >
                <span class="flex items-baseline justify-between gap-3">
                  <span class="text-[0.9375rem] font-semibold text-ink-950">{hit.entry.title}</span>
                  <span class="shrink-0 font-mono text-xs uppercase tracking-wider text-ink-600">{hit.entry.group}</span>
                </span>
                <span class="mt-0.5 line-clamp-2 block text-sm leading-snug text-ink-700">{hit.heading ?? hit.entry.summary}</span>
              </li>
            )}
          </For>
        </ul>
        <Show when={hits().length === 0}>
          <p class="px-3 py-3 text-sm text-ink-700" classList={{ "rounded-md border border-ink-200 bg-surface": props.inline }}>
            <Show when={failed()}>Search could not load. Check your connection and try again.</Show>
            <Show when={!failed() && !index()}>Loading search.</Show>
            <Show when={!failed() && index() && trimmed() === ""}>Type to search services, industries, tools and guides. Results appear as you type.</Show>
            <Show when={!failed() && index() && trimmed() !== ""}>
              Nothing matches <span class="font-semibold text-ink-950">"{trimmed()}"</span>. Try a shorter word, or{" "}
              <a href="/contact" class="link" onClick={() => props.onNavigate?.()}>
                ask us directly
              </a>
              .
            </Show>
          </p>
        </Show>
      </div>
      <p id={`${props.id}-status`} class="sr-only" role="status" aria-live="polite">
        {statusText()}
      </p>
    </div>
  );
}
