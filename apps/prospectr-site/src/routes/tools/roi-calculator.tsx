import { useSearchParams } from "@solidjs/router";
import { createMemo, createSignal, onCleanup, Show, type JSX } from "solid-js";
import { createStore } from "solid-js/store";
import { PageHeader } from "~/components/Blocks";
import { InquiryForm } from "~/components/InquiryForm";
import { Breadcrumbs, Seo } from "~/components/Seo";
import { RoiReport } from "~/components/RoiReport";
import { Spinner } from "~/components/Field";
import { currency } from "~/content/pricing";
import { track } from "~/lib/analytics";
import { ApiError, publicApi, rateLimitMessage } from "~/lib/api";
import { formatMoney, formatNumber } from "~/lib/format";
import { PRINT_PARAM } from "~/lib/print";
import { calculateRoi, clampInput, roiFromQuery, roiLimits, roiToQuery, type RoiInputs } from "~/lib/roi";

interface NumberInputProps {
  id: keyof RoiInputs;
  label: string;
  hint: string;
  suffix?: string;
  prefix?: string;
  value: number;
  onChange: (value: number) => void;
}

function NumberInput(props: NumberInputProps): JSX.Element {
  const limits = roiLimits[props.id];
  return (
    <div>
      <label for={`roi-${props.id}`} class="field-label">
        {props.label}
      </label>
      <div class="relative">
        <Show when={props.prefix}>
          <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono text-sm text-ink-600" aria-hidden="true">
            {props.prefix}
          </span>
        </Show>
        <input
          id={`roi-${props.id}`}
          name={props.id}
          type="number"
          inputmode="decimal"
          min={limits.min}
          max={limits.max}
          step={limits.step}
          class="field-input num"
          classList={{ "!pl-14": Boolean(props.prefix), "!pr-10": Boolean(props.suffix) }}
          value={props.value}
          aria-describedby={`roi-${props.id}-hint`}
          onInput={(e) => {
            const raw = e.currentTarget.value;
            if (raw === "") return;
            props.onChange(clampInput(props.id, Number(raw)));
          }}
          onBlur={(e) => {
            // Show the value actually in use, after clamping or an emptied field.
            e.currentTarget.value = String(props.value);
          }}
        />
        <Show when={props.suffix}>
          <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-sm text-ink-600" aria-hidden="true">
            {props.suffix}
          </span>
        </Show>
      </div>
      <p id={`roi-${props.id}-hint`} class="field-hint">
        {props.hint}
      </p>
    </div>
  );
}

/**
 * /tools/roi-calculator, and with `print=1` the one-page report the PDF service prints.
 * Both read the same five query parameters: v, m, c, lo, hi (see lib/roi.ts).
 */
export default function RoiCalculatorPage(): JSX.Element {
  const [params] = useSearchParams();
  return (
    <Show when={params[PRINT_PARAM] === "1"} fallback={<Calculator />}>
      <RoiReport inputs={roiFromQuery(params)} />
    </Show>
  );
}

function Calculator(): JSX.Element {
  const [params] = useSearchParams();
  const [inputs, setInputs] = createStore<RoiInputs>(roiFromQuery(params));
  const [copied, setCopied] = createSignal<"" | "ok" | "fail">("");
  const [pdf, setPdf] = createSignal<{ state: "idle" | "busy" | "done" | "error"; message?: string }>({ state: "idle" });
  const result = createMemo(() => calculateRoi(inputs));
  let used = false;
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(copyTimer));

  async function downloadPdf(): Promise<void> {
    if (pdf().state === "busy") return;
    setPdf({ state: "busy" });
    try {
      const blob = await publicApi.roiPdf(shareQuery());
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = "prospectr-missed-revenue-estimate.pdf";
      document.body.append(link);
      link.click();
      link.remove();
      // Give the browser a moment to start the save before the blob is released.
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
      track("pdf_downloaded");
      setPdf({ state: "done", message: "PDF saved to your downloads." });
    } catch (err) {
      const reason =
        err instanceof ApiError && err.isRateLimited
          ? rateLimitMessage(err.retryAfterSeconds)
          : "The PDF could not be made just now.";
      setPdf({ state: "error", message: `${reason} You can still use "Print" and choose "Save as PDF".` });
    }
  }

  function update(key: keyof RoiInputs, value: number): void {
    setInputs(key, value);
    if (!used) {
      used = true;
      track("calculator_used");
    }
  }

  const shareQuery = () => roiToQuery(inputs);

  async function copyLink(): Promise<void> {
    const link = `${window.location.origin}/tools/roi-calculator?${shareQuery()}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => setCopied(""), 4000);
  }

  const range = (low: number, high: number, fmt: (n: number) => string): string => (Math.round(low) === Math.round(high) ? fmt(low) : `${fmt(low)} to ${fmt(high)}`);

  const summary = (): string =>
    [
      "ROI calculator inputs (visitor's own estimate):",
      `- Value of one customer: ${formatMoney(inputs.customerValue)}`,
      `- Missed enquiries per month: ${inputs.missedPerMonth}`,
      `- Close rate: ${inputs.closeRatePct}%`,
      `- Share a better site recovers: ${Math.min(inputs.recoverLowPct, inputs.recoverHighPct)}% to ${Math.max(inputs.recoverLowPct, inputs.recoverHighPct)}%`,
      `- Estimated range: ${range(result().monthlyLow, result().monthlyHigh, formatMoney)} per month`,
    ].join("\n");

  return (
    <>
      <Seo
        title="ROI calculator"
        description="Estimate what missed calls and enquiries cost your business each month. Your numbers, visible assumptions you can change, and a range rather than a promise."
        path="/tools/roi-calculator"
      />
      <section class="shell pt-10 sm:pt-14">
        <Breadcrumbs items={[{ label: "ROI calculator" }]} currentPath="/tools/roi-calculator" />
        <PageHeader
          eyebrow="Tool / ROI calculator"
          title="What are missed enquiries costing you?"
          lead="Put in your own figures. The answer is a range, because the honest answer is one."
        />

        <div class="mt-6 max-w-3xl rounded-md border border-high/30 bg-high-tint px-4 py-3 text-sm text-high" role="note">
          <strong class="font-semibold">This is an estimate, not a forecast.</strong> It multiplies the numbers you enter. It knows nothing about your business, and it is
          not a promise of results.
        </div>

        <div class="mt-10 grid gap-8 lg:grid-cols-[1fr_1fr] lg:gap-12">
          <form class="grid content-start gap-8" noValidate onSubmit={(e) => e.preventDefault()}>
            <fieldset class="card grid gap-5 p-5 sm:p-7">
              <legend class="float-left mb-1 w-full font-display text-xl font-semibold text-ink-950">Your numbers</legend>
              <NumberInput
                id="customerValue"
                label="What one new customer is worth"
                hint="Average revenue from a customer, over whatever period you think in."
                prefix={currency}
                value={inputs.customerValue}
                onChange={(v) => update("customerValue", v)}
              />
              <NumberInput
                id="missedPerMonth"
                label="Calls or enquiries you miss each month"
                hint="Unanswered calls, visitors who gave up, forms that never arrived. Your best guess."
                value={inputs.missedPerMonth}
                onChange={(v) => update("missedPerMonth", v)}
              />
              <NumberInput
                id="closeRatePct"
                label="Enquiries that become customers"
                hint="Of the enquiries you do handle, how many end in a sale."
                suffix="%"
                value={inputs.closeRatePct}
                onChange={(v) => update("closeRatePct", v)}
              />
            </fieldset>

            <fieldset class="card grid gap-5 p-5 sm:p-7">
              <legend class="float-left w-full font-display text-xl font-semibold text-ink-950">Assumptions</legend>
              <p class="-mt-3 text-sm text-ink-700">
                No website recovers every missed enquiry. This is the share you think a better one would capture. The starting values are placeholders for
                you to change, not industry benchmarks.
              </p>
              <div class="grid gap-5 sm:grid-cols-2">
                <NumberInput
                  id="recoverLowPct"
                  label="Share recovered, cautious"
                  hint="The low end of the range."
                  suffix="%"
                  value={inputs.recoverLowPct}
                  onChange={(v) => update("recoverLowPct", v)}
                />
                <NumberInput
                  id="recoverHighPct"
                  label="Share recovered, hopeful"
                  hint="The high end of the range."
                  suffix="%"
                  value={inputs.recoverHighPct}
                  onChange={(v) => update("recoverHighPct", v)}
                />
              </div>
            </fieldset>
          </form>

          <div class="grid content-start gap-6 lg:sticky lg:top-24 lg:self-start">
            <section class="overflow-hidden rounded-lg bg-ink-900 text-white" aria-labelledby="roi-result-title">
              <div class="p-5 sm:p-7">
                <h2 id="roi-result-title" class="font-mono text-xs font-normal uppercase tracking-widest text-teal-300">
                  Estimated revenue you are missing
                </h2>
                <div aria-live="polite" aria-atomic="true">
                  <p class="num mt-4 text-3xl font-semibold leading-tight sm:text-4xl">{range(result().monthlyLow, result().monthlyHigh, formatMoney)}</p>
                  <p class="mt-1 text-sm text-ink-200">per month, estimated</p>
                </div>
                <dl class="mt-6 grid gap-px overflow-hidden rounded-md bg-ink-700 sm:grid-cols-2">
                  <div class="bg-ink-800 px-4 py-3">
                    <dt class="font-mono text-xs uppercase tracking-wider text-ink-300">Per year</dt>
                    <dd class="num mt-1 text-base font-medium">{range(result().annualLow, result().annualHigh, formatMoney)}</dd>
                  </div>
                  <div class="bg-ink-800 px-4 py-3">
                    <dt class="font-mono text-xs uppercase tracking-wider text-ink-300">Customers per month</dt>
                    <dd class="num mt-1 text-base font-medium">{range(result().customersLow, result().customersHigh, formatNumber)}</dd>
                  </div>
                </dl>
              </div>
              <div class="border-t border-ink-700 bg-ink-950 px-5 py-4 sm:px-7">
                <p class="font-mono text-xs uppercase tracking-wider text-ink-300">The sum</p>
                <p class="num mt-2 text-sm leading-relaxed text-ink-100">
                  {inputs.missedPerMonth} missed &times; {Math.min(inputs.recoverLowPct, inputs.recoverHighPct)}% to {Math.max(inputs.recoverLowPct, inputs.recoverHighPct)}%
                  recovered &times; {inputs.closeRatePct}% close rate &times; {formatMoney(inputs.customerValue)}
                </p>
              </div>
            </section>

            <div class="no-print grid gap-2">
              <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <button type="button" class="btn btn-ink" disabled={pdf().state === "busy"} onClick={() => void downloadPdf()}>
                  <Show when={pdf().state === "busy"}>
                    <Spinner />
                  </Show>
                  {pdf().state === "busy" ? "Preparing PDF" : "Download PDF"}
                </button>
                <button type="button" class="btn btn-ghost" onClick={() => void copyLink()}>
                  Copy link
                </button>
                <button type="button" class="btn btn-ghost" onClick={() => window.print()}>
                  Print
                </button>
              </div>
              <p class="min-h-5 text-sm" role="status" aria-live="polite">
                <Show when={copied() === "ok"}>
                  <span class="text-success">Link to this estimate copied. </span>
                </Show>
                <Show when={copied() === "fail"}>
                  <span class="text-critical">Could not copy. Copy the address from your browser instead. </span>
                </Show>
                <Show when={pdf().state === "done" || pdf().state === "error"}>
                  <span classList={{ "text-success": pdf().state === "done", "text-critical": pdf().state === "error" }}>{pdf().message}</span>
                </Show>
              </p>
            </div>
          </div>
        </div>
      </section>

      <section class="shell no-print mt-16" aria-labelledby="roi-lead-title">
        <div class="card grid gap-8 p-5 sm:p-8 lg:grid-cols-[1fr_1.3fr] lg:gap-12">
          <div>
            <h2 id="roi-lead-title" class="text-2xl font-semibold text-ink-950">
              Want a second opinion on those numbers?
            </h2>
            <p class="mt-3 text-ink-700">
              Entirely optional. Send us your estimate and your web address, and we will tell you which of your site's defects are most likely behind the
              missed enquiries. Your figures above are included with the message.
            </p>
            <p class="mt-3 text-ink-700">
              Or skip the form and{" "}
              <a href="/free-audit" class="link">
                run the free check
              </a>
              .
            </p>
          </div>
          <InquiryForm
            source="roi_calculator"
            idPrefix="roi-lead"
            thankYou="estimate"
            compact
            submitLabel="Send my estimate"
            notesLabel="Anything to add?"
            context={summary}
          />
        </div>
      </section>
    </>
  );
}
