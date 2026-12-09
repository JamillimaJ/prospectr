import type { JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

/** How to exercise data rights. The channel and deadlines depend on details the business has not supplied yet. */
export default function DataRequests(): JSX.Element {
  return (
    <LegalPage
      eyebrow="Trust"
      title="Data requests"
      description="How to ask Prospectr for a copy of your data, a correction, deletion, or an end to contact, and what happens after you ask."
      path="/data-requests"
    >
      <p class="text-lg">You can ask what we hold about you, have it corrected, have it deleted, or tell us to stop contacting you. None of it costs anything.</p>

      <p>
        <a href="/unsubscribe" class="btn btn-primary">
          Just want the emails to stop?
        </a>
      </p>

      <h2>What you can ask for</h2>
      <ul>
        <li>
          <strong>A copy.</strong> The personal data we hold about you or your business contact details.
        </li>
        <li>
          <strong>A correction.</strong> Anything we hold that is wrong or out of date.
        </li>
        <li>
          <strong>Deletion.</strong> Removal of your data. If you have also opted out of email, we keep a one-way hash of the address so that we can go on honouring the opt-out.
        </li>
        <li>
          <strong>No further contact.</strong> The{" "}
          <a href="/unsubscribe" class="link">
            unsubscribe page
          </a>{" "}
          does this at once and for good.
        </li>
        <li>
          <strong>No sale or sharing.</strong> We do not sell personal data. You can still record the choice under "Privacy choices" in the footer of any page.
        </li>
      </ul>

      <h2>How to ask</h2>
      <p>
        Write to <Detail value={company.privacyEmail} what="privacy contact email" /> from the address the request concerns, or use the{" "}
        <a href="/contact" class="link">
          contact form
        </a>{" "}
        and begin your message with the words "Data request". Tell us which of the things above you want.
      </p>

      <h2>What happens next</h2>
      <ul>
        <li>We confirm the request reached us.</li>
        <li>We may ask you to confirm you control the email address, so that nobody else can obtain or delete your data.</li>
        <li>We carry out the request and tell you when it is done, or explain why we cannot.</li>
      </ul>
      <p>
        <Detail value="[TODO]" what="response deadline for data requests under the applicable law, and the authority to complain to" />
      </p>

      <h2>If we wrote to you first</h2>
      <p>
        <a href="/how-we-found-you" class="link">
          How we found you
        </a>{" "}
        explains where business contact details come from. The{" "}
        <a href="/privacy" class="link">
          privacy policy
        </a>{" "}
        has the full picture.
      </p>
    </LegalPage>
  );
}
