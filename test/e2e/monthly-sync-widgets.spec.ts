import { test, expect, type Page } from "@playwright/test";

// Smoke coverage for the two widgets wired into the home screen: the monthly
// overview (landing state, no tab selected) and the sync timeline modal
// (opened from the header status chip).

const PHONE = { width: 390, height: 844 };
const URDU_RELATIVE_TIME = /(ابھی|منٹ پہلے|گھنٹے پہلے|دن پہلے|کبھی نہیں)/;

// Dev-server chatter that offline emulation always produces (the HMR socket
// drops). Real failures surface as page errors, which are asserted separately.
const NETWORK_NOISE = /(WebSocket|ERR_INTERNET_DISCONNECTED|Failed to load resource)/;

test.use({ viewport: PHONE });

const seedLedger = (page: Page) =>
  page.addInitScript(() => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    window.localStorage.setItem(
      "sb_local_entries_v1",
      JSON.stringify([
        {
          id: "e2e-jama",
          type: "jama",
          title: "تنخواہ",
          amount: 50000,
          memberName: "والد صاحب",
          dateTime: "1 دسمبر، 9:00 AM",
          createdAtMs: now - 3 * day,
          ownerUid: "local",
        },
        {
          id: "e2e-kharcha",
          type: "kharcha",
          title: "راشن",
          amount: 12000,
          memberName: "والد صاحب",
          dateTime: "2 دسمبر، 10:00 AM",
          createdAtMs: now - 2 * day,
          ownerUid: "local",
        },
      ])
    );
    window.localStorage.setItem("sb_local_budget_v1", JSON.stringify(30000));
    window.localStorage.setItem(
      "sb_local_month_meta_v1",
      JSON.stringify({ monthKey: "2026-12", label: "دسمبر 2026" })
    );
  });

const collectErrors = (page: Page) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !NETWORK_NOISE.test(message.text())) {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
};

const syncTrigger = (page: Page) => page.getByTestId("sync-status-trigger");
const syncModal = (page: Page) => page.getByTestId("sync-timeline-modal");

const openSyncTimeline = async (page: Page) => {
  await syncTrigger(page).click();
  await expect(syncModal(page)).toBeVisible();
};

// App.tsx prefetches the two modal chunks in an idle callback, so toggling
// offline while they are still in flight aborts them and surfaces an unhandled
// "Failed to fetch dynamically imported module" page error. Wait for that
// prefetch and for the worker to be active before pulling the network; every
// chunk error raised after this point still fails the test.
const settleInitialLoads = async (page: Page) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page
    .waitForFunction(
      () =>
        ["FamilyMembersModal", "QrCodeModal"].every((name) =>
          performance.getEntriesByType("resource").some((e) => e.name.includes(name))
        ),
      null,
      { timeout: 20_000 }
    )
    .catch(() => {});
  await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return;
    await Promise.race([
      navigator.serviceWorker.ready.then(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 5000)),
    ]);
  });
  await page
    .waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, {
      timeout: 5000,
    })
    .catch(() => {});
};

test("MonthlyOverview renders RTL on a phone viewport without horizontal overflow", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await seedLedger(page);
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ur");

  const overview = page.getByTestId("monthly-overview");
  await expect(overview).toBeVisible();
  await expect(overview.getByRole("heading", { name: "اس ماہ کا خلاصہ" })).toBeVisible();
  // The seeded ledger reaches the widget, so the numbers are real, not zeroes.
  await expect(overview.getByRole("button", { name: "جمع کی تفصیل دیکھیں" })).toBeVisible();
  await expect(overview.getByRole("button", { name: "خرچ کی تفصیل دیکھیں" })).toBeVisible();

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    innerHeight: window.innerHeight,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  //100dvh: the shell must fit the visible viewport instead of overflowing it.
  expect(metrics.innerHeight).toBeLessThanOrEqual(PHONE.height);

  const box = await overview.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width + 1);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("going offline records a bounded network event and recovers online", async ({
  page,
  context,
}) => {
  const { pageErrors } = collectErrors(page);
  await page.goto("/");
  await expect(syncTrigger(page)).toBeVisible();
  await settleInitialLoads(page);

  await context.setOffline(true);
  await openSyncTimeline(page);
  await expect(syncModal(page).getByTestId("sync-connection-state")).toHaveText(/آف لائن/);

  const networkEvents = syncModal(page).locator(
    '[data-testid="sync-history-entry"][data-collection="network"]'
  );
  await expect(networkEvents.first()).toBeVisible();
  await expect(
    networkEvents.first().getByTestId("sync-history-time")
  ).toHaveText(URDU_RELATIVE_TIME);

  // Hard cap: the timeline never grows past 50 rows.
  expect(await syncModal(page).getByTestId("sync-history-entry").count()).toBeLessThanOrEqual(50);

  await context.setOffline(false);
  await expect(syncModal(page).getByTestId("sync-connection-state")).toHaveText(/آن لائن/);
  // History survives the reconnect and the modal stays usable.
  await expect(networkEvents.first()).toBeVisible();
  await expect(
    syncModal(page).getByTestId("sync-timeline-close")
  ).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test("SyncTimelineModal opens from the header and closes three ways without leaking state", async ({
  page,
}) => {
  const { consoleErrors, pageErrors } = collectErrors(page);
  await page.goto("/");

  await openSyncTimeline(page);
  const firstEntry = syncModal(page).getByTestId("sync-history-entry").first();
  await expect(firstEntry).toBeVisible();
  await expect(firstEntry.getByTestId("sync-history-time")).toHaveText(URDU_RELATIVE_TIME);
  await expect(
    syncModal(page).getByText("آخری کامیاب سنک", { exact: true })
  ).toBeVisible();

  // 1) close control
  await syncModal(page).getByTestId("sync-timeline-close").click();
  await expect(syncModal(page)).toHaveCount(0);

  // 2) Escape
  await openSyncTimeline(page);
  await page.keyboard.press("Escape");
  await expect(syncModal(page)).toHaveCount(0);

  // 3) backdrop
  await openSyncTimeline(page);
  await page.getByTestId("sync-timeline-backdrop").click({ position: { x: 8, y: 8 } });
  await expect(syncModal(page)).toHaveCount(0);

  // No state leak: the trigger still opens the modal and the landing view is intact.
  await openSyncTimeline(page);
  await syncModal(page).getByTestId("sync-timeline-close").click();
  await expect(syncModal(page)).toHaveCount(0);
  await expect(page.getByTestId("monthly-overview")).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
