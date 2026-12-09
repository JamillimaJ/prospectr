import type { JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

/** Security statement. Each control listed is one the product's own documentation describes; hosting details are still to be supplied. */
export default function Security(): JSX.Element {
  return (
    <LegalPage
      eyebrow="Trust"
      title="Security"
      description="How Prospectr protects the website, the audit engine and the data it holds, and how to report a vulnerability."
      path="/security"
    >
      <p class="text-lg">We test other people's websites for a living, so ours has to stand up to the same scrutiny. This page lists what protects it, in plain terms.</p>

      <h2>The audit engine</h2>
      <ul>
        <li>It reads only what a public visitor's browser can load. It does not sign in, submit forms or try to get past access controls.</li>
        <li>Every address a person submits is screened before it is fetched. Private, internal and loopback addresses are refused, so the check cannot be pointed at systems behind a firewall.</li>
        <li>Findings come from fixed rules. No language model reads or scores a page, so a page cannot talk its way to a different result.</li>
      </ul>

      <h2>This website's forms</h2>
      <ul>
        <li>Every form is validated on the server, whatever the browser sent.</li>
        <li>Requests are rate limited per connection. The free check allows five runs an hour.</li>
        <li>Hidden trap fields and timing checks filter automated submissions.</li>
        <li>Uploaded files are restricted by type and size and are scanned before anyone opens them.</li>
      </ul>

      <h2>The data we hold</h2>
      <ul>
        <li>Each customer account's records are separated in the database itself, not only in application code.</li>
        <li>Security-relevant actions by our team are written to a log that cannot be edited or deleted afterwards, and each entry is chained to the one before it so tampering shows.</li>
        <li>Team members sign in with a passkey or an authenticator app. A password alone is not enough.</li>
        <li>Opt-outs are stored as a one-way hash of the address, so the list of people who asked us to stop is not itself a list of addresses.</li>
      </ul>

      <h2>Hosting and transport</h2>
      <p>
        <Detail value="[TODO]" what="hosting provider, region, TLS configuration, backup schedule and any certifications held; none are claimed until supplied" />
      </p>

      <h2>Reporting a vulnerability</h2>
      <p>
        If you have found a weakness in this site or in the check, please tell us before telling anyone else: <Detail value={company.contactEmail} what="security contact email" />, or use
        the{" "}
        <a href="/contact" class="link">
          contact form
        </a>
        . Say what you found and how to reproduce it. We will not take legal action over good-faith research that avoids other people's data and does not degrade the service.
      </p>
      <p>
        <Detail value="[TODO]" what="disclosure policy details: acknowledgement time, scope, and whether a reward is offered" />
      </p>
    </LegalPage>
  );
}
