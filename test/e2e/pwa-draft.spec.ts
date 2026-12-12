import { test, expect } from "@playwright/test";

test("an unsaved manual entry draft survives a page reload", async ({ page }) => {
  await page.goto("/");

  const optionsButton = page.getByRole("button", { name: "آپشنز نیچے کھولیں" });

  // Open the ledger card.
  await page.getByRole("button", { name: /جمع/, exact: true }).click();

  // Open the options menu, then the manual add modal.
  await optionsButton.click();
  await page.getByRole("button", { name: "نیا اندراج" }).click();

  // Type an unsaved entry (do not submit).
  await page.locator("#manual-title-input").fill("unsaved draft title");
  await page.locator("#manual-amount-input").fill("1234");

  // Simulate a PWA update / reload.
  await page.reload();

  // Reopen the ledger card, options menu, and the manual add modal.
  await page.getByRole("button", { name: /جمع/, exact: true }).click();
  await optionsButton.click();
  await page.getByRole("button", { name: "نیا اندراج" }).click();

  // The draft must still be present.
  await expect(page.locator("#manual-title-input")).toHaveValue(
    "unsaved draft title"
  );
  await expect(page.locator("#manual-amount-input")).toHaveValue("1234");
});