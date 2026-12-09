import { defineConfig } from "@playwright/test";

/*
 * End-to-end and accessibility suite for the marketing site (FR-WEB-014).
 *
 * The suite talks to the dev server on port 5175 and, through its /api proxy, to the
 * real backend. Nothing is mocked. A test that needs a backend endpoint which is not
 * deployed skips itself and says which endpoint was missing.
 *
 * Two projects: a 1440 px desktop and a 390 px phone. Everything written here lands
 * under var/, which is not part of the source tree.
 */
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./var/e2e-results",
  fullyParallel: false,
  workers: 2,
  forbidOnly: true,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["json", { outputFile: "./var/e2e-report.json" }]],
  use: {
    baseURL: "http://localhost:5175",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-US",
    timezoneId: "UTC",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5175",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
