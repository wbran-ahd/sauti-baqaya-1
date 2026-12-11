import { test, expect } from "@playwright/test";

const backupFile = (payload: unknown, name = "Sauti-Baqaya-Backup.json") => ({
  name,
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(payload), "utf-8"),
});

// خراب فائل کے لیے خام متن (JSON.stringify نہیں)۔
const rawBackupFile = (content: string, name = "broken.json") => ({
  name,
  mimeType: "application/json",
  buffer: Buffer.from(content, "utf-8"),
});

test("a valid JSON backup is restored into the local ledger", async ({ page }) => {
  await page.goto("/");

  await page
    .locator('input[aria-label="JSON بیک اپ فائل منتخب کریں"]')
    .setInputFiles(
      backupFile({
        version: "1.0.0",
        monthKey: "2026-12",
        monthLabel: "دسمبر 2026",
        monthlyBudget: 42000,
        entries: [
          {
            id: "restored-1",
            type: "jama",
            title: "بحال شدہ تنخواہ",
            amount: 70000,
            memberName: "نبیل",
            dateTime: "1 دسمبر، صبح 9:00",
            note: "بیک اپ سے بحال",
            createdAtMs: 1764547200000,
          },
          {
            id: "restored-2",
            type: "kharcha",
            title: "بحال شدہ راشن",
            amount: 20000,
            memberName: "والد صاحب",
            dateTime: "2 دسمبر، شام 6:00",
            note: "",
            createdAtMs: 1764633600000,
          },
        ],
        members: [
          {
            id: "mem-restored",
            name: "امی جان",
            role: "رکن",
            joinedAt: "1 دسمبر",
            inviteCode: "SB-FAM-7777",
            active: true,
            permissions: { canViewJama: true, canEditEntries: false },
          },
        ],
        archivedMonths: [],
      })
    );

  await page.getByRole("button", { name: /بحال کریں/ }).click();

  await expect(page.getByText(/بیک اپ بحال ہو گیا/)).toBeVisible();

  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sb_local_entries_v1") || "[]")
  );
  expect(stored).toHaveLength(2);
  expect(stored[0].title).toBe("بحال شدہ تنخواہ");
  expect(stored[0].amount).toBe(70000);

  const monthMeta = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sb_local_month_meta_v1") || "{}")
  );
  expect(monthMeta).toEqual({ monthKey: "2026-12", label: "دسمبر 2026" });
});

test("a corrupted JSON backup is rejected without touching the ledger", async ({
  page,
}) => {
  await page.goto("/");

  // لیجر کی حالت خراب فائل سے پہلے محفوظ کریں۔
  const readEntries = () =>
    page.evaluate(() => localStorage.getItem("sb_local_entries_v1"));
  const before = await readEntries();

  await page
    .locator('input[aria-label="JSON بیک اپ فائل منتخب کریں"]')
    .setInputFiles(rawBackupFile("{ this is not json"));

  await expect(page.getByText(/JSON فائل درست نہیں/)).toBeVisible();

  // لیجر نہیں بدلا: محفوظ اندراجات ویسے ہی رہتے ہیں۔
  expect(await readEntries()).toBe(before);
});
