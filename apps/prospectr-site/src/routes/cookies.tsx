import { For, type JSX } from "solid-js";
import { LegalPage } from "~/components/LegalPage";
import { openConsentBanner } from "~/lib/consent";

const storage: { name: string; where: string; purpose: string; category: string; lasts: string }[] = [
  {
    name: "prospectr.consent.v1",
    where: "Local storage",
    purpose: "Remembers your answer to the privacy choices banner so we do not ask on every page.",
    category: "Necessary",
    lasts: "Until you clear it",
  },
  {
    name: "prospectr.visitor.v1",
    where: "Local storage",
    purpose: "A random identifier, created when your privacy choice is recorded, used to log that the choice was made.",
    category: "Necessary",
    lasts: "Until you clear it",
  },
  {
    name: "prospectr_vid",
    where: "Cookie, first-party",
    purpose:
      "The same random identifier, kept in a cookie only while analytics is allowed. It lets our server pick which wording of a page you see before the page is drawn, and ties your page views together. Refusing analytics deletes it.",
    category: "Analytics",
    lasts: "12 months, or until you refuse analytics",
  },
  {
    name: "prospectr.exposed.v1",
    where: "Session storage",
    purpose: "Which page wordings you have been shown in this visit, so each is counted once. Only written while analytics is allowed.",
    category: "Analytics",
    lasts: "Until you close the tab",
  },
  {
    name: "prospectr.attribution.v1",
    where: "Session storage",
    purpose: "Campaign tags from the link you followed, the referring site and the first page you saw. Attached to a form only if you submit one.",
    category: "Necessary",
    lasts: "Until you close the tab",
  },
];

export default function Cookies(): JSX.Element {
  return (
    <LegalPage title="Cookie policy" description="What this site stores in your browser, why, and how to change your choices." path="/cookies">
      <h2>The short version</h2>
      <p>
        This site sets one cookie, and only while analytics is allowed. Everything else it keeps is a handful of small items in your browser's storage. All
        of them are listed below. Refusing takes one click, and no third party is involved.
      </p>

      <h2>How the rules differ by region</h2>
      <p>Our server works out which rules apply from the country your connection comes from. When it cannot tell, it applies the strictest set.</p>
      <ul>
        <li>
          <strong>European Economic Area, United Kingdom, Switzerland, or unknown.</strong> Nothing optional runs until you say yes. Accepting and refusing
          take the same single click.
        </li>
        <li>
          <strong>United States.</strong> First-party analytics is on unless you turn it off. The footer of every page carries a "Do not sell or share my
          personal information" link that turns everything optional off. We do not sell personal information.
        </li>
        <li>
          <strong>Everywhere else.</strong> You are shown a notice with the same choices. Analytics is on unless you turn it off.
        </li>
      </ul>

      <h2>What is stored</h2>
      {/* Focusable so a keyboard user can scroll the table sideways on a narrow screen. */}
      <div class="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0" role="region" aria-label="Items stored in your browser, scrollable table" tabindex="0">
        <table class="w-full min-w-[36rem] text-left text-sm">
          <caption class="sr-only">Items stored in your browser</caption>
          <thead>
            <tr class="border-b border-ink-300 font-mono text-xs uppercase tracking-wider text-ink-600">
              <th scope="col" class="py-2 pr-4 font-medium">
                Name
              </th>
              <th scope="col" class="py-2 pr-4 font-medium">
                Purpose
              </th>
              <th scope="col" class="py-2 pr-4 font-medium">
                Category
              </th>
              <th scope="col" class="py-2 font-medium">
                Lasts
              </th>
            </tr>
          </thead>
          <tbody>
            <For each={storage}>
              {(row) => (
                <tr class="border-b border-ink-200 align-top">
                  <th scope="row" class="py-3 pr-4 font-normal">
                    <span class="num block text-xs text-ink-950">{row.name}</span>
                    <span class="block text-xs text-ink-600">{row.where}</span>
                  </th>
                  <td class="py-3 pr-4 text-ink-800">{row.purpose}</td>
                  <td class="py-3 pr-4 text-ink-800">{row.category}</td>
                  <td class="py-3 text-ink-800">{row.lasts}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </div>

      <h2>Optional categories</h2>
      <ul>
        <li>
          <strong>Analytics.</strong> If you allow it, we send first-party counts of page views and tool usage to our own server. No third-party analytics
          script is loaded.
        </li>
        <li>
          <strong>Marketing.</strong> Reserved for measuring which campaigns bring visitors. No marketing scripts are loaded today; your choice is recorded
          so that it already applies if that changes.
        </li>
      </ul>

      <h2>Global Privacy Control</h2>
      <p>
        If your browser sends a Global Privacy Control signal, we switch both optional categories off without showing the banner, in every region. You can
        still switch a category on yourself, but only by ticking a separate box that says you are overriding the signal.
      </p>

      <h2>Changing your mind</h2>
      <p>
        <button type="button" class="btn btn-ghost" onClick={openConsentBanner}>
          Open privacy choices
        </button>
      </p>
      <p>The same control is in the footer of every page. Clearing your browser's site data also resets everything listed here.</p>
    </LegalPage>
  );
}
