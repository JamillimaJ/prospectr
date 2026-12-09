import type { JSX } from "solid-js";
import { company } from "~/content/company";
import { locale } from "~/content/pricing";
import { formatMoney, formatNumber } from "~/lib/format";
import { calculateRoi, type RoiInputs } from "~/lib/roi";
import { Seo } from "./Seo";

/*
 * The missed-revenue estimate as a single A4 page (FR-WEB-006).
 *
 * The API's PDF service opens /tools/roi-calculator?v=&m=&c=&lo=&hi=&print=1 in a
 * headless browser with print media and saves what it sees, so this component is
 * the PDF. It has no navigation, no banner and no form, and it is sized in
 * millimetres so that it fills one sheet and never spills onto a second.
 */

function range(low: number, high: number, fmt: (n: number) => string): string {
  return Math.round(low) === Math.round(high) ? fmt(low) : `${fmt(low)} to ${fmt(high)}`;
}

function Row(props: { label: string; value: string; note?: string }): JSX.Element {
  return (
    <tr class="border-b border-ink-200 align-baseline">
      <th scope="row" class="py-[2.2mm] pr-4 text-left font-normal text-ink-800">
        {props.label}
        {props.note ? <span class="block text-[8.5pt] leading-snug text-ink-600">{props.note}</span> : null}
      </th>
      <td class="num whitespace-nowrap py-[2.2mm] text-right font-medium text-ink-950">{props.value}</td>
    </tr>
  );
}

export function RoiReport(props: { inputs: RoiInputs }): JSX.Element {
  const result = calculateRoi(props.inputs);
  const low = Math.min(props.inputs.recoverLowPct, props.inputs.recoverHighPct);
  const high = Math.max(props.inputs.recoverLowPct, props.inputs.recoverHighPct);
  // One fixed moment per render, in UTC, so the server and the browser print the same date.
  const made = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date());
  const host = company.siteUrl.replace(/^https?:\/\//, "");

  return (
    <>
      <Seo title="Missed-revenue estimate" description="A one-page summary of a missed-revenue estimate." path="/tools/roi-calculator" noindex />
      <article class="roi-report mx-auto flex flex-col bg-surface text-[10.5pt] leading-normal text-ink-900" data-testid="roi-report">
        <header class="flex items-center justify-between border-b-2 border-ink-900 pb-[4mm]">
          <div class="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" class="size-[8mm] shrink-0" aria-hidden="true">
              <rect width="32" height="32" rx="7" class="fill-ink-900" />
              <circle cx="16" cy="16" r="8" fill="none" stroke-width="2.5" class="stroke-teal-500" />
              <path d="M16 16 21.5 10.5" stroke-width="2.5" stroke-linecap="round" class="stroke-paper" />
              <circle cx="16" cy="16" r="2" class="fill-paper" />
            </svg>
            <span class="font-display text-[15pt] font-semibold tracking-tight text-ink-950">{company.brand}</span>
          </div>
          <p class="text-right font-mono text-[8pt] uppercase tracking-widest text-ink-700">
            Missed-revenue estimate
            <span class="block normal-case tracking-normal text-ink-600">Prepared {made}</span>
          </p>
        </header>

        <h1 class="mt-[7mm] text-[21pt] font-semibold leading-tight text-ink-950">What missed enquiries may be costing</h1>
        <p class="mt-[2mm] max-w-[150mm] text-ink-700">
          A range worked out from the figures entered into the calculator. It multiplies those figures and nothing else.
        </p>

        <section class="mt-[6mm] rounded-lg bg-ink-900 px-[7mm] py-[6mm] text-white" aria-labelledby="report-result">
          <h2 id="report-result" class="font-mono text-[8pt] font-normal uppercase tracking-widest text-teal-300">
            Estimated revenue missed
          </h2>
          <p class="num mt-[2mm] text-[25pt] font-semibold leading-tight">{range(result.monthlyLow, result.monthlyHigh, formatMoney)}</p>
          <p class="text-[9.5pt] text-ink-200">per month, estimated</p>
          <dl class="mt-[4mm] grid grid-cols-2 gap-[5mm] border-t border-ink-700 pt-[3.5mm]">
            <div>
              <dt class="font-mono text-[7.5pt] uppercase tracking-wider text-ink-300">Per year</dt>
              <dd class="num mt-0.5 text-[12pt] font-medium">{range(result.annualLow, result.annualHigh, formatMoney)}</dd>
            </div>
            <div>
              <dt class="font-mono text-[7.5pt] uppercase tracking-wider text-ink-300">Customers per month</dt>
              <dd class="num mt-0.5 text-[12pt] font-medium">{range(result.customersLow, result.customersHigh, formatNumber)}</dd>
            </div>
          </dl>
        </section>

        {/* Two columns on a sheet of paper, one on a phone. A4 is wider than the sm breakpoint. */}
        <div class="mt-[7mm] grid gap-[9mm] sm:grid-cols-2">
          <section class="min-w-0" aria-labelledby="report-inputs">
            <h2 id="report-inputs" class="text-[12pt] font-semibold text-ink-950">
              Inputs
            </h2>
            <table class="mt-[1.5mm] w-full border-t border-ink-300 text-[9.5pt]">
              <caption class="sr-only">Figures entered into the calculator</caption>
              <tbody>
                <Row label="Value of one new customer" value={formatMoney(props.inputs.customerValue)} />
                <Row label="Enquiries missed each month" value={formatNumber(props.inputs.missedPerMonth)} />
                <Row label="Enquiries that become customers" value={`${formatNumber(props.inputs.closeRatePct)}%`} />
              </tbody>
            </table>
          </section>

          <section class="min-w-0" aria-labelledby="report-assumptions">
            <h2 id="report-assumptions" class="text-[12pt] font-semibold text-ink-950">
              Assumptions
            </h2>
            <table class="mt-[1.5mm] w-full border-t border-ink-300 text-[9.5pt]">
              <caption class="sr-only">Assumptions behind the range</caption>
              <tbody>
                <Row label="Share of missed enquiries recovered, cautious" value={`${formatNumber(low)}%`} />
                <Row label="Share of missed enquiries recovered, hopeful" value={`${formatNumber(high)}%`} />
                <Row label="Year" value="12 equal months" />
              </tbody>
            </table>
          </section>
        </div>

        <section class="mt-[7mm]" aria-labelledby="report-sum">
          <h2 id="report-sum" class="text-[12pt] font-semibold text-ink-950">
            The sum
          </h2>
          <p class="num mt-[1.5mm] rounded-md border border-ink-200 bg-ink-50 px-[4mm] py-[3mm] text-[9.5pt] leading-relaxed text-ink-900">
            {formatNumber(props.inputs.missedPerMonth)} missed &times; {formatNumber(low)}% to {formatNumber(high)}% recovered &times;{" "}
            {formatNumber(props.inputs.closeRatePct)}% close rate &times; {formatMoney(props.inputs.customerValue)} ={" "}
            {range(result.monthlyLow, result.monthlyHigh, formatMoney)} per month
          </p>
          <ul class="mt-[3mm] list-disc space-y-[1mm] pl-[5mm] text-[9pt] text-ink-800">
            <li>No website recovers every missed enquiry. The recovered share is the uncertain part, which is why the answer is a range.</li>
            <li>The starting values in the calculator are placeholders, not industry benchmarks. Every figure above was open to change.</li>
            <li>Nothing here was measured on a website. The free website check does that, and reports findings rather than money.</li>
          </ul>
        </section>

        <footer class="mt-auto pt-[7mm]">
          <p class="rounded-md border border-high/40 bg-high-tint px-[4mm] py-[3mm] text-[9pt] leading-snug text-high">
            <strong class="font-semibold">An estimate, not a forecast.</strong> This page is an illustration built on the assumptions shown. It is not a promise of
            results, a guarantee or financial advice, and it should not be relied on as one.
          </p>
          <p class="mt-[3.5mm] flex items-baseline justify-between gap-4 border-t border-ink-200 pt-[2.5mm] text-[8pt] text-ink-600">
            <span>
              Made with the {company.brand} ROI calculator. Recalculate at <span class="num text-ink-800">{host}/tools/roi-calculator</span>
            </span>
            <span class="num shrink-0">Page 1 of 1</span>
          </p>
        </footer>
      </article>
    </>
  );
}
