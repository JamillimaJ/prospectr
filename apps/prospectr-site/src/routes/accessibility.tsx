import type { JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

/** Accessibility statement. The test method described is the one in ACCESSIBILITY.md and the e2e suite. */
export default function Accessibility(): JSX.Element {
  return (
    <LegalPage
      eyebrow="Trust"
      title="Accessibility"
      description="The accessibility standard this website aims to meet, how it is tested, what is known not to work, and how to report a barrier."
      path="/accessibility"
    >
      <p class="text-lg">This site should work for everyone who needs it, whatever they use to read it. Here is the standard we hold it to and how we check.</p>

      <h2>The standard</h2>
      <p>
        We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2 at level AA on every page. That is an aim we test against, not a certificate: no outside body has
        audited the site.
      </p>

      <h2>How we test</h2>
      <ul>
        <li>An automated check runs on every page template at desktop and phone widths. A single violation counts as a failed run.</li>
        <li>
          Scripted keyboard tests cover the skip link, the menus, search, the mobile menu, the privacy choices banner and the forms. They also check that
          focus is never hidden behind the header or the banner, and that pointer targets are at least 24 by 24 pixels.
        </li>
        <li>Every template is loaded at 320 pixels wide to confirm it reflows without sideways scrolling.</li>
      </ul>
      <p>
        Automated tools catch only part of what can go wrong. A manual checklist exists for the rest: screen readers, 200 percent zoom, text spacing, forced
        colours and voice control. Nobody has worked through it with assistive technology yet, and we would rather say so than imply otherwise.
      </p>

      <h2>What you can expect</h2>
      <ul>
        <li>Every function works from the keyboard, with a visible focus indicator.</li>
        <li>Text and controls meet AA contrast.</li>
        <li>Pages reflow to phone width without sideways scrolling.</li>
        <li>Diagrams carry a text alternative beneath them.</li>
        <li>Motion is reduced when your device asks for that.</li>
        <li>Form errors are stated in words, next to the field, and announced to screen readers.</li>
      </ul>

      <h2>Known limitations</h2>
      <p>
        <Detail value="[TODO]" what="limitations found in the most recent manual audit, with the date, or a statement that none were found" />
      </p>
      <p>
        Screenshots in a website check result show another business's page as it is. We describe each one in its alternative text, but we cannot make the pictured site itself
        accessible.
      </p>

      <h2>Tell us about a barrier</h2>
      <p>
        If something on this site does not work for you, we want to know: <Detail value={company.contactEmail} what="accessibility contact email" />, or the{" "}
        <a href="/contact" class="link">
          contact form
        </a>
        . Tell us the page and what you were using, and we will get the information to you another way while we fix it.
      </p>
      <p>
        <Detail value="[TODO]" what="response-time commitment for accessibility reports, and the enforcement body to name for the operating jurisdiction" />
      </p>
    </LegalPage>
  );
}
