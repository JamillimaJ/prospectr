import { useSearchParams } from "@solidjs/router";
import { Show, type JSX } from "solid-js";
import { PageHeader } from "~/components/Blocks";
import { InquiryForm } from "~/components/InquiryForm";
import { Breadcrumbs, Seo } from "~/components/Seo";
import { company, isPlaceholder } from "~/content/company";

export default function Contact(): JSX.Element {
  const [params] = useSearchParams<{ url?: string }>();
  const hasDirectContact = !isPlaceholder(company.contactEmail) || !isPlaceholder(company.phone) || !isPlaceholder(company.postalAddress);

  return (
    <>
      <Seo title="Contact" description="Ask about an audit, a fix or a rebuild. Tell us about your website and we will reply by email." path="/contact" />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "Contact" }]} currentPath="/contact" />
        <div class="grid gap-12 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
          <div>
            <PageHeader
              eyebrow="Contact"
              title="Tell us about your website."
              lead="A few lines is enough. If you have run the free check, mention anything in the result you want explained."
            />
            <dl class="mt-10 grid gap-6 border-t border-ink-200 pt-8 text-[0.9375rem]">
              <div>
                <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">What happens next</dt>
                <dd class="mt-1 text-ink-800">
                  We read your message and reply by email
                  <Show when={company.replyPromise} fallback=".">
                    {" "}
                    {company.replyPromise}.
                  </Show>
                </dd>
              </div>
              <Show when={hasDirectContact}>
                <div>
                  <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Other ways to reach us</dt>
                  <dd class="mt-1 grid gap-1 text-ink-800">
                    <Show when={!isPlaceholder(company.contactEmail)}>
                      <a href={`mailto:${company.contactEmail}`} class="link">
                        {company.contactEmail}
                      </a>
                    </Show>
                    <Show when={!isPlaceholder(company.phone)}>
                      <a href={`tel:${company.phone.replace(/[^+\d]/g, "")}`} class="link">
                        {company.phone}
                      </a>
                    </Show>
                    <Show when={!isPlaceholder(company.postalAddress)}>
                      <span>{company.postalAddress}</span>
                    </Show>
                  </dd>
                </div>
              </Show>
              <div>
                <dt class="font-mono text-xs uppercase tracking-wider text-ink-600">Did we email you first?</dt>
                <dd class="mt-1 text-ink-800">
                  <a href="/how-we-found-you" class="link">
                    How we found you
                  </a>{" "}
                  explains where your details came from.{" "}
                  <a href="/unsubscribe" class="link">
                    Unsubscribe
                  </a>{" "}
                  stops it.
                </dd>
              </div>
            </dl>
          </div>

          <div class="card p-5 sm:p-8">
            <h2 class="sr-only">Enquiry form</h2>
            <InquiryForm source="contact_form" idPrefix="contact" thankYou="contact" url={params.url} />
          </div>
        </div>
      </section>
    </>
  );
}
