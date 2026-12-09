/*
 * Form tokens (FR-WEB-033). Every form fetches a token when it mounts and sends it
 * as `form_token`. A token is accepted from `min_seconds` after issue until
 * `expires_in` seconds after issue, and can be reused inside that window.
 *
 * The helper hides the timing: `get()` resolves once the token is old enough, and
 * fetches a new one when the current token has run out. `submitWithFormToken` adds
 * the one automatic retry the server's BOT_SUSPECTED answer calls for.
 */

import { onMount } from "solid-js";
import { ApiError, publicApi } from "./api";

interface Held {
  token: string;
  /** Epoch ms from which the server accepts it. */
  readyAt: number;
  /** Epoch ms after which it is refused. */
  expiresAt: number;
}

/** Margin for clock and network skew on both edges of the validity window. */
const SKEW_MS = 400;

export interface FormTokenSource {
  /** A token the server will accept now. Waits out the minimum age if it has to. */
  get: () => Promise<string>;
  /** Discard the current token and return a fresh, accepted one. */
  renew: () => Promise<string>;
}

export const BOT_SUSPECTED_MESSAGE =
  "We could not confirm that a person sent this. Nothing was lost: please press the button again in a few seconds.";

export function createFormToken(): FormTokenSource {
  let held: Held | null = null;
  let pending: Promise<Held> | null = null;

  function fetchNew(): Promise<Held> {
    pending ??= publicApi
      .formToken()
      .then((t) => {
        const now = Date.now();
        held = { token: t.token, readyAt: now + t.min_seconds * 1000 + SKEW_MS, expiresAt: now + t.expires_in * 1000 - SKEW_MS * 5 };
        return held;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  async function usable(fresh: boolean): Promise<string> {
    let current = !fresh && held && Date.now() < held.expiresAt ? held : await fetchNew();
    const wait = current.readyAt - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    // A very long minimum age could outlast the token; one more round covers it.
    if (Date.now() >= current.expiresAt) current = await fetchNew();
    return current.token;
  }

  // Client only: onMount never runs during server rendering.
  onMount(() => {
    void fetchNew().catch(() => undefined);
  });

  return { get: () => usable(false), renew: () => usable(true) };
}

/**
 * Run `send` with a valid token. If the server suspects a bot, fetch a fresh token
 * and try exactly once more; a second refusal reaches the caller with a friendly message.
 */
export async function submitWithFormToken<T>(source: FormTokenSource, send: (token: string) => Promise<T>, onRetry?: () => void): Promise<T> {
  try {
    return await send(await source.get());
  } catch (err) {
    if (!(err instanceof ApiError) || !err.isBotSuspected) throw err;
    onRetry?.();
    try {
      return await send(await source.renew());
    } catch (again) {
      if (again instanceof ApiError && again.isBotSuspected) {
        throw new ApiError(again.status, again.code, BOT_SUSPECTED_MESSAGE);
      }
      throw again;
    }
  }
}
