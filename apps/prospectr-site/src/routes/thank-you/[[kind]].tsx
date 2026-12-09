import { useParams } from "@solidjs/router";
import { Show, type JSX } from "solid-js";
import { Seo } from "~/components/Seo";
import { company } from "~/content/company";

const messages: Record<string, { title: string; body: string }> = {
  contact: { title: "Message received.", body: "Thanks for getting in touch. We have your enquiry and will reply by email." },
  estimate: { title: "Estimate received.", body: "Thanks. We have your figures and will reply by email with our view on them." },
  service: { title: "Message received.", body: "Thanks. We have your enquiry about this service and will reply by email." },
  industry: { title: "Message received.", body: "Thanks. We have your enquiry and will reply by email." },
};

/** Confirmation page for every form: /thank-you and /thank-you/<kind> (FR-WEB-007 instant confirmation). */
export default function ThankYou(): JSX.Element {
  const params = useParams<{ kind?: string }>();
  const message = () => messages[params.kind ?? "contact"] ?? messages.contact!;

  return (
    <>
      <Seo title="Thank you" description="Your message has been received." path="/thank-you" noindex />
      <section class="shell py-16 sm:py-24">
        <div class="mx-auto max-w-2xl">
          <svg viewBox="0 0 48 48" class="size-12 text-success" fill="none" aria-hidden="true">
            <circle cx="24" cy="24" r="21" stroke="currentColor" stroke-width="3" />
            <path d="m15 24.5 6.5 6.5L34 18" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <h1 class="mt-6 text-4xl font-semibold text-ink-950 sm:text-5xl">{message().title}</h1>
          <p class="mt-5 text-lg text-ink-700">
            {message().body}
            <Show when={company.replyPromise}> Expect to hear from us {company.replyPromise}.</Show>
          </p>
          <p class="mt-3 text-ink-700">Check your spam folder if nothing arrives. You can opt out of any follow-up with one click.</p>
          <div class="mt-8 flex flex-col gap-2 sm:flex-row">
            <a href="/free-audit" class="btn btn-primary">
              Run the free website check
            </a>
            <a href="/" class="btn btn-ghost">
              Back to the home page
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
