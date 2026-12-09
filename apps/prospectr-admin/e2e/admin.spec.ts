import { expect, test, type Page } from "@playwright/test";
import {
  addPasskeyDevice,
  ageSessions,
  bootstrapAdmin,
  expectNoSidewaysScroll,
  removeTestAccounts,
  resetLoginRateLimit,
  SHOTS,
  totp,
} from "./helpers";

const stamp = Date.now();
const EMAIL = `e2e-${stamp}@example.com`;
// The invite API validates addresses properly, so a reserved TLD such as .local is refused.
const TEAMMATE = `e2e-mate-${stamp}@example.com`;

test.describe.configure({ mode: "serial" });

let page: Page;
const problems: string[] = [];

test.beforeAll(async ({ browser }) => {
  resetLoginRateLimit();
  removeTestAccounts();
  page = await browser.newPage();
  page.on("console", (message) => {
    // A 4xx the test provokes on purpose is logged by the browser as a failed resource.
    if (message.type() === "error" && !message.text().includes("Failed to load resource")) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(String(error)));
  await addPasskeyDevice(page);
});

test.afterAll(async () => {
  await page.close();
  removeTestAccounts();
});

const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

test("an unknown invite is refused in plain words", async () => {
  await page.goto("/accept-invite?token=not-a-real-token");
  await expect(page.getByRole("heading", { name: "This invite cannot be used" })).toBeVisible();
  await shot("01-invite-invalid");
});

test("a new admin accepts an invite with a passkey and keeps recovery codes", async () => {
  await page.goto(bootstrapAdmin(EMAIL, "Edda Tester"));
  await expect(page.getByRole("heading", { name: "Set up your account" })).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveValue("Edda Tester");
  await shot("02-invite");
  await page.getByRole("button", { name: "Create a passkey" }).click();

  await expect(page.getByRole("heading", { name: "Keep your recovery codes" })).toBeVisible();
  await expect(page.locator("ul.font-mono li")).toHaveCount(8);
  const enter = page.getByRole("button", { name: "Open Prospectr" });
  await expect(enter).toBeDisabled();
  await shot("03-recovery-codes");
  await page.getByLabel("I have stored these codes somewhere safe").check();
  await enter.click();

  await expect(page.getByRole("heading", { name: "Hello, Edda" })).toBeVisible();
  await shot("04-dashboard");
});

test("every screen loads, at desktop and phone width", async () => {
  const screens: [string, string][] = [
    ["/", "Hello, Edda"],
    ["/inquiries", "Inquiries"],
    ["/audits", "Auditor"],
    ["/workers", "Worker monitor"],
    ["/compliance", "Compliance"],
    ["/team", "Team"],
    ["/audit-log", "Audit log"],
    ["/account", "Your account"],
  ];
  for (const [path, heading] of screens) {
    const name = path === "/" ? "dashboard" : path.slice(1);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(0);
    await expectNoSidewaysScroll(page);
    await shot(`10-${name}-desktop`);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).not.toBeInViewport();
    await expectNoSidewaysScroll(page);
    await shot(`10-${name}-phone`);
  }
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeInViewport();
  await page.screenshot({ path: `${SHOTS}/11-menu-phone.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("a deep audit runs to a score with findings and screenshots", async () => {
  await page.goto("/audits");
  await page.getByLabel("Website address").fill("not a url");
  await page.getByRole("button", { name: "Run audit" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await shot("20-audit-invalid-url");

  await page.getByLabel("Website address").fill("https://example.com");
  await page.getByLabel("Industry (optional)").fill("Reference site");
  await page.getByRole("button", { name: "Run audit" }).click();
  await expect(page).toHaveURL(/\/audits\/[0-9a-f-]{36}$/);
  await expect(page.getByText("out of 100")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("heading", { name: "Findings" })).toBeVisible();
  await expect(page.getByAltText("Desktop screenshot of the home page")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expectNoSidewaysScroll(page);
  await shot("21-audit-detail");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("navigation", { name: "Main" })).not.toBeInViewport();
  await expectNoSidewaysScroll(page);
  await shot("21-audit-detail-phone");
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/audits");
  await expect(page.getByRole("link", { name: "example.com" }).first()).toBeVisible();
  await shot("22-audits-list");
});

test("a stale session must re-confirm before inviting a teammate", async () => {
  ageSessions(EMAIL);
  await page.goto("/team");
  await page.getByRole("button", { name: "Invite someone" }).click();
  await page.getByLabel("Work email").fill(TEAMMATE);
  await page.getByLabel("Role", { exact: true }).selectOption("sdr");
  await shot("30-invite-form");
  await page.getByRole("button", { name: "Create invite" }).click();

  await expect(page.getByRole("heading", { name: "Confirm it is you" })).toBeVisible();
  await shot("31-step-up");
  await page.getByRole("button", { name: "Confirm with passkey" }).click();

  await expect(page.getByRole("heading", { name: "Invite link" })).toBeVisible();
  await expect(page.getByText(/accept-invite\?token=/)).toBeVisible();
  await shot("32-invite-link");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("cell", { name: TEAMMATE, exact: true })).toBeVisible();
  await shot("33-team");

  // The same address cannot be invited twice.
  await page.getByRole("button", { name: "Invite someone" }).click();
  await page.getByLabel("Work email").fill(TEAMMATE);
  await page.getByRole("button", { name: "Create invite" }).click();
  await expect(page.getByRole("alert")).toContainText("already has an account");
  await page.getByRole("button", { name: "Cancel" }).click();
});

test("an opt-out is added and then found by the checker", async () => {
  const address = `optout-${stamp}@example.org`;
  await page.goto("/compliance");
  await page.locator("#sup-identifier").fill(address);
  await page.getByRole("button", { name: "Add to the list" }).click();
  await expect(page.getByText("will never be contacted")).toBeVisible();
  await page.locator("#sup-probe").fill(address);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText(`Do not contact ${address}`)).toBeVisible();
  await shot("40-compliance");
  await page.getByRole("tab", { name: "Consent log" }).click();
  await expect(page.getByRole("heading", { name: "Consent records" })).toBeVisible();
  await shot("41-consent");
});

test("the audit log shows the trail and the chain verifies", async () => {
  await page.goto("/audit-log");
  await page.getByLabel("Action starts with").fill("user.");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("user.invited").first()).toBeVisible();
  await page.getByRole("button", { name: "Details" }).first().click();
  await expect(page.getByText("Previous hash")).toBeVisible();
  await page.getByRole("button", { name: "Verify chain" }).click();
  await expect(page.getByText(/The chain is intact across \d+ entr/)).toBeVisible();
  await shot("50-audit-log");
});

let secret = "";

test("an authenticator app is added from the account page", async () => {
  await page.goto("/account");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("heading", { name: "Set up an authenticator app" })).toBeVisible();
  await expect(page.getByAltText(/QR code/)).toBeVisible();
  secret = (await page.locator("dialog[open] p.font-mono").innerText()).replace(/\s/g, "");
  await shot("60-totp-setup");
  await page.getByLabel("Code from the app").fill(totp(secret));
  await page.locator("dialog[open]").getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Authenticator app turned on")).toBeVisible();
  await shot("61-account");
});

test("signing out and back in works with a passkey, then with a code", async () => {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await shot("70-login");

  await page.goto("/team");
  await expect(page).toHaveURL(/\/login\?next=%2Fteam$/);
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Team" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Use an authenticator code" }).click();
  await page.getByLabel("Work email").fill(EMAIL);
  await page.getByLabel("Authenticator or recovery code").fill("000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await shot("71-login-wrong-code");

  // A code is single-window; wait for the next one so the setup code is not reused.
  const used = totp(secret);
  await expect.poll(() => totp(secret), { timeout: 35_000, intervals: [1000] }).not.toBe(used);
  await page.getByLabel("Authenticator or recovery code").fill(totp(secret));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hello, Edda" })).toBeVisible();
});

test("the browser console stayed clean throughout", async () => {
  expect(problems).toEqual([]);
});
