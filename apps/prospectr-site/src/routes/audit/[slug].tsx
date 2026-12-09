import type { JSX } from "solid-js";
import { CtaBand, PageHeader } from "~/components/Blocks";
import { StateNote } from "~/components/ContentPage";
import { Breadcrumbs, Seo } from "~/components/Seo";

/*
 * Personal audit report page (FR-WEB-018). The real thing needs signed, expiring
 * links issued by the backend, which do not exist yet. Until they do, no slug can
 * be verified, so this page shows no report for any address and says why.
 * The canonical is the template path, so individual slugs are never indexed.
 */
export default function AuditReport(): JSX.Element {
  return (
    <>
      <Seo title="Audit report" description="Personal audit report pages are not available yet. Run the free website check to see a result now." path="/audit" noindex />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "Audit report" }]} currentPath="/audit" />
        <PageHeader
          eyebrow="Audit report"
          title="This report link cannot be opened yet."
          lead="Personal report pages will let a business open its own audit from a private link in an email. That part of the site has not been built."
        />
        <StateNote
          label="Current state: planned"
          title="No report is stored behind this address."
          body="We cannot check a personal link yet, so we show nothing instead of guessing whose report you meant. If an email from us sent you here, reply to it and we will send the findings directly."
        />
        <div class="mt-10 flex max-w-3xl flex-col gap-2 sm:flex-row">
          <a href="/free-audit" class="btn btn-primary">
            Run the free check now
          </a>
          <a href="/how-we-found-you" class="btn btn-ghost">
            Why did you email me?
          </a>
          <a href="/contact" class="btn btn-ghost">
            Contact us
          </a>
        </div>
      </section>
      <CtaBand />
    </>
  );
}
