/**
 * The one door to the backend. Every call goes through the same-origin /api proxy,
 * carries the CSRF header on writes, unwraps the response envelope, and turns a
 * STEP_UP_REQUIRED answer into a confirmation prompt followed by one retry.
 */

export type Meta = {
  request_id: string;
  total?: number;
  page?: number;
  page_size?: number;
  status_counts?: Record<string, number>;
};

export type Envelope<T> = { data: T; meta: Meta };

type Detail = Record<string, unknown>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Detail[];

  constructor(status: number, code: string, message: string, details: Detail[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Field name to message, for forms. */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const d of this.details) {
      if (typeof d.field === "string" && typeof d.message === "string") out[d.field] = d.message;
    }
    return out;
  }
}

type Handlers = {
  /** Ask the person to re-confirm who they are. Resolves true once the session is fresh. */
  stepUp: () => Promise<boolean>;
  /** The session is gone. */
  unauthenticated: () => void;
};

const handlers: Partial<Handlers> = {};

export function setApiHandlers(next: Partial<Handlers>): void {
  Object.assign(handlers, next);
}

function csrfToken(): string {
  const pair = document.cookie.split("; ").find((c) => c.startsWith("prospectr_csrf="));
  return pair ? decodeURIComponent(pair.slice("prospectr_csrf=".length)) : "";
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

async function request<T>(method: Method, path: string, body?: unknown, retried = false): Promise<Envelope<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = csrfToken();

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection and try again.");
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // A proxy error page or an empty body: handled below as a failure without detail.
  }

  if (response.ok && payload && typeof payload === "object" && "data" in payload) {
    return payload as Envelope<T>;
  }

  const raw = (payload as { error?: { code?: string; message?: string; details?: Detail[] } } | null)?.error;
  const error = new ApiError(
    response.status,
    raw?.code ?? (response.status >= 500 ? "SERVER_ERROR" : "UNKNOWN"),
    raw?.message ?? (response.status >= 500 ? "The server hit a problem. Try again shortly." : "Request failed."),
    raw?.details ?? [],
  );

  if (error.code === "STEP_UP_REQUIRED" && !retried && handlers.stepUp) {
    if (await handlers.stepUp()) return request<T>(method, path, body, true);
    throw new ApiError(403, "STEP_UP_CANCELLED", "Nothing was changed: the confirmation was cancelled.");
  }
  if (error.code === "UNAUTHENTICATED") handlers.unauthenticated?.();
  throw error;
}

export function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const api = {
  get: async <T>(path: string): Promise<T> => (await request<T>("GET", path)).data,
  /** For paginated lists, where meta carries total and page. */
  list: <T>(path: string): Promise<Envelope<T[]>> => request<T[]>("GET", path),
  post: async <T>(path: string, body?: unknown): Promise<T> => (await request<T>("POST", path, body ?? {})).data,
  patch: async <T>(path: string, body: unknown): Promise<T> => (await request<T>("PATCH", path, body)).data,
  delete: async <T>(path: string): Promise<T> => (await request<T>("DELETE", path)).data,
};

/** A message fit to show a person, whatever was thrown. */
export function messageOf(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "RATE_LIMITED") {
      const seconds = Number(error.details[0]?.retry_after_seconds);
      if (Number.isFinite(seconds) && seconds > 0) {
        const minutes = Math.ceil(seconds / 60);
        return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
      }
    }
    return error.message;
  }
  if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "AbortError")) {
    return "The passkey prompt was dismissed or timed out. Try again.";
  }
  if (error instanceof Error && error.name === "NotAllowedError") {
    return "The passkey prompt was dismissed or timed out. Try again.";
  }
  if (error instanceof Error && error.name === "InvalidStateError") {
    return "This device already holds a passkey for this account.";
  }
  return "Something went wrong. Try again.";
}
