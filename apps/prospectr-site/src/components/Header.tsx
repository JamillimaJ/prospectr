import { useLocation } from "@solidjs/router";
import { createEffect, createSignal, For, on, onCleanup, onMount, Show, type JSX } from "solid-js";
import { company } from "~/content/company";
import { headerGroups, headerLinks } from "~/content/nav";
import { track } from "~/lib/analytics";
import { SearchBox } from "./Search";

export function Logo(props: { class?: string; onDark?: boolean }): JSX.Element {
  return (
    <a href="/" class={`inline-flex min-h-11 items-center gap-2.5 ${props.class ?? ""}`} aria-label={`${company.brand} home`}>
      <svg viewBox="0 0 32 32" class="size-7 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="7" class={props.onDark ? "fill-ink-800" : "fill-ink-900"} />
        <circle cx="16" cy="16" r="8" fill="none" stroke-width="2.5" class="stroke-teal-500" />
        <path d="M16 16 21.5 10.5" stroke-width="2.5" stroke-linecap="round" class="stroke-paper" />
        <circle cx="16" cy="16" r="2" class="fill-paper" />
      </svg>
      <span class={`font-display text-xl font-semibold tracking-tight ${props.onDark ? "text-white" : "text-ink-950"}`}>{company.brand}</span>
    </a>
  );
}

function Chevron(props: { open: boolean }): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" class={`size-3.5 transition-transform ${props.open ? "rotate-180" : ""}`} fill="none" aria-hidden="true">
      <path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** True when the keystroke is going into a field, where "/" must stay a character. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Sticky header with grouped menus, instant search, a persistent CTA and a mobile
 * drawer (FR-WEB-009). The menus come from content/nav.ts, which derives them from
 * the content registries.
 */
export function Header(): JSX.Element {
  const location = useLocation();
  const [openMenu, setOpenMenu] = createSignal<string | null>(null);
  const [drawerOpen, setDrawerOpen] = createSignal(false);
  let headerEl: HTMLElement | undefined;
  let drawerButton: HTMLButtonElement | undefined;
  let wideSearch: HTMLInputElement | undefined;
  let drawerSearch: HTMLInputElement | undefined;

  const closeAll = (): void => {
    setOpenMenu(null);
    setDrawerOpen(false);
  };

  // Any navigation closes whatever was open.
  createEffect(on(() => location.pathname, closeAll, { defer: true }));

  /** Put the cursor in the search box: the one in the bar on wide screens, the drawer's otherwise. */
  function focusSearch(): void {
    setOpenMenu(null);
    if (wideSearch && wideSearch.offsetParent !== null) {
      wideSearch.focus();
      return;
    }
    setDrawerOpen(true);
    queueMicrotask(() => drawerSearch?.focus());
  }

  onMount(() => {
    const onKey = (e: KeyboardEvent): void => {
      const shortcut = (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target)) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey);
      if (shortcut) {
        e.preventDefault();
        focusSearch();
        return;
      }
      if (e.key !== "Escape") return;
      if (openMenu()) {
        const id = openMenu();
        setOpenMenu(null);
        headerEl?.querySelector<HTMLElement>(`[data-menu-button="${id}"]`)?.focus();
      } else if (drawerOpen()) {
        setDrawerOpen(false);
        drawerButton?.focus();
      }
    };
    const onPointer = (e: PointerEvent): void => {
      if (openMenu() && headerEl && !headerEl.contains(e.target as Node)) setOpenMenu(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    onCleanup(() => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    });
  });

  const isActive = (href: string): boolean => location.pathname === href || location.pathname.startsWith(`${href}/`);
  const groupActive = (group: (typeof headerGroups)[number]): boolean =>
    (group.indexHref !== undefined && isActive(group.indexHref)) || group.items.some((item) => location.pathname === item.href);

  return (
    <header ref={headerEl} class="no-print sticky top-0 z-40 border-b border-ink-200 bg-paper/95 backdrop-blur-sm">
      <div class="shell flex h-16 items-center justify-between gap-3">
        <Logo />

        <nav aria-label="Main" class="hidden xl:block">
          <ul class="flex items-center">
            <For each={headerGroups}>
              {(group, index) => (
                <li
                  class="relative"
                  onFocusOut={(e) => {
                    if (openMenu() === group.id && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpenMenu(null);
                  }}
                >
                  <button
                    type="button"
                    data-menu-button={group.id}
                    class="inline-flex h-10 items-center gap-1.5 rounded-md px-2.5 text-[0.9375rem] font-medium hover:bg-ink-100 hover:text-ink-950"
                    classList={{ "text-teal-800": groupActive(group), "text-ink-800": !groupActive(group) }}
                    aria-expanded={openMenu() === group.id}
                    aria-controls={`menu-${group.id}`}
                    onClick={() => setOpenMenu(openMenu() === group.id ? null : group.id)}
                  >
                    {group.label}
                    <Chevron open={openMenu() === group.id} />
                  </button>
                  <div
                    id={`menu-${group.id}`}
                    hidden={openMenu() !== group.id}
                    class="absolute top-full mt-2 w-[34rem] rounded-lg border border-ink-200 bg-surface p-2 shadow-raised"
                    // The later menus open leftwards so none of them runs off the right edge.
                    classList={{ "left-0": index() < 3, "-left-40": index() >= 3 }}
                  >
                    <ul class="grid grid-cols-2 gap-0.5">
                      <For each={group.items}>
                        {(item) => (
                          <li>
                            <a
                              href={item.href}
                              class="block rounded-md px-3 py-2 text-sm font-medium text-ink-900 hover:bg-ink-50 hover:text-teal-800"
                              aria-current={location.pathname === item.href ? "page" : undefined}
                            >
                              {item.label}
                              <Show when={group.id !== "services" && item.note}>
                                <span class="mt-0.5 block text-xs font-normal leading-snug text-ink-600">{item.note}</span>
                              </Show>
                            </a>
                          </li>
                        )}
                      </For>
                    </ul>
                    <Show when={group.indexHref}>
                      <div class="mt-2 border-t border-ink-100 px-3 pb-1 pt-2">
                        <a href={group.indexHref} class="link inline-flex min-h-8 items-center text-sm font-medium">
                          {group.indexLabel}
                        </a>
                      </div>
                    </Show>
                  </div>
                </li>
              )}
            </For>
            <For each={headerLinks}>
              {(link) => (
                <li>
                  <a
                    href={link.href}
                    class="inline-flex h-10 items-center rounded-md px-2.5 text-[0.9375rem] font-medium hover:bg-ink-100 hover:text-ink-950"
                    classList={{ "text-teal-800": isActive(link.href), "text-ink-800": !isActive(link.href) }}
                    aria-current={location.pathname === link.href ? "page" : undefined}
                  >
                    {link.label}
                  </a>
                </li>
              )}
            </For>
          </ul>
        </nav>

        <div class="flex items-center gap-2">
          <SearchBox id="site-search" class="hidden w-44 xl:block" inputRef={(el) => (wideSearch = el)} />
          <button
            type="button"
            class="inline-flex size-11 items-center justify-center rounded-md border border-ink-300 bg-surface text-ink-900 xl:hidden"
            onClick={focusSearch}
          >
            <span class="sr-only">Search</span>
            <svg viewBox="0 0 20 20" class="size-5" fill="none" aria-hidden="true">
              <circle cx="9" cy="9" r="5.5" stroke="currentColor" stroke-width="1.75" />
              <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
            </svg>
          </button>
          <a href="/free-audit" class="btn btn-primary hidden whitespace-nowrap sm:inline-flex" onClick={() => track("cta_clicked")}>
            Check my website
          </a>
          <button
            ref={drawerButton}
            type="button"
            class="inline-flex size-11 items-center justify-center rounded-md border border-ink-300 bg-surface text-ink-900 xl:hidden"
            aria-expanded={drawerOpen()}
            aria-controls="mobile-menu"
            onClick={() => setDrawerOpen(!drawerOpen())}
          >
            <span class="sr-only">{drawerOpen() ? "Close menu" : "Open menu"}</span>
            <svg viewBox="0 0 24 24" class="size-5" fill="none" aria-hidden="true">
              <Show
                when={drawerOpen()}
                fallback={<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" />}
              >
                <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </Show>
            </svg>
          </button>
        </div>
      </div>

      <div id="mobile-menu" hidden={!drawerOpen()} class="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-ink-200 bg-paper xl:hidden">
        <div class="shell py-4">
          <SearchBox id="site-search-drawer" inline class="mb-4" inputRef={(el) => (drawerSearch = el)} onNavigate={() => setDrawerOpen(false)} />
          <nav aria-label="Main, mobile">
            <a href="/free-audit" class="btn btn-primary mb-4 w-full sm:hidden" onClick={() => track("cta_clicked")}>
              Check my website
            </a>
            <For each={headerGroups}>
              {(group) => (
                <details class="group border-b border-ink-200">
                  <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between py-2 text-base font-semibold text-ink-950 [&::-webkit-details-marker]:hidden">
                    {group.label}
                    <span class="transition-transform group-open:rotate-180">
                      <Chevron open={false} />
                    </span>
                  </summary>
                  <ul class="pb-3">
                    <Show when={group.indexHref}>
                      <li>
                        <a href={group.indexHref} class="flex min-h-11 items-center text-[0.9375rem] font-medium text-teal-800">
                          {group.indexLabel}
                        </a>
                      </li>
                    </Show>
                    <For each={group.items}>
                      {(item) => (
                        <li>
                          <a href={item.href} class="flex min-h-11 items-center text-[0.9375rem] text-ink-800" aria-current={location.pathname === item.href ? "page" : undefined}>
                            {item.label}
                          </a>
                        </li>
                      )}
                    </For>
                  </ul>
                </details>
              )}
            </For>
            <ul>
              <For each={headerLinks}>
                {(link) => (
                  <li class="border-b border-ink-200">
                    <a
                      href={link.href}
                      class="flex min-h-12 items-center text-base font-semibold text-ink-950"
                      aria-current={location.pathname === link.href ? "page" : undefined}
                    >
                      {link.label}
                    </a>
                  </li>
                )}
              </For>
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
