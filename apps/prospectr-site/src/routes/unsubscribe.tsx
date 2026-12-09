import { useSearchParams } from "@solidjs/router";
import { createSignal, Show, type JSX } from "solid-js";
import { Spinner, TextField } from "~/components/Field";
import { Seo } from "~/components/Seo";
import { ApiError, publicApi, rateLimitMessage } from "~/lib/api";
import { looksLikeEmail } from "~/lib/format";

/*
 * Unsubscribe. A link in an email arrives as /unsubscribe?email=..., which fills the
 * field. The opt-out still needs one press of the button: mail scanners and link
 * previewers open links on their own, and a permanent action must not fire from a GET.
 */
export default function Unsubscribe(): JSX.Element {
  const [params] = useSearchParams<{ email?: string }>();
  const [email, setEmail] = createSignal(params.email ?? "");
  const [error, setError] = createSignal("");
  const [formError, setFormError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [done, setDone] = createSignal("");
  let inputEl: HTMLInputElement | undefined;
  let doneHeading: HTMLHeadingElement | undefined;

  async function onSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy()) return;
    setError("");
    setFormError("");
    const value = email().trim();
    if (!looksLikeEmail(value)) {
      setError("Enter the email address we wrote to.");
      inputEl?.focus();
      return;
    }
    setBusy(true);
    try {
      await publicApi.unsubscribe(value);
      setDone(value);
      queueMicrotask(() => doneHeading?.focus());
    } catch (err) {
      if (err instanceof ApiError && err.isRateLimited) setFormError(rateLimitMessage(err.retryAfterSeconds));
      else if (err instanceof ApiError && err.fieldErrors.email) {
        setError(err.fieldErrors.email);
        inputEl?.focus();
      } else if (err instanceof ApiError) setFormError(err.message);
      else setFormError("Something went wrong on our side. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Seo title="Unsubscribe" description="Stop all email from Prospectr. The opt-out is permanent." path="/unsubscribe" noindex />
      <section class="shell py-12 sm:py-20">
        <div class="mx-auto max-w-xl">
          <Show
            when={done()}
            fallback={
              <>
                <p class="eyebrow">Unsubscribe</p>
                <h1 class="mt-3 text-4xl font-semibold text-ink-950">Stop emails from us.</h1>
                <p class="mt-4 text-lg text-ink-700">
                  <Show when={params.email} fallback="Enter the address we wrote to. We will not email it again.">
                    Confirm the address below and press the button. We will not email it again.
                  </Show>
                </p>
                <form onSubmit={onSubmit} noValidate class="card mt-8 grid gap-5 p-5 sm:p-7" aria-busy={busy()}>
                  <div role="alert" aria-live="assertive">
                    <Show when={formError()}>
                      <p class="rounded-md border border-critical/30 bg-critical-tint px-4 py-3 text-sm font-medium text-critical">{formError()}</p>
                    </Show>
                  </div>
                  <TextField
                    ref={inputEl}
                    id="unsub-email"
                    name="email"
                    label="Email address"
                    type="email"
                    inputmode="email"
                    autocomplete="email"
                    spellcheck={false}
                    value={email()}
                    onInput={(e) => setEmail(e.currentTarget.value)}
                    error={error()}
                  />
                  <div>
                    <button type="submit" class="btn btn-primary w-full sm:w-auto" disabled={busy()}>
                      <Show when={busy()}>
                        <Spinner />
                      </Show>
                      {busy() ? "Unsubscribing" : "Unsubscribe"}
                    </button>
                  </div>
                  <p class="text-sm text-ink-700">
                    This is permanent and covers every campaign. We keep a one-way hash of the address so we can go on honouring the opt-out; we do not keep
                    the address itself on that list.
                  </p>
                </form>
                <p class="mt-6 text-sm text-ink-700">
                  Wondering why you heard from us?{" "}
                  <a href="/how-we-found-you" class="link">
                    How we found you
                  </a>
                  .
                </p>
              </>
            }
          >
            <div class="card border-l-4 border-l-success p-6 sm:p-8" role="status">
              <h1 ref={doneHeading} tabindex="-1" class="text-3xl font-semibold text-ink-950 focus:outline-none">
                You are unsubscribed.
              </h1>
              <p class="mt-3 text-ink-800">
                We will not email <span class="num break-all text-[0.9375rem] font-medium">{done()}</span> again. There is nothing else you need to do.
              </p>
              <p class="mt-3 text-sm text-ink-700">
                If you asked us a question directly, we may still answer that one message. To have your data deleted as well, see the{" "}
                <a href="/privacy" class="link">
                  privacy policy
                </a>
                .
              </p>
            </div>
          </Show>
        </div>
      </section>
    </>
  );
}
