import { test, expect, type Locator, type Page } from "@playwright/test";

// Regression guard for the landing chrome: the nav icons must sit exactly on the
// cards they open (both render at max-w-xl), while <main> keeps its 4xl box so
// the ledger panel does not lose desktop width. Also pins the typography split
// (Nastaliq on headings, sans on <12px chrome) and the shell invariants that a
// layout tweak can silently break: 100dvh, mic clearance, no overflow.

const NETWORK_NOISE = /(WebSocket|ERR_INTERNET_DISCONNECTED|Failed to load resource)/;
const TRANSPARENT = "rgba(0, 0, 0, 0)";
const NASTALIQ = "Noto Nastaliq Urdu";
const SANS = "Noto Sans Arabic";
const MAX_XL = 576; // 36rem at the default 16px root

const VIEWPORTS = [
  { label: "desktop", viewport: { width: 1280, height: 800 }, isDesktop: true },
  { label: "mobile", viewport: { width: 390, height: 844 }, isDesktop: false },
] as const;

const nav = (page: Page): Locator =>
  page.locator('nav[aria-label="کھاتے کے بنیادی حصے"]');
const overview = (page: Page): Locator => page.getByTestId("monthly-overview");
// The ledger panel is the only <section> under <main> that is not the overview.
const ledgerCard = (page: Page): Locator =>
  page.locator('main > section:not([data-testid="monthly-overview"])');

const seedLedger = (page: Page) =>
  page.addInitScript(() => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    window.localStorage.setItem(
      "sb_local_entries_v1",
      JSON.stringify([
        {
          id: "nav-e2e-jama",
          type: "jama",
          title: "تنخواہ",
          amount: 50000,
          memberName: "والد صاحب",
          dateTime: "1 دسمبر، 9:00 AM",
          createdAtMs: now - 2 * day,
          ownerUid: "local",
        },
        {
          id: "nav-e2e-kharcha",
          type: "kharcha",
          title: "راشن",
          amount: 16800,
          memberName: "والد صاحب",
          dateTime: "2 دسمبر، 10:00 AM",
          createdAtMs: now - day,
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

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error("element has no bounding box");
  return box;
};

const openLanding = async (page: Page) => {
  await page.goto("/");
  const notice = page.getByRole("alert").filter({ hasText: "Firebase" });
  if (await notice.count()) {
    await notice.getByRole("button", { name: "نوٹس بند کریں" }).click();
    await expect(notice).toBeHidden();
  }
  await expect(overview(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // Park the pointer away from the nav so hover styles cannot mask a real bug.
  await page.mouse.move(5, 5);
};

for (const { label, viewport, isDesktop } of VIEWPORTS) {
  test.describe(`landing nav alignment — ${label} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("nav icons track the max-w-xl cards and the shell stays intact", async ({
      page,
    }) => {
      const { consoleErrors, pageErrors } = collectErrors(page);
      await seedLedger(page);
      await openLanding(page);

      // --- landing: nav box must match the overview card ---
      const navLanding = await boxOf(nav(page));
      const cardLanding = await boxOf(overview(page));
      expect(Math.abs(navLanding.x - cardLanding.x)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(navLanding.x + navLanding.width - (cardLanding.x + cardLanding.width))
      ).toBeLessThanOrEqual(1);
      expect(navLanding.width).toBeLessThanOrEqual(MAX_XL + 1);

      // --- unhovered nav buttons must be fully transparent ---
      for (const name of ["جمع", "خرچ", "بقایا"]) {
        const button = page.getByRole("button", { name, exact: true });
        await expect(button).toBeVisible();
        const style = await button.evaluate((element) => ({
          background: getComputedStyle(element).backgroundColor,
          hovered: element.matches(":hover"),
        }));
        expect(style.hovered, `${name} should not be hovered`).toBe(false);
        expect(style.background, `${name} should be transparent`).toBe(TRANSPARENT);
      }

      // --- shell invariants ---
      const shell = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        innerHeight: window.innerHeight,
      }));
      expect(shell.scrollWidth).toBeLessThanOrEqual(shell.clientWidth + 1);
      expect(shell.innerHeight).toBeLessThanOrEqual(viewport.height);

      const clips = await page.evaluate(() => {
        const found: string[] = [];
        for (const element of document.querySelectorAll("body *")) {
          const style = getComputedStyle(element);
          if (!/(hidden|clip)/.test(style.overflowY)) continue;
          if (element.clientHeight === 0) continue;
          if (element.scrollHeight - element.clientHeight > 1) {
            found.push((element.textContent || "").trim().slice(0, 32));
          }
        }
        return found;
      });
      expect(clips, "overflow-hidden boxes must not clip their ink").toEqual([]);

      const micBox = await page
        .getByRole("button", { name: /مائیک دبا کر بولیں|وائس اندراج کی اجازت نہیں/ })
        .boundingBox();
      expect(micBox).not.toBeNull();
      expect(micBox!.y + micBox!.height).toBeLessThanOrEqual(viewport.height + 1);

      // --- typography split: Nastaliq on headings/.sb-urdu, sans on <12px chrome ---
      const typography = await page.evaluate(() => {
        const family = (element: Element) =>
          getComputedStyle(element).fontFamily.split(",")[0].replace(/["']/g, "");
        const headings = [...document.querySelectorAll("h1, h2, h3, h4")].map(family);
        const urduBody = [...document.querySelectorAll(".sb-urdu")].map(family);
        let smallOnNastaliq = 0;
        let urduSmallCount = 0;
        for (const element of document.querySelectorAll("body *")) {
          const hasText = [...element.childNodes].some(
            (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()
          );
          if (!hasText) continue;
          const size = parseFloat(getComputedStyle(element).fontSize);
          if (size >= 12) continue;
          if (!/[\u0600-\u06FF]/.test(element.textContent || "")) continue;
          urduSmallCount += 1;
          if (family(element).includes("Nastaliq")) smallOnNastaliq += 1;
        }
        const chip = document.querySelector('[data-testid="sync-status-trigger"]');
        return {
          headings,
          urduBody,
          smallOnNastaliq,
          urduSmallCount,
          chipFamily: chip ? family(chip) : null,
          chipSize: chip ? getComputedStyle(chip).fontSize : null,
        };
      });
      expect(typography.headings.length).toBeGreaterThan(0);
      expect(typography.headings.every((f) => f === NASTALIQ)).toBe(true);
      expect(typography.urduBody.every((f) => f === NASTALIQ)).toBe(true);
      expect(typography.smallOnNastaliq).toBe(0);
      expect(typography.urduSmallCount).toBeGreaterThan(0);
      expect(typography.chipFamily).toBe(SANS);
      expect(typography.chipSize).toBe("11px");

      // --- active tab: nav keeps tracking the ledger card, <main> keeps 4xl ---
      await page.getByRole("button", { name: "جمع", exact: true }).click();
      await expect(ledgerCard(page)).toBeVisible();
      const navOpen = await boxOf(nav(page));
      const cardOpen = await boxOf(ledgerCard(page));
      expect(Math.abs(navOpen.x - cardOpen.x)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(navOpen.x + navOpen.width - (cardOpen.x + cardOpen.width))
      ).toBeLessThanOrEqual(1);

      const mainBox = await boxOf(page.locator("main"));
      expect(mainBox.width).toBeGreaterThan(navOpen.width);
      if (isDesktop) {
        // <main> must keep its 4xl box (56rem = 896px) rather than be narrowed.
        // The stylesheet generator reads this file as well, so keep class-like
        // words out of these notes: one stray token changes production CSS.
        expect(mainBox.width).toBeGreaterThan(MAX_XL + 100);
      }

      // Closing the panel returns to the landing card with no leftover state.
      await page.getByRole("button", { name: "جمع", exact: true }).click();
      await expect(overview(page)).toBeVisible();

      expect(pageErrors, "page errors").toEqual([]);
      expect(consoleErrors, "console errors").toEqual([]);
    });
  });
}
