import { For, type JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

/** Transparency page (FR-CMPL-006): who we are, why we contacted you, sources, opt-out. */
export default function HowWeFoundYou(): JSX.Element {
  return (
    <LegalPage
      eyebrow="Trust"
      title="How we found you"
      description="If Prospectr emailed your business, this page explains where your details came from, what we checked, and how to stop further contact."
      path="/how-we-found-you"
    >
      <p class="text-lg">
        If we emailed you out of the blue, you are owed a plain answer to three questions: who are we, where did we get your details, and how do you make
        it stop.
      </p>

      <p>
        <a href="/unsubscribe" class="btn btn-primary">
          Stop all contact now
        </a>
      </p>

      <h2>Who we are</h2>
      <p>
        {company.brand} is a web agency operated by <Detail value={company.legalEntity} what="legal entity name" />,{" "}
        <Detail value={company.postalAddress} what="registered postal address" />. We audit small business websites and offer to fix or rebuild the ones with
        serious defects.
      </p>

      <h2>Why you heard from us</h2>
      <p>
        Our software ran an automated check on your business's public website and found defects that are likely to cost you enquiries: a page that breaks on
        phones, an expired security certificate, no way to book or get in touch, and similar. We wrote to tell you what it found and to offer to fix it.
      </p>

      <h2>Where your details came from</h2>
      <p>We use public business information only. Our sources are:</p>
      <ul>
        <For each={company.outreachSources}>
          {(source) => (
            <li>
              <Detail value={source} what="outreach data source, to be confirmed" />
            </li>
          )}
        </For>
      </ul>
      <p>We do not buy contact lists, and we do not collect private or personal accounts.</p>

      <h2>What we looked at</h2>
      <ul>
        <li>Only pages that any visitor's browser can load. We do not log in, submit your forms or attempt to get past any access control.</li>
        <li>We follow the instructions site owners publish for automated visitors, and we keep our request rate low.</li>
        <li>
          The checks are fixed rules covering availability, security, mobile layout, speed, search basics and contact routes. You can run the same check
          yourself, free, on the{" "}
          <a href="/free-audit" class="link">
            website check page
          </a>
          .
        </li>
      </ul>

      <h2>How to stop it</h2>
      <p>
        Enter your address on the{" "}
        <a href="/unsubscribe" class="link">
          unsubscribe page
        </a>
        , or use the unsubscribe link in any email from us. The opt-out is permanent and applies to every campaign. To keep honouring it we store a one-way
        hash of the address, not the address itself.
      </p>

      <h2>Your data rights</h2>
      <p>
        To see, correct or delete what we hold about you or your business, write to <Detail value={company.privacyEmail} what="privacy contact email" />. The{" "}
        <a href="/privacy" class="link">
          privacy policy
        </a>{" "}
        has the detail.
      </p>
    </LegalPage>
  );
}
