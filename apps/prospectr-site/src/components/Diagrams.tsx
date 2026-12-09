import { createUniqueId, For, Match, Show, Switch, type JSX } from "solid-js";
import { findSolution, solutions, type SolutionId } from "~/content/solutions";
import { SectionHeading } from "./Blocks";

/*
 * Solution diagrams (FR-WEB-003). Four hand-drawn inline SVGs, one per solution
 * in content/solutions.ts.
 *
 * They are drawn tall and narrow (300 x 390 units) so the lettering stays readable
 * on a 390 px phone and in a four-column grid on a desktop. Every colour is a theme
 * token applied through a Tailwind class. Shade carries a small, consistent meaning:
 *
 *   ink box     a person
 *   white box   a system or a stage of work
 *   teal box    the outcome
 *   amber box   a warning path (drawn with a dashed line as well, never colour alone)
 *
 * Each drawing is exposed to assistive technology as one image with a title and a
 * description. The numbered boxes match the numbered text alternative that
 * SolutionFigure prints underneath.
 */

type Tone = "person" | "system" | "outcome" | "alert";

const boxClass: Record<Tone, string> = {
  person: "fill-ink-900 stroke-ink-900",
  system: "fill-surface stroke-ink-400",
  outcome: "fill-teal-50 stroke-teal-700",
  alert: "fill-high-tint stroke-high",
};
const labelClass: Record<Tone, string> = {
  person: "fill-white",
  system: "fill-ink-950",
  outcome: "fill-ink-950",
  alert: "fill-ink-950",
};
const subClass: Record<Tone, string> = {
  person: "fill-ink-200",
  system: "fill-ink-700",
  outcome: "fill-ink-800",
  alert: "fill-ink-800",
};

const FULL_X = 14;
const FULL_W = 272;
const FULL_H = 50;
const HALF_W = 130;
const HALF_H = 76;
const LEFT_X = 14;
const RIGHT_X = 156;
const MID = 150;
const LEFT_MID = LEFT_X + HALF_W / 2;
const RIGHT_MID = RIGHT_X + HALF_W / 2;

function Badge(props: { cx: number; cy: number; n: number; onInk?: boolean }): JSX.Element {
  return (
    <>
      <circle cx={props.cx} cy={props.cy} r="11" class={props.onInk ? "fill-teal-300" : "fill-ink-900"} />
      <text x={props.cx} y={props.cy + 4.5} text-anchor="middle" font-size="12.5" font-weight="600" class={`font-mono ${props.onInk ? "fill-ink-950" : "fill-white"}`}>
        {props.n}
      </text>
    </>
  );
}

/** A full-width box: number on the left, a label and one line of detail. */
function Wide(props: { y: number; n: number; tone: Tone; label: string; sub: string; pill?: boolean }): JSX.Element {
  return (
    <g>
      <rect x={FULL_X} y={props.y} width={FULL_W} height={FULL_H} rx={props.pill ? FULL_H / 2 : 8} stroke-width="1.5" class={boxClass[props.tone]} />
      <Badge cx={FULL_X + 26} cy={props.y + FULL_H / 2} n={props.n} onInk={props.tone === "person"} />
      <text x={FULL_X + 48} y={props.y + 21} font-size="14" font-weight="600" class={labelClass[props.tone]}>
        {props.label}
      </text>
      <text x={FULL_X + 48} y={props.y + 38} font-size="12.5" class={subClass[props.tone]}>
        {props.sub}
      </text>
    </g>
  );
}

/** A half-width box for side-by-side branches: number on the top edge, centred text. */
function Half(props: { side: "left" | "right"; y: number; n: number; tone: Tone; label: string; sub: readonly [string, string] }): JSX.Element {
  const x = props.side === "left" ? LEFT_X : RIGHT_X;
  const cx = x + HALF_W / 2;
  return (
    <g>
      <rect x={x} y={props.y} width={HALF_W} height={HALF_H} rx="8" stroke-width="1.5" class={boxClass[props.tone]} />
      <Badge cx={cx} cy={props.y} n={props.n} onInk={props.tone === "person"} />
      <text x={cx} y={props.y + 30} text-anchor="middle" font-size="13.5" font-weight="600" class={labelClass[props.tone]}>
        {props.label}
      </text>
      <text x={cx} y={props.y + 48} text-anchor="middle" font-size="12.5" class={subClass[props.tone]}>
        {props.sub[0]}
      </text>
      <text x={cx} y={props.y + 64} text-anchor="middle" font-size="12.5" class={subClass[props.tone]}>
        {props.sub[1]}
      </text>
    </g>
  );
}

function Head(props: { x: number; y: number }): JSX.Element {
  return <path d={`M${props.x - 5} ${props.y - 8} L${props.x + 5} ${props.y - 8} L${props.x} ${props.y} Z`} class="fill-ink-600" />;
}

/** A straight arrow pointing down from y1 to y2. */
function Down(props: { x: number; y1: number; y2: number }): JSX.Element {
  return (
    <>
      <path d={`M${props.x} ${props.y1} V${props.y2 - 7}`} fill="none" stroke-width="1.75" class="stroke-ink-600" />
      <Head x={props.x} y={props.y2} />
    </>
  );
}

/** One arm of a fork: down from the centre, across at `bar`, then down to the branch. */
function Arm(props: { to: number; from: number; bar: number; end: number; dashed?: boolean }): JSX.Element {
  return (
    <>
      <path
        d={`M${MID} ${props.from} V${props.bar} H${props.to} V${props.end - 7}`}
        fill="none"
        stroke-width="1.75"
        stroke-linejoin="round"
        stroke-dasharray={props.dashed ? "5 4" : undefined}
        class="stroke-ink-600"
      />
      <Head x={props.to} y={props.end} />
    </>
  );
}

function BookingCrm(): JSX.Element {
  return (
    <>
      <Wide y={14} n={1} tone="person" label="Customer" sub="On a phone, on your website" />
      <Down x={MID} y1={64} y2={100} />
      <Wide y={100} n={2} tone="system" label="Booking or enquiry form" sub="Asks only what the job needs" />
      <Down x={MID} y1={150} y2={186} />
      <Wide y={186} n={3} tone="system" label="Request record" sub="Saved once, with its source" />
      <Arm from={236} bar={258} to={LEFT_MID} end={283} />
      <Arm from={236} bar={258} to={RIGHT_MID} end={283} />
      <Half side="left" y={294} n={4} tone="outcome" label="Confirmation" sub={["Sent to the", "customer"]} />
      <Half side="right" y={294} n={5} tone="outcome" label="Notification" sub={["Sent to your", "team"]} />
    </>
  );
}

function PosInventory(): JSX.Element {
  return (
    <>
      <Wide y={14} n={1} tone="system" label="Till or POS system" sub="Where you already sell" />
      <Down x={MID} y1={64} y2={92} />
      <Wide y={92} n={2} tone="system" label="Catalogue sync" sub="Products, prices, availability" />
      <Arm from={142} bar={160} to={LEFT_MID} end={179} />
      <Arm from={142} bar={160} to={RIGHT_MID} end={179} dashed />
      <Half side="left" y={190} n={3} tone="outcome" label="Your website" sub={["Matches the", "shelf"]} />
      <Half side="right" y={190} n={4} tone="alert" label="Failure alert" sub={["Sent to you if", "a sync fails"]} />
      <Down x={LEFT_MID} y1={266} y2={316} />
      <Wide y={316} n={5} tone="person" label="Shopper" sub="Checks stock before travelling" />
    </>
  );
}

function WebsiteRebuild(): JSX.Element {
  return (
    <>
      <Wide y={14} n={1} tone="system" label="Audit findings" sub="Ranked, with evidence" />
      <Down x={MID} y1={64} y2={92} />
      <Wide y={92} n={2} tone="system" label="Page plan" sub="Agreed before design starts" />
      <Down x={MID} y1={142} y2={170} />
      <Wide y={170} n={3} tone="system" label="Mobile-first build" sub="390 px phone first, then wider" />
      <Down x={MID} y1={220} y2={248} />
      <Wide y={248} n={4} tone="system" label="Redirects" sub="Old addresses keep working" />
      <Down x={MID} y1={298} y2={326} />
      <Wide y={326} n={5} tone="outcome" label="Re-audit" sub="Same rules, before and after" />
    </>
  );
}

function WorkflowAutomation(): JSX.Element {
  return (
    <>
      <Wide y={14} n={1} tone="system" label="Enquiry arrives" sub="Form, phone note or email" />
      <Down x={MID} y1={64} y2={92} />
      <Wide y={92} n={2} tone="system" label="One record" sub="Details typed once" />
      <Down x={MID} y1={142} y2={170} />
      <Wide y={170} n={3} tone="outcome" pill label="Same every time?" sub="Each next step is sorted" />
      <Arm from={220} bar={252} to={LEFT_MID} end={283} />
      <Arm from={220} bar={252} to={RIGHT_MID} end={283} />
      <text x={LEFT_MID + 28} y={245} text-anchor="middle" font-size="12.5" font-weight="600" class="fill-ink-800">
        Yes
      </text>
      <text x={RIGHT_MID - 28} y={245} text-anchor="middle" font-size="12.5" font-weight="600" class="fill-ink-800">
        No
      </text>
      <Half side="left" y={294} n={4} tone="system" label="Automatic step" sub={["Reminder, follow-up", "or hand-off"]} />
      <Half side="right" y={294} n={5} tone="person" label="A person" sub={["Makes the", "judgement call"]} />
    </>
  );
}

/**
 * One diagram as an accessible image. Pass `idPrefix` only when a stable id is
 * wanted; by default each instance gets its own, so the same diagram can appear
 * twice on a page without clashing ids.
 */
export function SolutionDiagram(props: { id: SolutionId; idPrefix?: string; class?: string }): JSX.Element {
  const uid = createUniqueId();
  const base = () => `${props.idPrefix ?? `diagram-${uid}`}-${props.id}`;
  const solution = () => findSolution(props.id);
  return (
    <svg
      viewBox="0 0 300 390"
      role="img"
      aria-labelledby={`${base()}-title ${base()}-desc`}
      class={`block h-auto w-full font-sans ${props.class ?? ""}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <title id={`${base()}-title`}>{solution().svgTitle}</title>
      <desc id={`${base()}-desc`}>{solution().svgDesc}</desc>
      <Switch>
        <Match when={props.id === "booking-crm"}>
          <BookingCrm />
        </Match>
        <Match when={props.id === "pos-inventory"}>
          <PosInventory />
        </Match>
        <Match when={props.id === "website-rebuild"}>
          <WebsiteRebuild />
        </Match>
        <Match when={props.id === "workflow-automation"}>
          <WorkflowAutomation />
        </Match>
      </Switch>
    </svg>
  );
}

function StepList(props: { id: SolutionId; class?: string }): JSX.Element {
  return (
    <ol class={`grid gap-2 ${props.class ?? ""}`}>
      <For each={findSolution(props.id).steps}>
        {(step, i) => (
          <li class="grid grid-cols-[1.5rem_1fr] gap-x-2 text-sm leading-relaxed text-ink-800">
            <span class="num pt-px text-xs font-medium leading-6 text-ink-600" aria-hidden="true">
              {i() + 1}
            </span>
            <span>
              <span class="sr-only">Step {i() + 1}: </span>
              {step}
            </span>
          </li>
        )}
      </For>
    </ol>
  );
}

interface SolutionFigureProps {
  id: SolutionId;
  idPrefix?: string;
  /**
   * How the text alternative is shown under the drawing: "list" prints it in
   * full, "details" tucks it behind a disclosure to keep a card short.
   */
  alt?: "list" | "details";
  /** Caption under the drawing. Defaults to the solution summary; pass false to leave it out. */
  caption?: string | false;
  class?: string;
}

/** A diagram with its caption and its text alternative, as one figure. */
export function SolutionFigure(props: SolutionFigureProps): JSX.Element {
  const solution = () => findSolution(props.id);
  return (
    <figure class={props.class}>
      <div class="rounded-lg border border-ink-200 bg-ink-50 p-3 sm:p-4">
        <SolutionDiagram id={props.id} idPrefix={props.idPrefix} class="mx-auto max-w-[22rem]" />
      </div>
      <figcaption class="mt-3">
        <Show when={props.caption !== false}>
          <p class="text-sm leading-relaxed text-ink-700">{props.caption || solution().summary}</p>
        </Show>
        <Show
          when={props.alt === "details"}
          fallback={
            <>
              <p class="mt-4 font-mono text-xs uppercase tracking-wider text-ink-600">The diagram, step by step</p>
              <StepList id={props.id} class="mt-2" />
            </>
          }
        >
          <details class="group mt-2">
            <summary class="link inline-flex min-h-8 cursor-pointer items-center text-sm font-medium">Text version of this diagram</summary>
            <StepList id={props.id} class="mt-2" />
          </details>
        </Show>
      </figcaption>
    </figure>
  );
}

/** Home page section: the four solutions side by side, each linking to its service page. */
export function SolutionShowcase(): JSX.Element {
  return (
    <section class="shell pt-20 sm:pt-24" aria-labelledby="solutions-title">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading
          id="solutions-title"
          eyebrow="How the pieces connect"
          title="Four systems, drawn out."
          lead="When the website has to do more than be read, this is what gets joined to it. Each drawing has a text version underneath."
        />
        <a href="/solutions" class="link text-sm font-medium">
          All solutions
        </a>
      </div>
      <ul class="mt-10 grid gap-x-5 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
        <For each={solutions}>
          {(solution) => (
            <li class="flex flex-col">
              <h3 class="text-xl font-semibold text-ink-950">
                <a href={`/services/${solution.serviceSlug}`} class="hover:text-teal-800 hover:underline underline-offset-4">
                  {solution.name}
                </a>
              </h3>
              <SolutionFigure id={solution.id} idPrefix="home" alt="details" class="mt-4" />
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}
