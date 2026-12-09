/*
 * Consent state (FR-WEB-015).
 *
 * The server decides which regime applies (lib/region.ts) and hands it over in the
 * boot data. This module obeys it:
 *
 * - opt_in: nothing optional runs until the visitor chooses. The default is "no".
 * - opt_out and notice: analytics starts on, the banner says so, and one click turns it off.
 * - A Global Privacy Control signal is an opt-out in every regime. It is applied without
 *   showing the banner, and it can only be overridden by an explicit, separately ticked choice.
 * - The choice is kept in localStorage and recorded server-side via /public/consent with the
 *   region, the regime and the GPC flag, against a random visitor id created at that moment.
 * - While analytics is allowed, and only then, the same id is kept in a first-party cookie
 *   so the server can assign experiment variants before it renders. Refusing removes the cookie.
 * - "Privacy choices" in the footer reopens the banner so a choice can be changed.
 */

import { createSignal } from "solid-js";
import { publicApi } from "./api";
import { getBoot } from "./boot";
import { regimes, type ConsentPolicy } from "./region";

export interface ConsentChoices {
  analytics: boolean;
  marketing: boolean;
}

interface StoredConsent extends ConsentChoices {
  /** ISO time of the choice. */
  at: string;
  /** Whether the server has acknowledged this choice. */
  synced: boolean;
  /** True when the choice was set from a Global Privacy Control signal. */
  gpc?: boolean;
  /** True while the state is the regime's default and the visitor has not answered the notice yet. */
  implied?: boolean;
  /** True when the visitor deliberately switched something on despite their GPC signal. */
  gpcOverride?: boolean;
}

const CONSENT_KEY = "prospectr.consent.v1";
/** Put on <html> before the first paint when this browser has already answered, or sends GPC. */
export const CONSENT_ANSWERED_CLASS = "consent-answered";
/**
 * Runs in the document head, before anything is painted. It must agree with initConsent()
 * about who gets no banner: an answered choice that is not a pending regime default, or GPC.
 */
export const CONSENT_PREPAINT_SCRIPT = `try{var c=JSON.parse(localStorage.getItem("${CONSENT_KEY}")||"null");if(navigator.globalPrivacyControl===true||(c&&typeof c.analytics==="boolean"&&typeof c.marketing==="boolean"&&!c.implied))document.documentElement.classList.add("${CONSENT_ANSWERED_CLASS}")}catch(e){}`;
const VISITOR_KEY = "prospectr.visitor.v1";
export const VISITOR_COOKIE = "prospectr_vid";
const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

const [stored, setStored] = createSignal<StoredConsent | null>(null);
const [ready, setReady] = createSignal(false);
const [bannerOpen, setBannerOpen] = createSignal(false);
const [gpc, setGpc] = createSignal(false);

/** The visitor's current choices, or null before any choice exists. */
export const consent = (): ConsentChoices | null => stored();
/** True once the browser's stored state has been read. False during SSR. */
export const consentReady = ready;
export const consentFromGpc = (): boolean => stored()?.gpc === true;
/** The current state is the regime default, not yet acknowledged by the visitor. */
export const consentImplied = (): boolean => (ready() ? stored()?.implied === true : regimes[getBoot().privacy.policy].analyticsByDefault);
/** The browser is sending a Global Privacy Control signal right now. */
export const gpcActive = gpc;
/**
 * Until the stored state has been read, which covers the server render and the first render
 * in the browser, the banner is drawn as a first visit would see it. Painting it with the page
 * keeps it from popping in after the scripts load. A returning visitor never sees that copy:
 * a small script in the document head hides it before the first paint (see entry-server.tsx).
 */
export const isBannerOpen = (): boolean => (ready() ? bannerOpen() : !getBoot().privacy.gpc);
export const openConsentBanner = (): void => void setBannerOpen(true);
export const closeConsentBanner = (): void => void setBannerOpen(false);

export const consentPolicy = (): ConsentPolicy => getBoot().privacy.policy;

export function analyticsAllowed(): boolean {
  return stored()?.analytics === true;
}

function readVisitorId(): string | null {
  try {
    return localStorage.getItem(VISITOR_KEY);
  } catch {
    return null;
  }
}

let memoryVisitorId: string | null = null;

function visitorId(): string {
  let id = readVisitorId() ?? memoryVisitorId;
  if (!id) {
    id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    memoryVisitorId = id;
    try {
      localStorage.setItem(VISITOR_KEY, id);
    } catch {
      // Storage blocked: the id lasts for this page only.
    }
  }
  return id;
}

/** The visitor id for analytics and experiments, or null unless analytics is allowed. Never creates one. */
export function currentVisitorId(): string | null {
  if (typeof window === "undefined" || !analyticsAllowed()) return null;
  return readVisitorId() ?? memoryVisitorId;
}

/** Keep the cookie in step with the analytics choice: present while allowed, gone otherwise. */
function syncVisitorCookie(allowed: boolean): void {
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = allowed
      ? `${VISITOR_COOKIE}=${encodeURIComponent(visitorId())}; Path=/; Max-Age=${VISITOR_COOKIE_MAX_AGE}; SameSite=Lax${secure}`
      : `${VISITOR_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  } catch {
    // Cookies blocked: experiments simply show their control variant.
  }
}

function persist(value: StoredConsent): void {
  // Cookie first: it creates the visitor id, which the page_view fired by the line after it must carry.
  syncVisitorCookie(value.analytics);
  setStored(value);
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
  } catch {
    // Storage blocked: the choice holds for this page view and the banner returns next time.
  }
}

async function sync(value: StoredConsent): Promise<void> {
  const { region, policy } = getBoot().privacy;
  try {
    await publicApi.recordConsent(visitorId(), { analytics: value.analytics, marketing: value.marketing }, { region, policy, gpc: gpc() });
    // Only mark as synced if the visitor has not changed their mind in the meantime.
    if (stored()?.at === value.at) persist({ ...value, synced: true });
  } catch {
    // Left unsynced; initConsent retries on the next page load.
  }
}

interface SaveOptions {
  gpc?: boolean;
  implied?: boolean;
  /** Keep the banner as it is (used for the regime default, which opens it as a notice). */
  keepBanner?: boolean;
}

/** Save a choice, close the banner and record it on the server. */
export function saveConsent(choices: ConsentChoices, opts: SaveOptions = {}): void {
  const value: StoredConsent = {
    ...choices,
    at: new Date().toISOString(),
    synced: false,
    gpc: opts.gpc,
    implied: opts.implied,
    // Switching anything on while the browser says "do not" is an override, and is remembered as one.
    gpcOverride: gpc() && !opts.gpc && (choices.analytics || choices.marketing) ? true : undefined,
  };
  persist(value);
  if (!opts.keepBanner) setBannerOpen(false);
  void sync(value);
}

/** Read stored state once, in the browser. Decides whether the banner shows. */
export function initConsent(): void {
  if (typeof window === "undefined" || ready()) return;

  const privacy = getBoot().privacy;
  const signal = privacy.gpc || navigator.globalPrivacyControl === true;
  setGpc(signal);

  let existing: StoredConsent | null = null;
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredConsent>;
      if (typeof parsed.analytics === "boolean" && typeof parsed.marketing === "boolean") {
        existing = {
          analytics: parsed.analytics,
          marketing: parsed.marketing,
          at: parsed.at ?? new Date().toISOString(),
          synced: parsed.synced === true,
          gpc: parsed.gpc,
          implied: parsed.implied,
          gpcOverride: parsed.gpcOverride,
        };
      }
    }
  } catch {
    existing = null;
  }

  const optionalOn = existing !== null && (existing.analytics || existing.marketing);
  if (signal && (existing === null || (optionalOn && !existing.gpcOverride))) {
    // No answer yet, or an answer that predates the signal: the signal wins.
    saveConsent({ analytics: false, marketing: false }, { gpc: true });
  } else if (existing) {
    setStored(existing);
    syncVisitorCookie(existing.analytics);
    if (!existing.synced) void sync(existing);
    // A default nobody has acknowledged yet keeps its notice on screen.
    if (existing.implied) setBannerOpen(true);
  } else if (regimes[privacy.policy].analyticsByDefault) {
    saveConsent({ analytics: true, marketing: false }, { implied: true, keepBanner: true });
    setBannerOpen(true);
  } else {
    setBannerOpen(true);
  }
  setReady(true);
  // From here the signals decide whether the banner shows, so the pre-paint hiding class can go.
  document.documentElement.classList.remove(CONSENT_ANSWERED_CLASS);
}
