import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { open, refuseConsent, sidewaysScroll } from "./helpers";

/*
 * axe on every page template, at both widths (the two projects in playwright.config.ts).
 * Zero violations is the bar. The fixture paths exist only in the dev server and
 * exercise templates whose real collections are still empty.
 */

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const templates: { name: string; path: string; status?: number }[] = [
  { name: "home", path: "/" },
  { name: "services index", path: "/services" },
  { name: "service detail", path: "/services/website-audit" },
  { name: "solutions with diagrams", path: "/solutions" },
  { name: "industries index", path: "/industries" },
  { name: "industry detail", path: "/industries/dental-clinics" },
  { name: "niche-city (fixture)", path: "/industries/dental-clinics/fixture-city" },
  { name: "pricing", path: "/pricing" },
  { name: "free website check", path: "/free-audit" },
  { name: "ROI calculator", path: "/tools/roi-calculator" },
  { name: "ROI report, print view", path: "/tools/roi-calculator?v=800&m=25&c=30&lo=10&hi=30&print=1" },
  { name: "contact", path: "/contact" },
  { name: "get a quote", path: "/get-quote" },
  { name: "about (content page, live)", path: "/about" },
  { name: "glossary", path: "/glossary" },
  { name: "FAQ", path: "/faq" },
  { name: "planned page placeholder", path: "/book" },
  { name: "empty collection placeholder", path: "/work" },
  { name: "blog index, empty", path: "/blog" },
  { name: "blog post (fixture)", path: "/blog/fixture-post" },
  { name: "case study (fixture)", path: "/work/fixture-case-study" },
  { name: "careers role (fixture)", path: "/careers/fixture-role" },
  { name: "audit report placeholder", path: "/audit/anything" },
  { name: "proposal placeholder", path: "/proposal/anything" },
  { name: "legal page", path: "/privacy" },
  { name: "cookie policy with table", path: "/cookies" },
  { name: "security", path: "/security" },
  { name: "accessibility statement", path: "/accessibility" },
  { name: "data requests", path: "/data-requests" },
  { name: "how we found you", path: "/how-we-found-you" },
  { name: "unsubscribe", path: "/unsubscribe" },
  { name: "thank you", path: "/thank-you" },
  { name: "500 page", path: "/500" },
  { name: "404 page", path: "/e2e-no-such-page", status: 404 },
];

function summarise(violations: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"]): string {
  return violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map((n) => `    ${n.target.join(" ")}  ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`).join("\n")}`).join("\n");
}

test.describe("axe, banner dismissed", () => {
  test.beforeEach(async ({ context }) => {
    await refuseConsent(context);
  });

  for (const template of templates) {
    test(`${template.name}: ${template.path}`, async ({ page }) => {
      const response = await page.goto(template.path, { waitUntil: "load" });
      expect(response?.status()).toBe(template.status ?? 200);
      await page.waitForFunction(() => document.documentElement.dataset.hydrated === "true");

      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(summarise(results.violations)).toBe("");
      expect(await sidewaysScroll(page), "sideways scroll in px").toBe(0);
    });
  }

  // WCAG 1.4.10 Reflow: 320 CSS px wide, which is also a 1280 px window zoomed to 400 percent.
  test("every template reflows at 320 px without sideways scroll", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "one pass is enough: the viewport is set by the test");
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 320, height: 640 });
    const overflowing: string[] = [];
    for (const template of templates) {
      await page.goto(template.path, { waitUntil: "load" });
      const extra = await sidewaysScroll(page);
      if (extra > 0) overflowing.push(`${template.path} (+${extra}px)`);
    }
    expect(overflowing).toEqual([]);
  });
});

test.describe("axe, interactive states", () => {
  for (const region of ["eu", "us", "other"]) {
    test(`consent banner open, region ${region}`, async ({ page }) => {
      await open(page, `/?region=${region}`);
      await expect(page.locator("#consent-banner")).toBeVisible();
      const first = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(summarise(first.violations)).toBe("");

      await page.locator("#consent-banner").getByRole("button", { name: "Choose" }).click();
      await expect(page.locator("#consent-analytics")).toBeVisible();
      const detail = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      expect(summarise(detail.violations)).toBe("");
      expect(await sidewaysScroll(page)).toBe(0);
    });
  }

  test("search open with results", async ({ page, context }, testInfo) => {
    await refuseConsent(context);
    await open(page, "/");
    if (testInfo.project.name === "phone") await page.getByRole("button", { name: "Search" }).click();
    const box = page.locator(testInfo.project.name === "phone" ? "#site-search-drawer" : "#site-search");
    await box.fill("booking");
    await expect(page.getByRole("option").first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(summarise(results.violations)).toBe("");
  });

  test("open menu (desktop) or drawer (phone)", async ({ page, context }, testInfo) => {
    await refuseConsent(context);
    await open(page, "/");
    if (testInfo.project.name === "phone") {
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.locator("#mobile-menu summary").first().click();
    } else {
      await page.getByRole("button", { name: "Services" }).click();
      await expect(page.locator("#menu-services")).toBeVisible();
    }
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(summarise(results.violations)).toBe("");
    expect(await sidewaysScroll(page)).toBe(0);
  });

  test("contact form showing validation errors", async ({ page, context }) => {
    await refuseConsent(context);
    await open(page, "/contact");
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect(page.locator("[aria-invalid='true']").first()).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(summarise(results.violations)).toBe("");
  });
});
