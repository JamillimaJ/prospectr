const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dayShort = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });

export function fmtDateTime(value?: string | null): string {
  return value ? dateTime.format(new Date(value)) : "-";
}

export function fmtDate(value?: string | null): string {
  return value ? dateOnly.format(new Date(value)) : "-";
}

/** A calendar day sent as YYYY-MM-DD, shown without shifting across time zones. */
export function fmtDay(day: string): string {
  return dayShort.format(new Date(`${day}T00:00:00Z`));
}

export function ago(value?: string | null): string {
  if (!value) return "-";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 0) return "just now";
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  if (seconds < 86_400 * 14) return `${Math.round(seconds / 86_400)} d ago`;
  return fmtDate(value);
}

export function fmtMs(value?: number | null): string {
  if (value === null || value === undefined) return "-";
  return value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${Math.round(value)} ms`;
}

export function fmtDuration(seconds?: number | null): string {
  if (seconds === null || seconds === undefined) return "-";
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

export function humanize(value: string): string {
  const text = value.replace(/[_.]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Strip the scheme and a trailing slash so a URL reads cleanly in a table. */
export function shortUrl(value: string): string {
  return value.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function scoreTone(score: number | null): "success" | "medium" | "critical" | "neutral" {
  if (score === null) return "neutral";
  if (score >= 80) return "success";
  if (score >= 50) return "medium";
  return "critical";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
