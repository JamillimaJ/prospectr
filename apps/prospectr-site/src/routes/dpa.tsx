import type { JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

/** Data processing agreement page. The agreement text itself must come from counsel. */
export default function Dpa(): JSX.Element {
  return (
    <LegalPage
      title="Data processing agreement"
      description="When a data processing agreement applies to work with Prospectr, what it covers, and how to request one."
      path="/dpa"
    >
      <h2>What this is</h2>
      <p>
        A data processing agreement, or DPA, is the contract that governs how one business handles personal data on behalf of another. It sets out what may be done with the
        data, how it is protected and what happens when the work ends.
      </p>

      <h2>When you need one with us</h2>
      <ul>
        <li>
          <strong>You do:</strong> when paid work gives us access to personal data you are responsible for. Customer records in a booking system we connect, or enquiries in a
          website we maintain, are typical cases.
        </li>
        <li>
          <strong>You do not:</strong> to use the free website check or the calculator. Those read public pages and your own figures. The{" "}
          <a href="/privacy" class="link">
            privacy policy
          </a>{" "}
          covers them.
        </li>
      </ul>

      <h2>What it covers</h2>
      <ul>
        <li>The purposes we may process the data for, which are yours and not ours.</li>
        <li>The security measures in place, described on the{" "}
          <a href="/security" class="link">
            security page
          </a>
          .
        </li>
        <li>The other processors involved, listed on the{" "}
          <a href="/subprocessors" class="link">
            subprocessors page
          </a>
          .
        </li>
        <li>How we help you answer requests from the people the data is about.</li>
        <li>Return or deletion of the data when the engagement ends.</li>
      </ul>

      <h2>The agreement itself</h2>
      <p>
        <Detail value="[TODO]" what="the standard DPA text, or a link to it, drafted by counsel for the governing jurisdiction, including international transfer terms" />
      </p>

      <h2>How to request one</h2>
      <p>
        Ask when you accept a quote, or write to <Detail value={company.privacyEmail} what="privacy contact email" />. You can also use the{" "}
        <a href="/contact" class="link">
          contact form
        </a>
        .
      </p>
    </LegalPage>
  );
}
