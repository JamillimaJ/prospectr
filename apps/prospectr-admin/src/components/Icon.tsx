import { For } from "solid-js";

/** Stroke icons on a 24 grid. Decorative by default: pair each with visible or sr-only text. */
const PATHS = {
  dashboard: ["M4 4h7v9H4z", "M13 4h7v5h-7z", "M13 11h7v9h-7z", "M4 15h7v5H4z"],
  inbox: ["M3 13l3-8h12l3 8v6H3z", "M3 13h5l1.5 3h5L16 13h5"],
  scan: ["M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z", "M15.5 15.5L20 20"],
  server: ["M4 5h16v6H4z", "M4 13h16v6H4z", "M8 8h.01", "M8 16h.01"],
  users: ["M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M2.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6", "M16 4.3a3.5 3.5 0 0 1 0 6.4", "M18 14.4c2 .8 3.5 2.9 3.5 5.6"],
  log: ["M6 3h9l4 4v14H6z", "M14 3v5h5", "M9 12h7", "M9 16h7"],
  shield: ["M12 3l8 3v6c0 4.5-3.2 7.9-8 9-4.800-1.100-8-4.500-8-9V6z", "M9 12l2.200 2.200L15.500 10"],
  user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4.500 20.500c0-3.600 3.400-6.500 7.500-6.500s7.500 2.900 7.500 6.500"],
  logout: ["M10 4H5v16h5", "M15 8l4 4-4 4", "M19 12H9"],
  plus: ["M12 5v14", "M5 12h14"],
  check: ["M5 12.500l4.500 4.500L19 7.500"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  copy: ["M9 9h11v11H9z", "M5 15H4V4h11v1"],
  refresh: ["M20 11a8 8 0 0 0-14.500-4.500L4 8", "M4 4v4h4", "M4 13a8 8 0 0 0 14.500 4.500L20 16", "M20 20v-4h-4"],
  key: ["M8 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10z", "M11.500 11.500L20 3", "M16 7l3 3"],
  external: ["M14 4h6v6", "M20 4l-9 9", "M18 14v6H4V6h6"],
  alert: ["M12 3l10 18H2z", "M12 10v5", "M12 18h.01"],
  download: ["M12 4v11", "M7.500 11l4.500 4.500 4.500-4.500", "M4 20h16"],
  menu: ["M4 7h16", "M4 12h16", "M4 17h16"],
  chevron: ["M9 6l6 6-6 6"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 7v5l3 2"],
  phone: ["M8 3h8v18H8z", "M11 18h2"],
  monitor: ["M3 5h18v11H3z", "M9 20h6", "M12 16v4"],
} as const;

export type IconName = keyof typeof PATHS;

export function Icon(props: { name: IconName; size?: number; class?: string }) {
  return (
    <svg
      width={props.size ?? 18}
      height={props.size ?? 18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class={`shrink-0 ${props.class ?? ""}`}
    >
      <For each={PATHS[props.name]}>{(d) => <path d={d} />}</For>
    </svg>
  );
}
