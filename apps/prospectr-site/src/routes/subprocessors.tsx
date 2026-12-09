import { For, type JSX } from "solid-js";
import { Detail, LegalPage } from "~/components/LegalPage";
import { company } from "~/content/company";

/** Subprocessor list. Reads company.subprocessors, which is still a placeholder. */
export default function Subprocessors(): JSX.Element {
  return (
    <LegalPage title="Subprocessors" description="The third parties that process personal data on Prospectr's behalf, and what each one does." path="/subprocessors">
      <h2>What a subprocessor is</h2>
      <p>
        A subprocessor is another company that handles personal data for us so that we can run the service: the firm that hosts our servers, for example, or the one that delivers
        our email. Each works under a contract that limits what it may do with the data.
      </p>

      <h2>Current list</h2>
      <ul>
        <For each={company.subprocessors}>
          {(item) => (
            <li>
              <Detail value={item} what="subprocessor name, what it does, and where it processes data" />
            </li>
          )}
        </For>
      </ul>

      <h2>What this site loads from other companies</h2>
      <p>
        Nothing. The pages load no third-party scripts, fonts or trackers from another company's servers. Fonts are served from this site, and usage counts, where you allow them,
        go to our own server.
      </p>

      <h2>Changes</h2>
      <p>
        When a subprocessor is added or replaced, this page changes first. <Detail value="[TODO]" what="notice period for subprocessor changes and how clients are told, as agreed in the DPA" />
      </p>
      <p>
        See also the{" "}
        <a href="/dpa" class="link">
          data processing agreement
        </a>{" "}
        and the{" "}
        <a href="/privacy" class="link">
          privacy policy
        </a>
        .
      </p>
    </LegalPage>
  );
}
