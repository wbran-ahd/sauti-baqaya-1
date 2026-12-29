import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * Browserless managed browsers (https://docs.browserless.io/baas/quick-start).
 * `browserless.spec.ts` connects over CDP using BROWSERLESS_TOKEN from the
 * environment; without the token the spec skips itself, so the default
 * `chromium` project keeps running the suite against a local browser.
 */
const BROWSERLESS_SPEC = /browserless\.spec\.ts/;

export default defineConfig({
  testDir: "./test/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: BROWSERLESS_SPEC,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "browserless",
      testMatch: BROWSERLESS_SPEC,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // --bypass-lock: Playwright teardown kills the dev server without SIGTERM,
    // leaving a stale Vite 8.4 lock that blocks the next `npm run dev`.
    command: `npm run dev -- --port ${PORT} --bypass-lock`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "pipe",
  },
});
