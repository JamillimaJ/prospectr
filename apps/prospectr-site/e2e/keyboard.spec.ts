import { expect, test, type Page } from "@playwright/test";
import { open, refuseConsent } from "./helpers";

/*
 * Keyboard-only checks: skip link, menus, search, drawer, consent banner, forms,
 * focus not obscured (WCAG 2.4.11) and target size (WCAG 2.5.8, 24 by 24 CSS px).
 */

const desktopOnly = (name: string): boolean => name !== "desktop";
const phoneOnly = (name: string): boolean => name !== "phone";

async function activeId(page: Page): Promise<string> {
  return page.evaluate(() => document.activeElement?.id ?? "");
}

test.describe("keyboard", () => {
  test("skip link is the first stop and moves focus to the main region", async ({ page, context }) => {
    await refuseConsent(context);
    await open(page, "/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
    // The next Tab must land inside main, not back in the header.
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("#main"))).toBe(true);
  });

  test("header menu opens, is walked and closes from the keyboard", async ({ page, context }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "the grouped menus exist from 1280 px up");
    await refuseConsent(context);
    await open(page, "/");
    const button = page.getByRole("button", { name: "Services" });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#menu-services")).toBeVisible();

    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("#menu-services"))).toBe(true);

    await page.keyboard.press("Escape");
    await expect(page.locator("#menu-services")).toBeHidden();
    await expect(button).toBeFocused();

    // Tabbing out of an open menu closes it.
    await page.keyboard.press("Space");
    await expect(page.locator("#menu-services")).toBeVisible();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator("#menu-services")).toBeHidden();
  });

  test("search: slash and Ctrl+K focus it, arrows pick a result, Enter opens it", async ({ page, context }, testInfo) => {
    test.skip(desktopOnly(testInfo.project.name), "the search box sits in the bar from 1280 px up");
    await refuseConsent(context);
    await open(page, "/pricing");
    await page.keyboard.press("/");
    expect(await activeId(page)).toBe("site-search");
    await page.keyboard.press("Escape");
    await page.locator("#main").focus();
    await page.keyboard.press("Control+k");
    expect(await activeId(page)).toBe("site-search");

    const box = page.locator("#site-search");
    await page.keyboard.type("glossary");
    await expect(box).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("option").first()).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(box).toHaveAttribute("aria-activedescendant", "site-search-option-0");
    await expect(page.locator("#site-search-option-0")).toHaveAttribute("aria-selected", "true");
    const title = await page.locator("#site-search-option-0 span span").first().innerText();
    await page.keyboard.press("Enter");
    await expect(page).not.toHaveURL(/\/pricing$/);
    await expect(page.locator("h1")).toBeVisible();
    expect(title.length).toBeGreaterThan(0);
  });

  test("slash typed into a form field stays a character", async ({ page, context }) => {
    await refuseConsent(context);
    await open(page, "/contact");
    const field = page.getByLabel("Website address");
    await field.focus();
    await page.keyboard.type("a/b");
    await expect(field).toHaveValue("a/b");
  });

  test("drawer opens, holds search, and Escape returns focus to its button", async ({ page, context }, testInfo) => {
    test.skip(phoneOnly(testInfo.project.name), "the drawer exists below 1280 px");
    await refuseConsent(context);
    await open(page, "/");
    const toggle = page.locator("button[aria-controls='mobile-menu']");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#mobile-menu")).toBeVisible();

    await page.keyboard.press("Tab");
    expect(await activeId(page)).toBe("site-search-drawer");
    await page.keyboard.type("faq");
    await expect(page.getByRole("option").first()).toBeVisible();

    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.locator("#mobile-menu")).toBeHidden();
    await expect(toggle).toBeFocused();

    // The search button opens the drawer with the cursor already in the box.
    await page.getByRole("button", { name: "Search" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#site-search-drawer")).toBeFocused();
  });

  test("consent banner is operable from the keyboard alone", async ({ page }) => {
    await open(page, "/?region=eu");
    const banner = page.locator("#consent-banner");
    await expect(banner).toBeVisible();

    const choose = banner.getByRole("button", { name: "Choose" });
    await choose.focus();
    await page.keyboard.press("Enter");
    const analytics = page.locator("#consent-analytics");
    await expect(analytics).toBeVisible();
    await analytics.focus();
    await page.keyboard.press("Space");
    await expect(analytics).toBeChecked();
    await banner.getByRole("button", { name: "Save choices" }).focus();
    await page.keyboard.press("Enter");
    await expect(banner).toBeHidden();
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("prospectr.consent.v1") ?? "{}"));
    expect(stored.analytics).toBe(true);
    expect(stored.marketing).toBe(false);
  });

  test("an invalid form moves focus to the first field in error and names the error", async ({ page, context }) => {
    await refuseConsent(context);
    await open(page, "/contact");
    await page.getByRole("button", { name: "Send enquiry" }).focus();
    await page.keyboard.press("Enter");
    const name = page.getByLabel("Your name");
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    const describedBy = (await name.getAttribute("aria-describedby")) ?? "";
    const messages = await page.evaluate((ids) => ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" "), describedBy);
    expect(messages.trim().length).toBeGreaterThan(0);
  });

  test("every form control has a label and can be reached by Tab", async ({ page, context }) => {
    await refuseConsent(context);
    for (const path of ["/contact", "/free-audit", "/tools/roi-calculator", "/unsubscribe", "/get-quote"]) {
      await open(page, path);
      const unlabelled = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("main input, main select, main textarea")]
          .filter((el) => el.type !== "hidden" && el.tabIndex >= 0 && el.offsetParent !== null)
          .filter((el) => !(el.labels && el.labels.length > 0) && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby"))
          .map((el) => el.outerHTML.slice(0, 120)),
      );
      expect(unlabelled, `unlabelled controls on ${path}`).toEqual([]);
    }
  });

  for (const path of ["/?region=eu", "/free-audit?region=us", "/contact?region=other"]) {
    test(`focus is never fully hidden behind the header or the banner: ${path}`, async ({ page }) => {
      test.setTimeout(120_000);
      // Reduced motion switches smooth scrolling off, so each measurement sees the settled position.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page, path);
      await expect(page.locator("#consent-banner")).toBeVisible();
      const hidden: string[] = [];
      let stops = 0;
      for (let i = 0; i < 400; i++) {
        await page.keyboard.press("Tab");
        const report = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return { done: true, label: "", covered: false };
          const r = el.getBoundingClientRect();
          const label = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${(el.textContent ?? "").trim().slice(0, 40)}"`;
          // Visible if any of five points inside the element is painted by it (or by its own content or wrapper).
          const points: [number, number][] = [
            [r.left + r.width / 2, r.top + r.height / 2],
            [r.left + 2, r.top + 2],
            [r.right - 2, r.top + 2],
            [r.left + 2, r.bottom - 2],
            [r.right - 2, r.bottom - 2],
          ];
          const shown = points.some(([x, y]) => {
            const top = document.elementFromPoint(x, y);
            return !!top && (el.contains(top) || top.contains(el));
          });
          return { done: false, label, covered: !shown };
        });
        if (report.done) break;
        stops++;
        if (report.covered) hidden.push(report.label);
      }
      expect(stops).toBeGreaterThan(20);
      expect(hidden, "focused elements entirely hidden").toEqual([]);
    });
  }

  for (const path of ["/", "/services", "/industries/dental-clinics", "/free-audit", "/contact", "/tools/roi-calculator", "/cookies", "/faq", "/glossary", "/pricing", "/solutions", "/services/website-audit", "/industries", "/industries/dental-clinics/fixture-city", "/about", "/privacy", "/work", "/book", "/blog/fixture-post", "/work/fixture-case-study", "/careers/fixture-role", "/unsubscribe", "/get-quote", "/security", "/e2e-no-such-page"]) {
    test(`targets are at least 24 by 24 px: ${path}`, async ({ page }, testInfo) => {
      await page.goto(`${path}?region=eu`, { waitUntil: "load" });
      await page.waitForFunction(() => document.documentElement.dataset.hydrated === "true");
      await expect(page.locator("#consent-banner")).toBeVisible();
      if (testInfo.project.name === "phone") await page.locator("button[aria-controls='mobile-menu']").click();
      const small = await page.evaluate(() => {
        const out: string[] = [];
        const selector = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=option], [tabindex]:not([tabindex='-1'])";
        for (const el of document.querySelectorAll<HTMLElement>(selector)) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
          // Visually hidden until focused (the skip link) and off-screen honeypots are not pointer targets.
          if (r.width <= 1 || r.height <= 1 || r.right < 0 || el.closest("[aria-hidden='true']")) continue;
          // WCAG 2.5.8 exempts a link inside a sentence, whose size the line of text sets.
          if (el.tagName === "A" && getComputedStyle(el).display === "inline") {
            const inSentence = [...(el.parentElement?.childNodes ?? [])].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 1);
            if (inSentence) continue;
          }
          // A stretched link covers its whole card through an absolutely placed ::after.
          if (getComputedStyle(el, "::after").position === "absolute") continue;
          const w = r.width;
          const h = r.height;
          if (w < 24 || h < 24) out.push(`${Math.round(w)}x${Math.round(h)} ${el.tagName.toLowerCase()} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 50)}"`);
        }
        return out;
      });
      expect(small, "targets under 24 px").toEqual([]);
    });
  }
});
