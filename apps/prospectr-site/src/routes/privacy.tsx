import { For, type JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

export default function Privacy(): JSX.Element {
  return (
    <LegalPage title="Privacy policy" description="What personal data Prospectr collects, why, how long it is kept, and how to have it removed." path="/privacy">
      <h2>Who we are</h2>
      <p>
        {company.brand} is operated by <Detail value={company.legalEntity} what="legal entity name" /> (<Detail value={company.registration} what="registration number and jurisdiction" />
        ), <Detail value={company.postalAddress} what="registered postal address" />. For anything about your data, write to{" "}
        <Detail value={company.privacyEmail} what="privacy contact email" />.
      </p>

      <h2>What we collect, and when</h2>
      <p>We collect only what each feature needs.</p>
      <ul>
        <li>
          <strong>When you send an enquiry:</strong> your name, email address, and anything optional you add (phone, website address, type of business, your
          message). We record that you ticked the consent box, and when.
        </li>
        <li>
          <strong>When you run the free website check:</strong> the website address you enter, the results, and screenshots of that public page. No email is
          needed. If you unlock the full report, we also store the email address and optional name you give.
        </li>
        <li>
          <strong>When you use the ROI calculator:</strong> nothing leaves your browser unless you choose to send the optional form, in which case your
          figures are included in the message.
        </li>
        <li>
          <strong>How you arrived:</strong> campaign tags in the link you followed, the site that referred you, and the first page you saw. This is held in
          your browser for the visit and attached to a form only if you submit one.
        </li>
        <li>
          <strong>Privacy choices:</strong> your answer to the consent banner, stored against a random identifier created at that moment so we can show the
          choice was made.
        </li>
        <li>
          <strong>Usage counts:</strong> page views and tool usage, only if you allow analytics. These are first-party and are not shared with advertising
          networks.
        </li>
        <li>
          <strong>Abuse prevention:</strong> requests are rate limited per connection, which involves processing your IP address briefly.
        </li>
      </ul>

      <h2>If we contacted you first</h2>
      <p>
        We also hold business contact details gathered from public sources, which we use to tell businesses about defects on their websites.{" "}
        <a href="/how-we-found-you" class="link">
          How we found you
        </a>{" "}
        explains the sources and how to stop it.
      </p>

      <h2>Why we use it</h2>
      <ul>
        <li>To answer your enquiry and, if you ask, to quote for work.</li>
        <li>To run the check you requested and send the report you unlocked.</li>
        <li>To follow up about a report or enquiry, where you have agreed to that.</li>
        <li>To keep the service working and protect it from abuse.</li>
        <li>To understand which pages and tools are useful, where you have allowed analytics.</li>
      </ul>
      <p>
        The legal basis for each purpose depends on where you are. <Detail value="[TODO]" what="legal bases per purpose and region, to be confirmed by counsel" />
      </p>

      <h2>Who sees it</h2>
      <p>We do not sell personal data. It is handled by our own team and by service providers who process it on our instructions:</p>
      <ul>
        <For each={company.subprocessors}>
          {(item) => (
            <li>
              <Detail value={item} what="list of processors: hosting, email delivery and others" />
            </li>
          )}
        </For>
      </ul>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          Free check results and screenshots: <Detail value={company.retention.teaserResults} what="retention period" />.
        </li>
        <li>
          Enquiries: <Detail value={company.retention.inquiries} what="retention period" />.
        </li>
        <li>
          Opt-outs: kept permanently, as a one-way hash and a masked hint rather than the address itself, so that we can keep honouring them.
        </li>
      </ul>

      <h2>Your choices</h2>
      <ul>
        <li>
          Stop all email from us at any time on the{" "}
          <a href="/unsubscribe" class="link">
            unsubscribe page
          </a>
          . It is permanent.
        </li>
        <li>Change your analytics and marketing choices with "Privacy choices" in the footer of any page.</li>
        <li>
          Ask for a copy of your data, a correction, or deletion by writing to <Detail value={company.privacyEmail} what="privacy contact email" />.
        </li>
        <li>If your browser sends a Global Privacy Control signal, we treat it as a refusal of analytics and marketing without asking.</li>
      </ul>
      <p>
        You may also have the right to complain to a data protection authority. <Detail value="[TODO]" what="name the relevant authority once the operating jurisdiction is confirmed" />
      </p>

      <h2>Changes</h2>
      <p>If this policy changes in a way that matters, we will say so on this page and update the review date above.</p>
    </LegalPage>
  );
}
