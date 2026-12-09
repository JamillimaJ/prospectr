import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { capturePosts, endpointLive, open, refuseConsent, testEmail } from "./helpers";

/*
 * The lead funnel against the real backend: home CTA, free check to result to unlock,
 * ROI share link and PDF, contact form with an attachment, unsubscribe, 404 reporting,
 * redirects, search, the experiment and the live trust figures.
 *
 * Rules the suite keeps: every address is e2e-...@example.com, and the free check
 * audits https://example.com only, once per run (it is limited to 5 an hour per IP),
 * which is why that test runs in the desktop project alone.
 */

test.describe("lead funnel", () => {
  test("home: trust figures above the fold come from the API", async ({ page, context, request }) => {
    test.skip(!(await endpointLive(request, "stats")), "GET /api/v1/public/stats is not deployed");
    await refuseConsent(context);
    const stats = (await (await request.get("/api/v1/public/stats")).json()).data as { checks_in_rule_pack: number; audits_completed: number };
    await open(page, "/");
    const proof = page.getByTestId("trust-proof");
    await expect(proof).toBeInViewport();
    await expect(proof.getByTestId("live-stat").first()).toHaveText(new Intl.NumberFormat("en-US").format(stats.checks_in_rule_pack));
    // The server render already carries the figure: it is not filled in after load.
    const html = await (await request.get("/")).text();
    expect(html).toContain(`"checks_in_rule_pack":${stats.checks_in_rule_pack}`);
  });

  test("home CTA leads to the free check", async ({ page, context }, testInfo) => {
    await refuseConsent(context);
    await open(page, "/");
    await expect(page.locator("[data-experiment='home-hero'] h1")).toBeVisible();
    if (testInfo.project.name === "phone") {
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.locator("#mobile-menu").getByRole("link", { name: "Check my website" }).click();
    } else {
      await page.getByRole("banner").getByRole("link", { name: "Check my website" }).click();
    }
    await expect(page).toHaveURL(/\/free-audit$/);
    await expect(page.locator("#teaser-url")).toBeVisible();
    await expect(page.locator("#teaser-niche")).toBeVisible();
  });

  test("home hero experiment: one stable variant, exposure counted once", async ({ page, request }) => {
    test.skip(!(await endpointLive(request, "experiments")), "GET /api/v1/public/experiments is not deployed");
    const defs = (await (await request.get("/api/v1/public/experiments")).json()).data as { key: string; variants: { key: string }[] }[];
    const def = defs.find((d) => d.key === "home-hero");
    test.skip(!def, "the backend has no running experiment with key home-hero");

    const events = capturePosts(page, "events");
    await open(page, "/?region=us");
    const hero = page.locator("[data-experiment='home-hero']");
    const variant = (await hero.getAttribute("data-variant")) ?? "";
    expect(def!.variants.map((v) => v.key)).toContain(variant);
    await expect.poll(() => events.filter((e) => e.body.name === "experiment_exposure").length).toBe(1);
    expect(events.find((e) => e.body.name === "experiment_exposure")?.body.props).toMatchObject({ experiment: "home-hero", variant });

    // Same visitor, next load: the server already renders that variant, and the exposure is not counted twice.
    const html = await (await page.request.get("/?region=us")).text();
    expect(html).toContain(`data-variant="${variant}"`);
    await open(page, "/?region=us");
    await expect(hero).toHaveAttribute("data-variant", variant);
    await page.waitForTimeout(700);
    expect(events.filter((e) => e.body.name === "experiment_exposure")).toHaveLength(1);
  });

  test("free check: start, live result, unlock", async ({ page, request }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one audit per run: the check is limited to 5 an hour per IP");
    test.skip(!(await endpointLive(request, "form-token")), "GET /api/v1/public/form-token is not deployed");
    test.setTimeout(240_000);

    const events = capturePosts(page, "events");
    let streamed = false;
    page.on("request", (r) => {
      if (/\/public\/teaser\/[^/]+\/stream$/.test(new URL(r.url()).pathname)) streamed = true;
    });

    await open(page, "/free-audit?region=us");
    await page.locator("#consent-banner").getByRole("button", { name: "Keep it on" }).click();
    await page.locator("#teaser-url").fill("https://example.com");
    await page.locator("#teaser-niche").selectOption({ index: 1 });
    await page.locator("form:has(#teaser-url) button[type='submit']").click();

    const result = page.locator("#teaser-result-title");
    await expect(result).toBeVisible({ timeout: 180_000 });
    expect(streamed, "the result page opened the event stream").toBe(true);
    await expect(page.getByRole("img", { name: /Score \d+ out of 100/ })).toBeVisible();
    await expect(page.locator("#teaser-findings-title")).toBeVisible();
    await expect(page.getByText("INP", { exact: false }).first()).toBeVisible();
    expect(events.some((e) => e.body.name === "teaser_started")).toBe(true);
    const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
    const onResult = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect(onResult.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), "axe on the result").toEqual([]);
    // Kept under var/e2e-shots so a person can look at the result after the run.
    await page.screenshot({ path: "var/e2e-shots/teaser-result.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "var/e2e-shots/teaser-result-390.png", fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways scroll at 390 px").toBe(0);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.locator("#unlock-email").fill(testEmail("unlock"));
    await page.locator("#unlock-consent").check();
    await page.getByRole("button", { name: "Unlock the full report" }).click();
    await expect(page.locator("#teaser-next-title")).toContainText("Full report unlocked", { timeout: 30_000 });
    const onUnlocked = await new AxeBuilder({ page }).withTags(axeTags).analyze();
    expect(onUnlocked.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), "axe on the unlocked report").toEqual([]);
    await page.screenshot({ path: "var/e2e-shots/teaser-unlocked.png", fullPage: true });
  });

  test("ROI calculator: share link restores the inputs", async ({ page, context }) => {
    await refuseConsent(context);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page, "/tools/roi-calculator");
    await page.locator("#roi-customerValue").fill("1200");
    await page.locator("#roi-missedPerMonth").fill("18");
    await page.locator("#roi-missedPerMonth").blur();
    await page.getByRole("button", { name: "Copy link" }).click();
    await expect(page.getByText("Link to this estimate copied.")).toBeVisible();
    const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(link.pathname).toBe("/tools/roi-calculator");
    expect([...link.searchParams.keys()].sort()).toEqual(["c", "hi", "lo", "m", "v"]);
    expect(link.searchParams.get("v")).toBe("1200");
    expect(link.searchParams.get("m")).toBe("18");

    await open(page, link.pathname + link.search);
    await expect(page.locator("#roi-customerValue")).toHaveValue("1200");
    await expect(page.locator("#roi-missedPerMonth")).toHaveValue("18");
  });

  test("ROI calculator: print view is the bare one-page report", async ({ page }) => {
    await page.goto("/tools/roi-calculator?v=1200&m=18&c=25&lo=10&hi=30&print=1");
    await expect(page.getByTestId("roi-report")).toBeVisible();
    await expect(page.locator("header.sticky, #consent-banner, form, button")).toHaveCount(0);
    await expect(page.getByTestId("roi-report")).toContainText("$1,200");
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({ format: "A4", printBackground: true });
    expect((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length, "pages in the printed report").toBe(1);
  });

  test("ROI calculator: Download PDF saves a real PDF", async ({ page, context, request }) => {
    test.skip(!(await endpointLive(request, "stats")), "the backend contract with /roi.pdf is not deployed");
    test.setTimeout(120_000);
    await refuseConsent(context);
    await open(page, "/tools/roi-calculator?v=1200&m=18&c=25&lo=10&hi=30");
    const pdfRequest = page.waitForRequest((r) => new URL(r.url()).pathname.endsWith("/api/v1/public/roi.pdf"));
    const download = page.waitForEvent("download", { timeout: 90_000 });
    await page.getByRole("button", { name: "Download PDF" }).click();
    const sent = new URL((await pdfRequest).url());
    expect(Object.fromEntries(sent.searchParams)).toEqual({ v: "1200", m: "18", c: "25", lo: "10", hi: "30" });
    const file = await download;
    expect(file.suggestedFilename()).toBe("prospectr-missed-revenue-estimate.pdf");
    const path = await file.path();
    const head = (await import("node:fs")).readFileSync(path).subarray(0, 5).toString("latin1");
    expect(head).toBe("%PDF-");
    await expect(page.getByText("PDF saved to your downloads.")).toBeVisible();
  });

  test("contact form: attachment uploads, bad type is refused, enquiry is accepted", async ({ page, context, request }) => {
    test.skip(!(await endpointLive(request, "form-token")), "GET /api/v1/public/form-token is not deployed");
    await refuseConsent(context);
    const inquiries = capturePosts(page, "inquiries");
    await open(page, "/contact");

    const picker = page.locator("main input[type='file']");
    await picker.setInputFiles({ name: "e2e-run.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
    const refused = page.locator("li[data-status='error']");
    await expect(refused).toContainText("This type of file is not accepted");
    await page.getByRole("button", { name: "Remove e2e-run.exe" }).click();
    await expect(refused).toHaveCount(0);

    await picker.setInputFiles({ name: "e2e-brief.txt", mimeType: "text/plain", buffer: Buffer.from("A short brief written by the end-to-end suite.\n") });
    await expect(page.locator("li[data-status='done']")).toContainText("e2e-brief.txt", { timeout: 30_000 });

    await page.getByLabel("Your name").fill("E2E Test");
    await page.getByLabel("Email", { exact: true }).fill(testEmail("contact"));
    await page.getByLabel("What would you like help with?").fill("Written by the automated end-to-end suite. Please ignore.");
    await page.getByLabel(/I agree that you may use these details/).check();
    await page.getByRole("button", { name: "Send enquiry" }).click();

    await expect(page).toHaveURL(/\/thank-you\/contact$/, { timeout: 30_000 });
    await expect(page.locator("h1")).toBeVisible();
    const body = inquiries.at(-1)?.body ?? {};
    expect(typeof body.form_token).toBe("string");
    expect(body.attachment_ids).toHaveLength(1);
    expect(body.source).toBe("contact_form");
  });

  test("unsubscribe: an address is opted out for good", async ({ page, context }) => {
    await refuseConsent(context);
    const email = testEmail("unsub");
    await open(page, "/unsubscribe");
    await page.locator("#unsub-email").fill(email);
    await page.getByRole("button", { name: "Unsubscribe" }).click();
    await expect(page.getByRole("heading", { name: "You are unsubscribed." })).toBeFocused();
    await expect(page.locator("main .card[role='status']")).toContainText(email);
  });

  test("unknown address: real 404 status, and a client-side miss is reported without its query", async ({ page, context, request }) => {
    await refuseConsent(context);
    const miss = `/e2e-missing-${Date.now().toString(36)}`;
    const response = await request.get(`${miss}?email=e2e-secret@example.com`);
    expect(response.status()).toBe(404);
    const html = await response.text();
    expect(html).toContain('name="robots" content="noindex');

    // Arriving by a link inside the site, the browser is the one that knows about the miss.
    const reports = capturePosts(page, "not-found");
    await open(page, "/");
    await page.evaluate((href) => {
      const a = document.createElement("a");
      a.href = href;
      a.textContent = "e2e broken link";
      document.querySelector("main")?.prepend(a);
    }, `${miss}?email=e2e-secret@example.com`);
    await page.getByRole("link", { name: "e2e broken link" }).click();
    await expect(page.locator("h1")).toBeVisible();
    await expect.poll(() => reports.length).toBe(1);
    expect(reports[0]?.body.path).toBe(miss);
    expect(JSON.stringify(reports[0]?.body)).not.toContain("e2e-secret");
    expect(String(reports[0]?.body.referrer)).toMatch(/^http:\/\/localhost:5175\/$/);

    // A direct hit is reported by the server render, so the browser stays quiet.
    const direct = capturePosts(page, "not-found");
    await page.goto(`${miss}-direct`);
    await page.waitForTimeout(800);
    expect(direct.filter((r) => String(r.body.path).endsWith("-direct"))).toHaveLength(0);
  });

  test("a redirect rule from the admin is applied by the site", async ({ request }) => {
    test.skip(!(await endpointLive(request, "redirects")), "GET /api/v1/public/redirects is not deployed");
    const rules = (await (await request.get("/api/v1/public/redirects")).json()).data as { from_path: string; to: string; status: number }[];
    test.skip(rules.length === 0, "the backend holds no redirect rule, and creating one needs admin access the suite does not have");
    const rule = rules[0]!;
    const res = await request.get(`${rule.from_path}?utm_source=e2e`, { maxRedirects: 0 });
    expect(res.status()).toBe(rule.status);
    const location = res.headers()["location"] ?? "";
    expect(location.startsWith(rule.to.split("?")[0]!)).toBe(true);
    expect(location).toContain("utm_source=e2e");
  });

  test("the API is never redirected or rewritten by the site middleware", async ({ request }) => {
    const res = await request.get("/api/v1/public/e2e-no-such-endpoint", { maxRedirects: 0 });
    expect(res.status()).toBe(404);
    expect((res.headers()["content-type"] ?? "")).toContain("json");
  });

  test("search finds a page, opens it and reports the query", async ({ page }, testInfo) => {
    const events = capturePosts(page, "events");
    await open(page, "/?region=us");
    await page.locator("#consent-banner").getByRole("button", { name: "Keep it on" }).click();
    const phone = testInfo.project.name === "phone";
    if (phone) await page.getByRole("button", { name: "Search" }).click();
    const box = page.locator(phone ? "#site-search-drawer" : "#site-search");
    await box.fill("unsubscribe");
    const first = page.getByRole("option").first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page).not.toHaveURL(/\/\?region=us$/);
    await expect(page.locator("h1")).toBeVisible();
    await expect.poll(() => events.some((e) => e.body.name === "search_used")).toBe(true);
    expect(events.find((e) => e.body.name === "search_used")?.body.props).toMatchObject({ query: "unsubscribe" });

    // Nothing found: a plain sentence, not an empty box.
    if (phone) await page.getByRole("button", { name: "Search" }).click();
    await box.fill("zzqqxx");
    await expect(page.getByText("Nothing matches")).toBeVisible();
  });

  test("sitemap lists only indexable pages and every one of them answers 200", async ({ request }) => {
    test.setTimeout(180_000);
    const xml = await (await request.get("/sitemap.xml")).text();
    const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
    expect(paths.length).toBeGreaterThan(20);
    expect(paths.some((p) => p.includes("fixture"))).toBe(false);
    for (const path of paths) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const html = await res.text();
      expect(/name="robots" content="noindex/.test(html), `${path} is in the sitemap but noindex`).toBe(false);
      expect(html, `${path} hreflang`).toContain('hreflang="x-default"');
    }
  });
});
