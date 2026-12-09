import { A, useLocation, useNavigate } from "@solidjs/router";
import { createEffect, createSignal, For, type ParentProps, Show, untrack } from "solid-js";
import { can, me, ready, signOut } from "../lib/session";
import { Icon, type IconName } from "./Icon";
import { Loading } from "./ui";

type NavItem = { href: string; label: string; icon: IconName; permission: string; end?: boolean };

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: "Work",
    items: [
      { href: "/", label: "Dashboard", icon: "dashboard", permission: "dashboard.view", end: true },
      { href: "/inquiries", label: "Inquiries", icon: "inbox", permission: "inquiries.view" },
      { href: "/audits", label: "Auditor", icon: "scan", permission: "audits.view" },
    ],
  },
  {
    heading: "Operations",
    items: [
      { href: "/workers", label: "Worker monitor", icon: "server", permission: "workers.view" },
      { href: "/compliance", label: "Compliance", icon: "shield", permission: "suppression.view" },
    ],
  },
  {
    heading: "Administration",
    items: [
      { href: "/team", label: "Team", icon: "users", permission: "users.manage" },
      { href: "/audit-log", label: "Audit log", icon: "log", permission: "audit_log.view_own" },
    ],
  },
];

export function Brand(props: { onDark?: boolean }) {
  return (
    <span class="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill={props.onDark ? "#17274a" : "#0e1a33"} />
        <circle cx="14" cy="14" r="6.5" fill="none" stroke="#14b8a2" stroke-width="3" />
        <path d="M19 19l6 6" stroke="#14b8a2" stroke-width="3" stroke-linecap="round" />
      </svg>
      <span class={`font-display text-lg font-semibold tracking-tight ${props.onDark ? "text-white" : "text-ink-900"}`}>
        Prospectr
      </span>
    </span>
  );
}

export function Shell(props: ParentProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenu] = createSignal(false);
  const [sliding, setSliding] = createSignal(false);
  const setMenuOpen = (open: boolean) => {
    // untrack: the route-change effect calls this, and must not re-run when the menu opens.
    if (open !== untrack(menuOpen)) setSliding(true);
    setMenu(open);
  };

  // An expired session should bring the person back to where they were. A deliberate
  // sign-out should not: the next person at this browser starts from the front door.
  let leaving = false;

  createEffect(() => {
    if (ready() && !me()) {
      const next = location.pathname + location.search;
      const remember = !leaving && next && next !== "/";
      navigate(remember ? `/login?next=${encodeURIComponent(next)}` : "/login", { replace: true });
    }
  });

  // Close the drawer whenever the route changes.
  createEffect(() => {
    void location.pathname;
    setMenuOpen(false);
  });

  const leave = async () => {
    leaving = true;
    await signOut();
  };

  const initials = () =>
    (me()?.full_name || me()?.email || "?")
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");

  return (
    <Show when={me()} fallback={<div class="grid min-h-dvh place-items-center bg-ink-50"><Loading /></div>}>
      <a
        href="#main"
        class="sr-only z-50 rounded-md bg-surface px-3 py-2 text-sm font-medium text-ink-900 shadow-raised focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <div class="min-h-dvh bg-ink-50 lg:pl-60">
        <Show when={menuOpen()}>
          <button
            type="button"
            aria-label="Close menu"
            class="fixed inset-0 z-30 bg-ink-950/55 lg:hidden"
            onClick={() => setMenuOpen(false)}
          />
        </Show>
        <aside
          // Slide only in answer to the menu button. Without this guard the drawer also
          // animates across the screen whenever the window crosses the desktop breakpoint.
          onTransitionEnd={() => setSliding(false)}
          class={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-ink-900 lg:translate-x-0 ${
            sliding() ? "transition-transform" : ""
          } ${menuOpen() ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div class="flex h-16 shrink-0 items-center px-5">
            <A href="/" class="rounded-md">
              <Brand onDark />
            </A>
          </div>
          <nav aria-label="Main" class="flex-1 overflow-y-auto px-3 pb-4">
            <For each={NAV}>
              {(group) => (
                <Show when={group.items.some((item) => can(item.permission))}>
                  <p class="mt-5 mb-1.5 px-2 text-[11px] font-medium tracking-wider text-ink-400 uppercase">
                    {group.heading}
                  </p>
                  <ul class="space-y-0.5">
                    <For each={group.items.filter((item) => can(item.permission))}>
                      {(item) => (
                        <li>
                          <A
                            href={item.href}
                            end={item.end}
                            class="flex h-9 items-center gap-2.5 rounded-md px-2 text-sm text-ink-200 transition-colors hover:bg-white/5 hover:text-white"
                            activeClass="bg-white/10 !text-white font-medium"
                          >
                            <Icon name={item.icon} />
                            {item.label}
                          </A>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              )}
            </For>
          </nav>
          <div class="shrink-0 border-t border-white/10 p-3">
            <A
              href="/account"
              class="flex items-center gap-2.5 rounded-md p-2 transition-colors hover:bg-white/5"
              activeClass="bg-white/10"
            >
              <span class="grid size-8 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-semibold text-white">
                {initials()}
              </span>
              <span class="min-w-0">
                <span class="block truncate text-sm font-medium text-white">{me()?.full_name || me()?.email}</span>
                <span class="block truncate text-xs text-ink-300">{me()?.role_label}</span>
              </span>
            </A>
            <button
              type="button"
              onClick={leave}
              class="mt-1 flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-sm text-ink-200 transition-colors hover:bg-white/5 hover:text-white"
            >
              <Icon name="logout" />
              Sign out
            </button>
          </div>
        </aside>

        <header class="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-ink-200 bg-surface px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen()}
            class="grid size-9 place-items-center rounded-md text-ink-700 hover:bg-ink-100"
          >
            <Icon name="menu" size={20} />
            <span class="sr-only">Open menu</span>
          </button>
          <Brand />
        </header>

        <main id="main" tabindex="-1" class="mx-auto max-w-[1200px] px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">
          {props.children}
        </main>
      </div>
    </Show>
  );
}
