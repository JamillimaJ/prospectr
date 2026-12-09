import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { capturePosts, open } from "./helpers";

/*
 * Region-aware consent (FR-WEB-015) and what is sent with it (FR-WEB-016).
 *
 * The dev server accepts ?region=eu|us|other to stand in for a geo header. The
 * assertions are on what the browser does and sends; the backend's answer is not
 * needed for any of them.
 */

async function visitorCookie(context: BrowserContext): Promise<string | undefined> {
  return (await context.cookies()).find((c) => c.name === "prospectr_vid")?.value;
}

async function boot(page: Page): Promise<{ privacy: { region: string; policy: string; gpc: boolean } }> {
  return JSON.parse((await page.locator("#prospectr-boot").textContent()) ?? "{}");
}

/** Lets fire-and-forget requests leave the page before the test counts them. */
const settle = (page: Page): Promise<void> => page.waitForTimeout(700);

test.describe("consent regimes", () => {
  test("no region signal falls back to the strictest regime", async ({ page }) => {
    await open(page, "/");
    expect((await boot(page)).privacy.policy).toBe("opt_in");
    await expect(page.locator("#consent-banner")).toHaveAttribute("data-policy", "opt_in");
  });

  test("EU, opt-in: nothing optional before a yes, equal one-click accept and reject", async ({ page, context }) => {
    const events = capturePosts(page, "events");
    const consents = capturePosts(page, "consent");
    await open(page, "/?region=eu");

    const banner = page.locator("#consent-banner");
    await expect(banner).toHaveAttribute("data-policy", "opt_in");
    await expect(banner.getByRole("button", { name: "Accept all" })).toBeVisible();
    await expect(banner.getByRole("button", { name: "Reject all" })).toBeVisible();
    await expect(page.getByTestId("privacy-choices")).toHaveText("Privacy choices");

    await settle(page);
    expect(events, "events sent before any choice").toHaveLength(0);
    expect(consents).toHaveLength(0);
    expect(await visitorCookie(context)).toBeUndefined();
    expect(await page.evaluate(() => localStorage.getItem("prospectr.visitor.v1"))).toBeNull();

    await banner.getByRole("button", { name: "Accept all" }).click();
    await expect(banner).toBeHidden();
    await expect.poll(() => consents.length).toBe(1);
    expect(consents[0]?.body).toMatchObject({ analytics: true, marketing: true, region: "EU", policy: "opt_in", gpc: false });

    await expect.poll(() => events.some((e) => e.body.name === "page_view")).toBe(true);
    const cookie = await visitorCookie(context);
    expect(cookie).toBeTruthy();
    expect(events.find((e) => e.body.name === "page_view")?.body.visitor_id).toBe(cookie);
  });

  test("EU: reject all stores a refusal, sets no cookie and sends no events", async ({ page, context }) => {
    const events = capturePosts(page, "events");
    const consents = capturePosts(page, "consent");
    await open(page, "/pricing?region=eu");
    await page.locator("#consent-banner").getByRole("button", { name: "Reject all" }).click();
    await expect(page.locator("#consent-banner")).toBeHidden();
    await expect.poll(() => consents.length).toBe(1);
    expect(consents[0]?.body).toMatchObject({ analytics: false, marketing: false, region: "EU", policy: "opt_in" });
    await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Free website check" }).click();
    await expect(page).toHaveURL(/\/free-audit/);
    await settle(page);
    expect(events).toHaveLength(0);
    expect(await visitorCookie(context)).toBeUndefined();
  });

  test("US, opt-out: analytics on by default, do-not-sell link turns it off", async ({ page, context }) => {
    const events = capturePosts(page, "events");
    const consents = capturePosts(page, "consent");
    await open(page, "/?region=us");

    const banner = page.locator("#consent-banner");
    await expect(banner).toHaveAttribute("data-policy", "opt_out");
    await expect(banner.getByRole("button", { name: "Turn it off" })).toBeVisible();
    await expect(banner).toContainText("We do not sell personal information");

    await expect.poll(() => events.some((e) => e.body.name === "page_view")).toBe(true);
    expect(await visitorCookie(context)).toBeTruthy();
    await expect.poll(() => consents.length).toBeGreaterThan(0);
    expect(consents[0]?.body).toMatchObject({ analytics: true, marketing: false, region: "US", policy: "opt_out", gpc: false });

    const link = page.getByTestId("privacy-choices");
    await expect(link).toContainText("Do not sell or share my personal information");
    await banner.getByRole("button", { name: "Turn it off" }).click();
    await expect(banner).toBeHidden();
    await expect.poll(() => consents.at(-1)?.body.analytics).toBe(false);
    await expect.poll(() => visitorCookie(context)).toBeUndefined();

    // The footer link reopens the choices at any time.
    await link.click();
    await expect(banner).toBeVisible();
  });

  test("elsewhere, notice: a notice with the same choices, analytics on until turned off", async ({ page, context }) => {
    const events = capturePosts(page, "events");
    const consents = capturePosts(page, "consent");
    await open(page, "/?region=other");
    const banner = page.locator("#consent-banner");
    await expect(banner).toHaveAttribute("data-policy", "notice");
    await expect(page.getByTestId("privacy-choices")).toHaveText("Privacy choices");
    await expect.poll(() => consents.length).toBeGreaterThan(0);
    expect(consents[0]?.body).toMatchObject({ analytics: true, region: "OTHER", policy: "notice" });
    await expect.poll(() => events.some((e) => e.body.name === "page_view")).toBe(true);

    await banner.getByRole("button", { name: "Keep it on" }).click();
    await expect(banner).toBeHidden();
    expect(await visitorCookie(context)).toBeTruthy();
    // Acknowledged: the notice does not come back on the next page.
    await open(page, "/pricing?region=other");
    await settle(page);
    await expect(banner).toBeHidden();
  });

  test("the region override is honoured by the server render, not patched in afterwards", async ({ request }) => {
    for (const [region, policy] of [["eu", "opt_in"], ["us", "opt_out"], ["other", "notice"]] as const) {
      const html = await (await request.get(`/?region=${region}`)).text();
      expect(html).toContain(`"policy":"${policy}"`);
    }
  });
});

test.describe("Global Privacy Control", () => {
  test.use({ extraHTTPHeaders: { "Sec-GPC": "1" } });

  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true, configurable: true }));
  });

  for (const region of ["us", "eu", "other"]) {
    test(`signal switches everything optional off without a banner, region ${region}`, async ({ page, context }) => {
      const events = capturePosts(page, "events");
      const consents = capturePosts(page, "consent");
      await open(page, `/?region=${region}`);
      expect((await boot(page)).privacy.gpc).toBe(true);

      await expect.poll(() => consents.length).toBe(1);
      expect(consents[0]?.body).toMatchObject({ analytics: false, marketing: false, gpc: true });
      await expect(page.locator("#consent-banner")).toBeHidden();
      await settle(page);
      expect(events).toHaveLength(0);
      expect(await visitorCookie(context)).toBeUndefined();
      // No variant is assigned to someone who sent the signal.
      await expect(page.locator("[data-experiment='home-hero']")).toHaveAttribute("data-variant", "control");
    });
  }

  test("switching analytics on needs the explicit override box", async ({ page, context }) => {
    const consents = capturePosts(page, "consent");
    await open(page, "/?region=us");
    await expect.poll(() => consents.length).toBe(1);

    await page.getByTestId("privacy-choices").click();
    const banner = page.locator("#consent-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Global Privacy Control");
    const choose = banner.getByRole("button", { name: "Choose" });
    if (await choose.isVisible()) await choose.click();
    await page.locator("#consent-analytics").check();
    await banner.getByRole("button", { name: "Save choices" }).click();

    // Refused: the override box is required and takes focus.
    await expect(page.locator("#consent-gpc-override-error")).toBeVisible();
    await expect(page.locator("#consent-gpc-override")).toBeFocused();
    expect(consents).toHaveLength(1);
    expect(await visitorCookie(context)).toBeUndefined();

    await page.locator("#consent-gpc-override").check();
    await banner.getByRole("button", { name: "Save choices" }).click();
    await expect(banner).toBeHidden();
    await expect.poll(() => consents.length).toBe(2);
    expect(consents[1]?.body).toMatchObject({ analytics: true, gpc: true });
    expect(await visitorCookie(context)).toBeTruthy();

    // The override survives a reload: the signal does not silently undo an explicit yes.
    await open(page, "/?region=us");
    await page.waitForTimeout(500);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("prospectr.consent.v1") ?? "{}"));
    expect(stored.analytics).toBe(true);
    expect(stored.gpcOverride).toBe(true);
  });
});
