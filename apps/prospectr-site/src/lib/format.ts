import { currency, locale } from "~/content/pricing";

const money = new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

export function formatMoney(value: number): string {
  return money.format(Math.round(value));
}

export function formatNumber(value: number): string {
  return decimal.format(value);
}

/** Milliseconds as a short human reading: "924 ms" or "2.4 s". */
export function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** A web address without its scheme or trailing slash, for display. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

/** Loose email shape check for instant feedback. The server is the real validator. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}
