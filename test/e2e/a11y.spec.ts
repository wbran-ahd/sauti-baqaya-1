import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Enterprise accessibility gate (WCAG 2.1 Level A & AA).
//
// Scans the core ledger views, the detail panels and every interactive overlay
// with axe-core, then fails the run on `critical` / `serious` findings. The
// lower-impact rules are printed for visibility but never silenced. RTL/Urdu
// integrity and keyboard focus management are asserted explicitly because axe
// cannot judge logical (right-to-left) focus order or focus return.

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

type AxeViolation = Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number];

test.use({ reducedMotion: "reduce" });

const seedLedger = (page: Page) =>
  page.addInitScript(() => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    window.localStorage.setItem(
      "sb_local_entries_v1",
      JSON.stringify([
        {
          id: "a11y-jama",
          type: "jama",
          title: "تنخواہ",
          amount: 50000,
          memberName: "والد صاحب",
          dateTime: "1 دسمبر، 9:00 AM",
          createdAtMs: now - 3 * day,
          ownerUid: "local",
        },
        {
          id: "a11y-kharcha",
          type: "kharcha",
          title: "راشن",
          amount: 12000,
          memberName: "والد صاحب",
          dateTime: "2 دسمبر، 10:00 AM",
          createdAtMs: now - 2 * day,
          ownerUid: "local",
        },
        {
          id: "a11y-kharcha-2",
          type: "kharcha",
          title: "بجلی بل",
          amount: 6000,
          memberName: "امی جان",
          dateTime: "3 دسمبر، 11:00 AM",
          createdAtMs: now - 1 * day,
          ownerUid: "local",
        },
      ])
    );
    window.localStorage.setItem("sb_local_budget_v1", JSON.stringify(30000));
    window.localStorage.setItem(
      "sb_local_month_meta_v1",
      JSON.stringify({ monthKey: "2026-12", label: "دسمبر 2026" })
    );
    window.localStorage.setItem(
      "sb_feature_flags_v1",
      JSON.stringify({ auditLog: true, backupPreview: true })
    );
  });

const settle = async (page: Page) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
};

const IMPACT_ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 } as const;

const logViolations = (label: string, violations: AxeViolation[]) => {
  if (violations.length === 0) {
    console.log(`[a11y] ${label}: 0 violations`);
    return;
  }
  const sorted = [...violations].sort(
    (a, b) =>
      (IMPACT_ORDER[a.impact as keyof typeof IMPACT_ORDER] ?? 4) -
      (IMPACT_ORDER[b.impact as keyof typeof IMPACT_ORDER] ?? 4)
  );
  console.log(`[a11y] ${label}: ${violations.length} violation(s)`);
  for (const v of sorted) {
    const wcag = v.tags.filter((t) => t.startsWith("wcag")).join(",");
    console.log(`  - [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} node(s))${wcag ? ` {${wcag}}` : ""}`);
  }
};

const audit = async (page: Page, label: string) => {
  await settle(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  logViolations(label, results.violations);

  const blocking = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  const detail = blocking
    .map(
      (v) =>
        `[${v.impact}] ${v.id}: ${v.help}\n` +
        v.nodes
          .slice(0, 6)
          .map((n) => `    target=${n.target.join(" ")} :: ${n.failureSummary}`)
          .join("\n")
    )
    .join("\n\n");

  expect(
    blocking,
    `Blocking serious/critical WCAG 2.1 A/AA violations in ${label}:\n${detail}`
  ).toEqual([]);
};

const assertRtlUrdu = async (page: Page) => {
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ur");
};

const navButton = (page: Page, name: "جمع" | "خرچ" | "بقایا") =>
  page.getByRole("button", { name, exact: true });

test("home / landing meets WCAG 2.1 A/AA and stays RTL on desktop", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await seedLedger(page);
  await page.goto("/");

  await expect(navButton(page, "جمع")).toBeVisible();
  await assertRtlUrdu(page);
  await audit(page, "home (desktop 1280x800)");
});

test("home / landing meets WCAG 2.1 A/AA and stays RTL on a phone", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await seedLedger(page);
  await page.goto("/");

  await expect(navButton(page, "جمع")).toBeVisible();
  await assertRtlUrdu(page);
  await audit(page, "home (phone 390x844)");
});

test("ledger detail panels (جمع / خرچ / بقایا) meet WCAG 2.1 A/AA", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await seedLedger(page);
  await page.goto("/");

  const closeCard = () => page.getByRole("button", { name: "کارڈ بند کریں" });

  for (const tab of ["جمع", "خرچ", "بقایا"] as const) {
    await navButton(page, tab).click();
    await expect(closeCard()).toBeVisible();
    await audit(page, `${tab} detail panel`);
    await closeCard().click();
    await expect(closeCard()).toBeHidden();
  }
});

test("members modal meets WCAG 2.1 A/AA, takes focus, and closes on Escape", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await seedLedger(page);
  await page.goto("/");

  const trigger = page.getByRole("button", { name: "Family AI Agent" });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "فیملی ممبران اور QR رسائی" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(":focus")).toBeVisible();
  await audit(page, "members modal");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("audit log modal meets WCAG 2.1 A/AA and closes on Escape", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await seedLedger(page);
  await page.goto("/");

  const trigger = page.getByRole("button", { name: "آڈٹ لاگ", exact: true });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "آڈٹ لاگ" });
  await expect(dialog).toBeVisible();
  await audit(page, "audit log modal");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("sync timeline modal meets WCAG 2.1 A/AA, takes focus, and closes on Escape", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await seedLedger(page);
  await page.goto("/");

  await page.getByTestId("sync-status-trigger").click();
  const dialog = page.getByRole("dialog", { name: "آف لائن سنک ٹائم لائن" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(":focus")).toBeVisible();
  await audit(page, "sync timeline modal");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("keyboard only: Enter opens a detail panel and Escape closes it", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await seedLedger(page);
  await page.goto("/");

  const jama = navButton(page, "جمع");
  await jama.focus();
  await expect(jama).toBeFocused();
  await page.keyboard.press("Enter");

  const closeCard = page.getByRole("button", { name: "کارڈ بند کریں" });
  await expect(closeCard).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(closeCard).toBeHidden();
});
