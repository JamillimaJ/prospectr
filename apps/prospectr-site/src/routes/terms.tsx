import type { JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

export default function Terms(): JSX.Element {
  return (
    <LegalPage title="Terms of use" description="The terms that apply to using the Prospectr website and its free tools." path="/terms">
      <h2>About these terms</h2>
      <p>
        These terms cover your use of this website and its free tools. The site is operated by <Detail value={company.legalEntity} what="legal entity name" />
        . Paid work is governed by the written quote and agreement you sign for that work, not by this page.
      </p>

      <h2>The free website check</h2>
      <ul>
        <li>The check tests the public home page of the address you enter, once, from our servers, against a fixed set of rules.</li>
        <li>
          The result is information, not professional advice. Speed measurements in particular vary from one visit to the next, and a clean result does not
          mean a site has no problems.
        </li>
        <li>Only public websites may be checked. Do not use the tool to probe private systems or to load a site you intend to disrupt.</li>
        <li>Use is rate limited. We may refuse or block automated or abusive use.</li>
      </ul>

      <h2>The ROI calculator</h2>
      <p>
        The calculator multiplies the figures you enter. Its output is an illustration built on your own assumptions. It is not a forecast, a guarantee or
        financial advice, and you should not rely on it as one.
      </p>

      <h2>Enquiries and quotes</h2>
      <p>
        Sending an enquiry does not create a contract. A contract exists only when you accept a written quote from us. Prices and timescales are those
        stated in that quote.
      </p>

      <h2>Our content</h2>
      <p>
        The text, design and software of this site belong to us or our licensors. You may share links to it and quote short passages with attribution. Your
        own check results are yours to use as you wish.
      </p>

      <h2>Liability</h2>
      <p>
        We provide the site and free tools as they are, without warranty. <Detail value="[TODO]" what="limitation of liability wording, to be drafted by counsel for the governing jurisdiction" />
      </p>

      <h2>Governing law</h2>
      <p>
        These terms are governed by <Detail value={company.governingLaw} what="governing law and courts" />.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms: <Detail value={company.contactEmail} what="contact email" />, or use the{" "}
        <a href="/contact" class="link">
          contact form
        </a>
        .
      </p>
    </LegalPage>
  );
}
