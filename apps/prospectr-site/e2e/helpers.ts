import type { APIRequestContext, BrowserContext, Page, Request } from "@playwright/test";

/** Every address the suite submits starts with "e2e-" and ends in example.com. */
export function testEmail(label: string): string {
  return `e2e-${label}-${Date.now().toString(36)}@example.com`;
}

/** Stores a refusal before the first script runs, so the banner stays closed. */
export async function refuseConsent(context: BrowserContext): Promise<void> {
  const value = JSON.stringify({ analytics: false, marketing: false, at: new Date().toISOString(), synced: true });
  await context.addInitScript((v) => {
    if (!localStorage.getItem("prospectr.consent.v1")) localStorage.setItem("prospectr.consent.v1", v);
  }, value);
}

/** Loads a page and waits until Solid has hydrated it, so clicks and keys land on live handlers. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "load" });
  await page.waitForFunction(() => document.documentElement.dataset.hydrated === "true");
}

const cache = new Map<string, Promise<boolean>>();

/** True when a public GET endpoint of the backend answers 200 through the site's proxy. */
export function endpointLive(request: APIRequestContext, name: string): Promise<boolean> {
  let hit = cache.get(name);
  if (!hit) {
    hit = request
      .get(`/api/v1/public/${name}`, { timeout: 15_000 })
      .then((res) => res.status() === 200)
      .catch(() => false);
    cache.set(name, hit);
  }
  return hit;
}

export interface Captured {
  url: string;
  body: Record<string, unknown>;
}

/** Collects the JSON bodies of POSTs to one public endpoint, for example "events" or "consent". */
export function capturePosts(page: Page, endpoint: string): Captured[] {
  const seen: Captured[] = [];
  page.on("request", (req: Request) => {
    if (req.method() !== "POST" || !new URL(req.url()).pathname.endsWith(`/api/v1/public/${endpoint}`)) return;
    let body: Record<string, unknown> = {};
    try {
      body = (req.postDataJSON() as Record<string, unknown>) ?? {};
    } catch {
      // Not JSON (a beacon blob, for instance): keep the empty body.
    }
    // The consent body nests the two switches under "choices"; lift them so a test reads one flat object.
    const choices = body.choices;
    if (choices && typeof choices === "object") body = { ...body, ...(choices as Record<string, unknown>) };
    seen.push({ url: req.url(), body });
  });
  return seen;
}

/** Sideways scroll in CSS pixels. Zero on a page that fits its viewport. */
export function sidewaysScroll(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}
