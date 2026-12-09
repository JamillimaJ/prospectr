import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests drive the real stack: Postgres, the API on 8010, a worker,
 * and this app on 5174. Start them with `make dev` and `make worker` first.
 * The app must be served from http://localhost:5174: passkeys are bound to it.
 */
export default defineConfig({
  testDir: "e2e",
  outputDir: "var/e2e-results",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5174",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5174",
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
