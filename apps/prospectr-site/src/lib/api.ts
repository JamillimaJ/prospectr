/*
 * Thin client for the public endpoints in docs/API.md.
 * All calls are same-origin (/api/v1/...) and go through the dev or Nitro proxy.
 */

import type { Category, Severity } from "~/content/audit";

const BASE = "/api/v1";

interface ErrorDetail {
  field?: string;
  message?: string;
  retry_after_seconds?: number;
}

/** A failed call, normalised so screens can branch on status and show field errors. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Messages keyed by field name, from `error.details[].field`. */
  readonly fieldErrors: Record<string, string>;
  /** Seconds to wait before retrying, on a 429. */
  readonly retryAfterSeconds: number | null;

  constructor(status: number, code: string, message: string, details: ErrorDetail[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = {};
    let retry: number | null = null;
    for (const d of details) {
      if (d.field && d.message && !(d.field in this.fieldErrors)) this.fieldErrors[d.field] = d.message;
      if (typeof d.retry_after_seconds === "number") retry = d.retry_after_seconds;
    }
    this.retryAfterSeconds = retry;
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
  get isRateLimited(): boolean {
    return this.status === 429;
  }
  /** The form token was missing, too young, expired or otherwise looked automated. */
  get isBotSuspected(): boolean {
    return this.code === "BOT_SUSPECTED";
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: ErrorDetail[] };
}

/** Turn a failed response (status plus whatever body it carried) into an ApiError. */
function toApiError(status: number, payload: unknown, retryAfterHeader: string | null): ApiError {
  const err = (payload as ErrorEnvelope | null)?.error;
  const details = Array.isArray(err?.details) ? [...err.details] : [];
  const headerRetry = Number(retryAfterHeader);
  if (status === 429 && !details.some((d) => typeof d.retry_after_seconds === "number") && headerRetry > 0) {
    details.push({ retry_after_seconds: headerRetry });
  }
  return new ApiError(
    status,
    err?.code ?? (status >= 500 ? "SERVER_ERROR" : "REQUEST_FAILED"),
    err?.message ?? (status >= 500 ? "The server had a problem. Please try again shortly." : "The request could not be completed."),
    details,
  );
}

const NETWORK_MESSAGE = "We could not reach the server. Check your connection and try again.";

async function request<T>(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method: init?.method ?? "GET",
      headers: init?.body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init?.signal,
      credentials: "omit",
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError(0, "NETWORK", NETWORK_MESSAGE);
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    // A proxy or gateway error page, not our JSON envelope.
  }

  if (!res.ok) throw toApiError(res.status, payload, res.headers.get("retry-after"));
  return (payload as { data: T }).data;
}

/* ---- Types ---- */

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  referrer?: string;
  landing_page?: string;
}

export type InquirySource = "contact_form" | "roi_calculator" | "service_page" | "industry_page" | "page";

export interface InquiryInput {
  name: string;
  email: string;
  phone?: string;
  niche?: string;
  url?: string;
  notes?: string;
  consent: true;
  utm?: Attribution;
  source: InquirySource;
  /** With source "page": the path of the page the form sits on. At most 300 characters. */
  page_path?: string;
  /** Honeypot. Always sent, always empty for a real visitor. */
  company_website: string;
  form_token: string;
  /** Ids returned by the upload endpoint. At most three. */
  attachment_ids?: string[];
}

export interface FormToken {
  token: string;
  /** Seconds after issue before the token is accepted. */
  min_seconds: number;
  /** Seconds after issue at which the token stops being accepted. */
  expires_in: number;
}

export interface UploadedFile {
  id: string;
  name: string;
  size: number;
  content_type: string;
}

/** The audit niches the free check can apply an extra rule pack for. */
export type TeaserNiche = "dental" | "home_services" | "gym" | "retail" | "other";

export type TeaserStatus = "queued" | "running" | "completed" | "failed";

export interface TeaserFlaw {
  rule_id: string;
  severity: Severity;
  category: Category;
  title: string;
  detail: string;
  /** What to do about it. Absent on results produced before the field existed. */
  recommendation?: string;
}

export interface RevenueLeak {
  currency: string;
  monthly_low: number;
  monthly_high: number;
  assumptions: string[];
  basis: string;
}

export interface TeaserView {
  status: TeaserStatus;
  url: string;
  final_url: string | null;
  progress: { step: string; status: "pending" | "running" | "done" }[];
  score: number | null;
  total_flaws: number;
  flaws: TeaserFlaw[];
  unlocked: boolean;
  stack: { name: string; category?: string; version?: string | null }[];
  /** Measured in a throttled mobile profile. Any reading may be missing. */
  vitals: { lcp_ms: number | null; cls: number | null; inp_ms?: number | null } | null;
  /** Null when no estimate applies; `{ locked: true }` until the report is unlocked. */
  revenue_leak?: RevenueLeak | { locked: true } | null;
  niche?: string | null;
  rule_packs?: string[];
  screenshots: string[];
  rule_version: string | null;
  error: unknown;
}

export type EventName =
  | "page_view"
  | "teaser_started"
  | "teaser_completed"
  | "teaser_unlocked"
  | "calculator_used"
  | "inquiry_submitted"
  | "cta_clicked"
  | "experiment_exposure"
  | "experiment_conversion"
  | "search_used"
  | "pdf_downloaded";

/** Extra detail on an event. Each value is at most 80 characters. */
export interface EventProps {
  experiment?: string;
  variant?: string;
  query?: string;
  value?: string;
}

export interface ConsentMeta {
  region: string;
  policy: "opt_in" | "opt_out" | "notice";
  gpc: boolean;
}

/* ---- Endpoints ---- */

export const publicApi = {
  formToken: () => request<FormToken>("/public/form-token"),

  submitInquiry: (input: InquiryInput) =>
    request<{ received: boolean }>("/public/inquiries", { method: "POST", body: input }),

  startTeaser: (input: { url: string; company_website: string; form_token: string; niche?: TeaserNiche }) =>
    request<{ token: string; status: TeaserStatus }>("/public/teaser", { method: "POST", body: input }),

  getTeaser: (token: string, signal?: AbortSignal) =>
    request<TeaserView>(`/public/teaser/${encodeURIComponent(token)}`, { signal }),

  /** Address of the server-sent progress stream for one check. */
  teaserStreamUrl: (token: string) => `${BASE}/public/teaser/${encodeURIComponent(token)}/stream`,

  unlockTeaser: (token: string, input: { email: string; name?: string; consent: true; utm?: Attribution; form_token: string }) =>
    request<TeaserView>(`/public/teaser/${encodeURIComponent(token)}/unlock`, { method: "POST", body: input }),

  unsubscribe: (email: string) =>
    request<{ unsubscribed: boolean }>("/public/unsubscribe", { method: "POST", body: { email } }),

  recordConsent: (visitorId: string, choices: { analytics: boolean; marketing: boolean }, meta: ConsentMeta) =>
    request<{ recorded: boolean }>("/public/consent", { method: "POST", body: { visitor_id: visitorId, choices, ...meta } }),

  sendEvent: (input: { name: EventName; path?: string; utm?: Attribution; visitor_id?: string; props?: EventProps }) =>
    request<{ recorded: boolean }>("/public/events", { method: "POST", body: input }),

  reportNotFound: (path: string, referrer?: string) =>
    request<{ recorded: boolean }>("/public/not-found", { method: "POST", body: { path, referrer } }),

  /**
   * Upload one attachment. XMLHttpRequest rather than fetch, because it is still the
   * only way to report upload progress in every browser. `onProgress` gets 0 to 1.
   */
  uploadFile: (file: File, formToken: string, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<UploadedFile> =>
    new Promise<UploadedFile>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const body = new FormData();
      body.append("file", file, file.name);
      body.append("form_token", formToken);
      xhr.open("POST", `${BASE}/public/uploads`);
      xhr.setRequestHeader("accept", "application/json");
      xhr.responseType = "text";
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
      };
      xhr.onerror = () => reject(new ApiError(0, "NETWORK", NETWORK_MESSAGE));
      xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
      xhr.onload = () => {
        let payload: unknown = null;
        try {
          payload = JSON.parse(xhr.responseText);
        } catch {
          // Not our JSON envelope.
        }
        if (xhr.status >= 200 && xhr.status < 300 && payload) resolve((payload as { data: UploadedFile }).data);
        else reject(toApiError(xhr.status, payload, xhr.getResponseHeader("retry-after")));
      };
      signal?.addEventListener("abort", () => xhr.abort(), { once: true });
      xhr.send(body);
    }),

  /** The ROI report as a PDF, for the same query string the shareable link carries. */
  roiPdf: async (query: string): Promise<Blob> => {
    let res: Response;
    try {
      res = await fetch(`${BASE}/public/roi.pdf?${query}`, { headers: { accept: "application/pdf" }, credentials: "omit" });
    } catch {
      throw new ApiError(0, "NETWORK", NETWORK_MESSAGE);
    }
    if (!res.ok) {
      let payload: unknown = null;
      try {
        payload = await res.json();
      } catch {
        // Not our JSON envelope.
      }
      throw toApiError(res.status, payload, res.headers.get("retry-after"));
    }
    const blob = await res.blob();
    if (blob.size === 0) throw new ApiError(502, "PDF_UNAVAILABLE", "The PDF came back empty. Please try again.");
    return blob;
  },
};

/** A sentence for a 429, using the server's wait time when it gave one. */
export function rateLimitMessage(seconds: number | null): string {
  if (!seconds || seconds <= 0) return "Too many requests from this connection. Please wait a little and try again.";
  if (seconds < 90) return `Too many requests from this connection. Try again in ${Math.ceil(seconds)} seconds.`;
  const minutes = Math.ceil(seconds / 60);
  return `Too many requests from this connection. Try again in about ${minutes} minutes.`;
}

