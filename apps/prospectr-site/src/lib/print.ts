/*
 * The ROI calculator doubles as its own PDF template. The API renders the PDF by
 * opening /tools/roi-calculator?<inputs>&print=1 in a headless browser with print
 * media, so with `print=1` that page shows a one-page report and nothing else.
 */

export const PRINT_PARAM = "print";
const PRINTABLE_PATHS = new Set(["/tools/roi-calculator"]);

export function isPrintView(pathname: string, search: string): boolean {
  if (!PRINTABLE_PATHS.has(pathname.replace(/\/+$/, ""))) return false;
  return new URLSearchParams(search).get(PRINT_PARAM) === "1";
}
