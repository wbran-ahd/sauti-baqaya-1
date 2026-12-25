import { test, expect, type Page } from "@playwright/test";

// Escape must dismiss both dialogs (WAI-ARIA dialog pattern). The backup preview
// has to cancel — never confirm — and the app-level Escape chain must not also
// close the panel behind the dialog.

const seedFeatureFlags = (page: Page) =>
  page.addInitScript(() => {
    window.localStorage.setItem(
      "sb_feature_flags_v1",
      JSON.stringify({ auditLog: true, backupPreview: true })
    );
  });

const auditTrigger = (page: Page) =>
  page.getByRole("button", { name: "آڈٹ لاگ", exact: true });

const backupFile = (payload: unknown) => ({
  name: "Sauti-Baqaya-Backup.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(payload), "utf-8"),
});

const VALID_BACKUP = {
  version: "1.0.0",
  monthKey: "2026-12",
  monthLabel: "دسمبر 2026",
  monthlyBudget: 25000,
  entries: [
    {
      id: "esc-restore-1",
      type: "jama",
      title: "ایسکیپ ٹیسٹ",
      amount: 9000,
      memberName: "نبیل",
      dateTime: "1 دسمبر، صبح 9:00",
      note: "",
      createdAtMs: 1764547200000,
    },
  ],
  members: [],
  archivedMonths: [],
};

test("Escape closes the audit log modal and returns focus to its trigger", async ({
  page,
}) => {
  await seedFeatureFlags(page);
  await page.goto("/");

  await auditTrigger(page).click();
  const dialog = page.getByRole("dialog", { name: "آڈٹ لاگ" });
  await expect(dialog).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(dialog).toBeHidden();
  // focus-return: the trigger keeps the keyboard position after the dialog closes
  await expect(auditTrigger(page)).toBeFocused();
});

test("Escape dismisses the backup preview without importing the file", async ({
  page,
}) => {
  await seedFeatureFlags(page);
  await page.goto("/");

  const storedEntries = () =>
    page.evaluate(() => window.localStorage.getItem("sb_local_entries_v1"));
  const before = await storedEntries();

  await page
    .locator('input[aria-label="JSON بیک اپ فائل منتخب کریں"]')
    .setInputFiles(backupFile(VALID_BACKUP));

  const dialog = page.getByRole("dialog", { name: "بیک اپ پریویو" });
  await expect(dialog).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(dialog).toBeHidden();
  await page.waitForTimeout(300);
  // Escape is a cancel: no success toast and no write to the ledger
  await expect(page.getByText(/بیک اپ بحال ہو گیا/)).toHaveCount(0);
  expect(await storedEntries()).toBe(before);
});
