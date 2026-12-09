import { useNavigate } from "@solidjs/router";
import { createSignal, For, Show, type JSX } from "solid-js";
import { createStore } from "solid-js/store";
import { industries } from "~/content/industries";
import { track } from "~/lib/analytics";
import { ApiError, publicApi, rateLimitMessage, type InquirySource } from "~/lib/api";
import { getAttribution } from "~/lib/attribution";
import { trackConversion } from "~/lib/experiments";
import { looksLikeEmail } from "~/lib/format";
import { createFormToken, submitWithFormToken } from "~/lib/formToken";
import { Attachments } from "./Attachments";
import { Checkbox, Honeypot, SelectField, Spinner, TextArea, TextField } from "./Field";

interface InquiryFormProps {
  source: InquirySource;
  /** Prefix that keeps element ids unique when two forms share a page. */
  idPrefix?: string;
  /** Segment for the confirmation page: /thank-you/<kind>. */
  thankYou?: "contact" | "estimate" | "service" | "industry";
  /** With source "page": the path of the page the form sits on, sent as page_path. */
  pagePath?: string;
  submitLabel?: string;
  /** Preset industry name; hides the industry select. */
  niche?: string;
  /** Initial website address. */
  url?: string;
  notesLabel?: string;
  notesHint?: string;
  /** Text added to the top of the notes sent to the team, such as calculator inputs. */
  context?: () => string;
  /** Leave out the phone and industry fields for a shorter form. */
  compact?: boolean;
}

type FieldName = "name" | "email" | "phone" | "url" | "niche" | "notes" | "consent";

/** The one enquiry form, used on contact, service, industry and calculator pages (FR-WEB-007). */
export function InquiryForm(props: InquiryFormProps): JSX.Element {
  const navigate = useNavigate();
  const p = props.idPrefix ?? "inq";

  const [values, setValues] = createStore({
    name: "",
    email: "",
    phone: "",
    url: props.url ?? "",
    niche: props.niche ?? "",
    notes: "",
    consent: false,
    company_website: "",
  });
  const [errors, setErrors] = createStore<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [retrying, setRetrying] = createSignal(false);
  const [attachmentIds, setAttachmentIds] = createSignal<string[]>([]);
  const [uploading, setUploading] = createSignal(false);
  const tokens = createFormToken();
  let formEl: HTMLFormElement | undefined;

  function validate(): Partial<Record<FieldName, string>> {
    const found: Partial<Record<FieldName, string>> = {};
    if (values.name.trim().length < 2) found.name = "Enter your name.";
    if (!looksLikeEmail(values.email)) found.email = "Enter an email address we can reply to.";
    if (!values.consent) found.consent = "Tick the box so we are allowed to reply to you.";
    return found;
  }

  function showErrors(found: Partial<Record<FieldName, string>>): void {
    setErrors({ name: undefined, email: undefined, phone: undefined, url: undefined, niche: undefined, notes: undefined, consent: undefined, ...found });
    const first = (["name", "email", "phone", "url", "niche", "notes", "consent"] as FieldName[]).find((f) => found[f]);
    if (first) formEl?.querySelector<HTMLElement>(`#${p}-${first}`)?.focus();
  }

  async function onSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (busy()) return;
    setFormError("");

    const found = validate();
    if (Object.keys(found).length > 0) {
      showErrors(found);
      setFormError("Some details need another look. Each one is marked below.");
      return;
    }
    showErrors({});
    if (uploading()) {
      setFormError("A file is still uploading. Wait for it to finish, or remove it, then send.");
      return;
    }

    const extra = props.context?.().trim();
    const notes = [extra, values.notes.trim()].filter(Boolean).join("\n\n");
    const ids = attachmentIds();

    setBusy(true);
    try {
      await submitWithFormToken(
        tokens,
        (formToken) =>
          publicApi.submitInquiry({
            name: values.name.trim(),
            email: values.email.trim(),
            phone: values.phone.trim() || undefined,
            url: values.url.trim() || undefined,
            niche: values.niche || undefined,
            notes: notes || undefined,
            consent: true,
            utm: getAttribution(),
            source: props.source,
            page_path: props.source === "page" ? (props.pagePath ?? window.location.pathname).slice(0, 300) : undefined,
            company_website: values.company_website,
            form_token: formToken,
            attachment_ids: ids.length > 0 ? ids : undefined,
          }),
        () => setRetrying(true),
      );
      track("inquiry_submitted");
      trackConversion("inquiry_submitted");
      navigate(`/thank-you/${props.thankYou ?? "contact"}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.isRateLimited) {
          setFormError(rateLimitMessage(err.retryAfterSeconds));
        } else if (Object.keys(err.fieldErrors).length > 0) {
          const known: Partial<Record<FieldName, string>> = {};
          const unknown: string[] = [];
          for (const [field, message] of Object.entries(err.fieldErrors)) {
            if (["name", "email", "phone", "url", "niche", "notes", "consent"].includes(field)) known[field as FieldName] = message;
            else unknown.push(message);
          }
          showErrors(known);
          setFormError(unknown.length ? unknown.join(" ") : "Some details were not accepted. Each one is marked below.");
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError("Something went wrong on our side. Please try again.");
      }
    } finally {
      setBusy(false);
      setRetrying(false);
    }
  }

  return (
    <form ref={formEl} onSubmit={onSubmit} noValidate class="grid gap-5" aria-busy={busy()}>
      <div role="alert" aria-live="assertive">
        <Show when={formError()}>
          <p class="rounded-md border border-critical/30 bg-critical-tint px-4 py-3 text-sm font-medium text-critical">{formError()}</p>
        </Show>
      </div>

      <div class="grid gap-5 sm:grid-cols-2">
        <TextField
          id={`${p}-name`}
          name="name"
          label="Your name"
          autocomplete="name"
          value={values.name}
          onInput={(e) => setValues("name", e.currentTarget.value)}
          error={errors.name}
        />
        <TextField
          id={`${p}-email`}
          name="email"
          label="Email"
          type="email"
          inputmode="email"
          autocomplete="email"
          spellcheck={false}
          value={values.email}
          onInput={(e) => setValues("email", e.currentTarget.value)}
          error={errors.email}
        />
      </div>

      <div class="grid gap-5 sm:grid-cols-2">
        <TextField
          id={`${p}-url`}
          name="url"
          label="Website address"
          optional
          type="text"
          inputmode="url"
          autocomplete="url"
          autocapitalize="none"
          spellcheck={false}
          placeholder="yourbusiness.com"
          class={props.compact ? "sm:col-span-2" : undefined}
          value={values.url}
          onInput={(e) => setValues("url", e.currentTarget.value)}
          error={errors.url}
        />
        <Show when={!props.compact}>
          <TextField
            id={`${p}-phone`}
            name="phone"
            label="Phone"
            optional
            type="tel"
            inputmode="tel"
            autocomplete="tel"
            value={values.phone}
            onInput={(e) => setValues("phone", e.currentTarget.value)}
            error={errors.phone}
          />
        </Show>
      </div>

      <Show when={!props.compact && !props.niche}>
        <SelectField
          id={`${p}-niche`}
          name="niche"
          label="Type of business"
          optional
          value={values.niche}
          onChange={(e) => setValues("niche", e.currentTarget.value)}
          error={errors.niche}
        >
          <option value="">Choose one</option>
          <For each={industries}>{(i) => <option value={i.name}>{i.name}</option>}</For>
          <option value="Other">Something else</option>
        </SelectField>
      </Show>

      <TextArea
        id={`${p}-notes`}
        name="notes"
        label={props.notesLabel ?? "What would you like help with?"}
        optional
        hint={props.notesHint}
        maxLength={4000}
        value={values.notes}
        onInput={(e) => setValues("notes", e.currentTarget.value)}
        error={errors.notes}
      />

      <Show when={!props.compact}>
        <Attachments
          idPrefix={p}
          tokens={tokens}
          onChange={(ids, stillUploading) => {
            setAttachmentIds(ids);
            setUploading(stillUploading);
          }}
        />
      </Show>

      <Honeypot idPrefix={p} value={values.company_website} onInput={(v) => setValues("company_website", v)} />

      <Checkbox id={`${p}-consent`} checked={values.consent} onChange={(v) => setValues("consent", v)} error={errors.consent} required>
        I agree that you may use these details to reply to my enquiry, as described in the{" "}
        <a href="/privacy" class="link">
          privacy policy
        </a>
        .
      </Checkbox>

      <div>
        <button type="submit" class="btn btn-primary w-full sm:w-auto" disabled={busy()}>
          <Show when={busy()}>
            <Spinner />
          </Show>
          {busy() ? "Sending" : (props.submitLabel ?? "Send enquiry")}
        </button>
        <p class="mt-2 text-sm text-ink-700" role="status" aria-live="polite">
          <Show when={retrying()}>That did not go through the first time. Trying once more, this takes a few seconds.</Show>
        </p>
      </div>
    </form>
  );
}
