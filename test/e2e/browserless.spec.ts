import { test as base, expect, chromium, type Page } from "@playwright/test";

/**
 * Browserless managed browsers over CDP.
 * Docs: https://docs.browserless.io/baas/quick-start
 *
 * Export BROWSERLESS_TOKEN (see .env.example) and run:
 *   npm run test:e2e:browserless
 *
 * Managed browsers cannot reach this machine's dev server, so this workflow
 * drives a public page instead of the local app; the rest of the e2e suite
 * keeps using the local `chromium` project.
 */
const ENDPOINT =
  process.env.BROWSERLESS_ENDPOINT ?? "wss://production-sfo.browserless.io";
const TOKEN = process.env.BROWSERLESS_TOKEN;

/** The token travels inside the CDP URL, so keep it out of failure output. */
const redact = (message: string) =>
  TOKEN ? message.split(TOKEN).join("***") : message;

export const test = base.extend<{ page: Page }>({
  page: async ({}, use) => {
    let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>>;
    try {
      browser = await chromium.connectOverCDP(`${ENDPOINT}?token=${TOKEN}`, {
        timeout: 30_000,
      });
    } catch (error) {
      throw new Error(
        `Browserless connect failed for ${ENDPOINT}: ${redact(String(error))}`,
      );
    }

    try {
      // Browserless pre-configures its default context (launch flags, proxy),
      // so reuse it instead of creating a fresh one.
      const context = browser.contexts()[0] ?? (await browser.newContext());
      const page = await context.newPage();
      await use(page);
    } finally {
      await browser.close();
    }
  },
});

test.skip(
  !TOKEN,
  "BROWSERLESS_TOKEN is not set — export it (see .env.example) to run the Browserless workflow",
);

test("loads a public page through the Browserless remote browser", async ({
  page,
}) => {
  console.log(`[browserless] connected to ${ENDPOINT}`);

  await page.goto("https://example.com/");

  await expect(page).toHaveTitle(/Example Domain/);
  await expect(page.getByRole("link", { name: "Learn more" })).toHaveAttribute(
    "href",
    /iana\.org/,
  );
  expect(page.context().browser()?.isConnected()).toBe(true);
});
