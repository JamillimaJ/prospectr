import { For, Show, type JSX } from "solid-js";
import { company, isPlaceholder } from "~/content/company";
import { footerColumns } from "~/content/nav";
import { getBoot } from "~/lib/boot";
import { openConsentBanner } from "~/lib/consent";
import { regimes } from "~/lib/region";
import { Logo } from "./Header";

export function Footer(): JSX.Element {
  // The regime is decided on the server, so this label is the same in the HTML and after hydration.
  const doNotSell = regimes[getBoot().privacy.policy].doNotSellLink;

  return (
    // While the consent banner is open it covers the foot of the page. The banner publishes its
    // height, and the footer grows by that much so its last links can scroll clear of it.
    <footer class="no-print mt-24 border-t border-ink-200 bg-ink-950 pb-[var(--consent-banner-height,0px)] text-ink-200">
      <div class="shell py-14">
        <div class="max-w-md">
          <Logo onDark />
          <p class="mt-4 text-sm leading-relaxed text-ink-300">
            Website audits, fixes and rebuilds for small businesses. Every finding comes with the rule that caught it.
          </p>
        </div>
        <nav aria-label="Footer" class="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 xl:grid-cols-6">
          <For each={footerColumns}>
            {(col) => (
              <div>
                <h2 class="font-mono text-xs uppercase tracking-widest text-teal-300">{col.heading}</h2>
                <ul class="mt-4 space-y-1">
                  <For each={col.links}>
                    {(link) => (
                      <li>
                        <a href={link.href} class="inline-flex min-h-8 items-center text-sm text-ink-200 underline-offset-3 hover:text-white hover:underline">
                          {link.label}
                        </a>
                      </li>
                    )}
                  </For>
                </ul>
              </div>
            )}
          </For>
        </nav>

        <div class="mt-12 flex flex-col gap-4 border-t border-ink-800 pt-6 text-sm text-ink-300 md:flex-row md:items-center md:justify-between">
          <p>
            &copy; {new Date().getFullYear()} <Show when={!isPlaceholder(company.legalEntity)} fallback={company.brand}>{company.legalEntity}</Show>
            <Show when={!isPlaceholder(company.postalAddress)}>
              <span>, {company.postalAddress}</span>
            </Show>
          </p>
          <button
            type="button"
            class="inline-flex min-h-8 items-center self-start rounded text-left text-ink-200 underline underline-offset-3 hover:text-white md:self-auto"
            data-testid="privacy-choices"
            onClick={openConsentBanner}
          >
            {doNotSell ? "Do not sell or share my personal information / Your privacy choices" : "Privacy choices"}
          </button>
        </div>
      </div>
    </footer>
  );
}
