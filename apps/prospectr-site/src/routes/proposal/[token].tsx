import type { JSX } from "solid-js";
import { PageHeader } from "~/components/Blocks";
import { StateNote } from "~/components/ContentPage";
import { Breadcrumbs, Seo } from "~/components/Seo";

/*
 * Proposal page. Proposals will open from a private, expiring link once the
 * client portal exists. Until then no token can be verified, so no proposal is
 * shown for any address. The canonical is the template path and the page is noindex.
 */
export default function Proposal(): JSX.Element {
  return (
    <>
      <Seo title="Proposal" description="Online proposal pages are not available yet. Quotes are sent by email." path="/proposal" noindex />
      <section class="shell py-10 sm:py-14">
        <Breadcrumbs items={[{ label: "Proposal" }]} currentPath="/proposal" />
        <PageHeader
          eyebrow="Proposal"
          title="This proposal link cannot be opened yet."
          lead="Proposals will be readable, and acceptable, from a private link. That belongs to the client portal, which has not been built."
        />
        <StateNote
          label="Current state: planned"
          title="No proposal is stored behind this address."
          body="Today every quote is a written document sent by email. If you are expecting one and cannot find it, tell us and we will send it again."
        />
        <div class="mt-10 flex max-w-3xl flex-col gap-2 sm:flex-row">
          <a href="/contact" class="btn btn-primary">
            Ask us to resend a quote
          </a>
          <a href="/get-quote" class="btn btn-ghost">
            Request a new quote
          </a>
        </div>
      </section>
    </>
  );
}
