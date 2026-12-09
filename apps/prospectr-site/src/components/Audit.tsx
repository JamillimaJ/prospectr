import { For, type JSX } from "solid-js";
import { categories, severityLabels, severityOrder, severityWeights, type Severity } from "~/content/audit";

const severityClass: Record<Severity, string> = {
  critical: "bg-critical-tint text-critical",
  high: "bg-high-tint text-high",
  medium: "bg-medium-tint text-medium",
  low: "bg-low-tint text-low",
};

export function SeverityBadge(props: { severity: Severity }): JSX.Element {
  return (
    <span class={`inline-flex items-center rounded-sm px-2 py-0.5 font-mono text-xs font-medium uppercase tracking-wider ${severityClass[props.severity]}`}>
      {severityLabels[props.severity]}
    </span>
  );
}

/** Where a score sits. Colour is paired with a word so it never carries meaning alone. */
export function scoreBand(score: number): { label: string; stroke: string; text: string } {
  if (score >= 80) return { label: "In good order", stroke: "stroke-success", text: "text-success" };
  if (score >= 50) return { label: "Needs attention", stroke: "stroke-high", text: "text-high" };
  return { label: "Serious problems", stroke: "stroke-critical", text: "text-critical" };
}

/** Circular gauge for the 0 to 100 score. */
export function ScoreDial(props: { score: number; size?: number }): JSX.Element {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const band = () => scoreBand(props.score);
  const offset = () => circumference * (1 - Math.max(0, Math.min(100, props.score)) / 100);
  return (
    <div
      class="relative shrink-0"
      style={{ width: `${props.size ?? 148}px`, height: `${props.size ?? 148}px` }}
      role="img"
      aria-label={`Score ${props.score} out of 100. ${band().label}.`}
    >
      <svg viewBox="0 0 120 120" class="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={radius} fill="none" stroke-width="9" class="stroke-ink-100" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke-width="9"
          stroke-linecap="round"
          class={`${band().stroke} transition-[stroke-dashoffset] duration-700`}
          stroke-dasharray={String(circumference)}
          stroke-dashoffset={String(offset())}
        />
      </svg>
      <div class="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
        <span class="num text-4xl font-semibold leading-none text-ink-950">{props.score}</span>
        <span class="mt-1 font-mono text-xs text-ink-600">/ 100</span>
      </div>
    </div>
  );
}

/**
 * The instrument panel on the home page: what is measured and how the score is
 * computed. Every figure is the engine's real scoring rule, not a sample result.
 */
export function MethodPanel(props: { checks?: number }): JSX.Element {
  return (
    <div class="card overflow-hidden">
      <div class="flex items-center justify-between gap-3 border-b border-ink-200 bg-ink-50 px-5 py-3">
        <p class="eyebrow !text-ink-700">What the check measures</p>
        <p class="shrink-0 font-mono text-xs text-ink-700">
          {/* The live count of rules, when the API supplied one. */}
          {props.checks ? `${props.checks} checks, ` : ""}
          {categories.length} categories
        </p>
      </div>
      <dl>
        <For each={categories}>
          {(cat, i) => (
            <div class="grid grid-cols-[2rem_1fr] gap-x-3 border-b border-ink-100 px-5 py-3 sm:grid-cols-[2rem_7.5rem_1fr]">
              <span class="num pt-0.5 text-xs text-ink-500" aria-hidden="true">
                {String(i() + 1).padStart(2, "0")}
              </span>
              <dt class="text-sm font-semibold text-ink-950">{cat.label}</dt>
              <dd class="col-start-2 text-sm leading-snug text-ink-700 sm:col-start-3">{cat.checks}</dd>
            </div>
          )}
        </For>
      </dl>
      <div class="px-5 py-4">
        <p class="text-sm font-semibold text-ink-950">How the score is worked out</p>
        <p class="mt-1 text-sm text-ink-700">Start at 100. Each finding takes points off by severity. The floor is 0.</p>
        <ul class="mt-3 grid grid-cols-2 gap-2">
          <For each={severityOrder}>
            {(sev) => (
              <li class="flex items-center justify-between gap-2 rounded-md border border-ink-200 px-2.5 py-2">
                <SeverityBadge severity={sev} />
                <span class="num text-sm font-medium text-ink-950">
                  <span class="sr-only">minus </span>
                  <span aria-hidden="true">-</span>
                  {severityWeights[sev]}
                </span>
              </li>
            )}
          </For>
        </ul>
      </div>
    </div>
  );
}
