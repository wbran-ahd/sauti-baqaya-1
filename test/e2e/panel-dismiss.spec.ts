import { test, expect } from "@playwright/test";

// The root <div> closes the open ledger panel on any un-stopped click, so
// floating notices must keep their clicks to themselves.

const openLedgerPanel = async (page: import("@playwright/test").Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: /جمع/, exact: true }).click();
  await expect(
    page.getByRole("button", { name: "آپشنز نیچے کھولیں" })
  ).toBeVisible();
};

test("dismissing the Firebase config notice keeps the ledger panel open", async ({
  page,
}) => {
  await openLedgerPanel(page);

  const notice = page.getByRole("alert").filter({ hasText: "Firebase" });
  await expect(notice).toBeVisible();

  await notice.getByRole("button", { name: "نوٹس بند کریں" }).click();

  await expect(notice).toBeHidden();
  // handleCloseCard hides the panel after a 150ms transition, so let the root
  // click handler settle before asserting the panel survived.
  await page.waitForTimeout(400);
  await expect(
    page.getByRole("button", { name: "آپشنز نیچے کھولیں" })
  ).toBeVisible();
});
