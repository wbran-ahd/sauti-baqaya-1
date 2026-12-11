import { test, expect, type Page } from "@playwright/test";

const INVITE_CODE = "SB-FAM-4109";

const welcomeHeading = (page: Page) =>
  page.getByRole("heading", { name: "صوتی بقیہ میں خوش آمدید" });

const adminSkipLink = (page: Page) =>
  page.getByRole("button", { name: /ایڈمن \/ مالک ہیں؟ QR کے بغیر اپنا کھاتہ کھولیں/ });

const joinWithInviteCode = async (page: Page) => {
  await page
    .getByRole("button", { name: /انوائٹ کوڈ لکھ کر درج کریں/ })
    .click();
  await page.getByLabel("QR انوائٹ کوڈ درج کریں").fill(INVITE_CODE);
  await page.getByRole("button", { name: "فعال کریں" }).click();
};

test("member link shows the QR welcome screen and ?mode=member is cleared after joining", async ({
  page,
}) => {
  await page.goto("/?mode=member");

  await expect(welcomeHeading(page)).toBeVisible();
  await expect(page).toHaveURL(/mode=member/);

  await page.getByRole("button", { name: /انوائٹ کوڈ لکھ کر درج کریں/ }).click();
  await page.getByLabel(/QR انوائٹ کوڈ درج کریں/).fill(INVITE_CODE);
  await page.getByRole("button", { name: /فعال کریں/ }).click();

  await expect(welcomeHeading(page)).toBeHidden();
  await expect(page).not.toHaveURL(/mode=member/);
  await expect(page.getByRole("button", { name: /جمع/, exact: true })).toBeVisible();
});

test("joined member session survives a reload without showing the welcome screen again", async ({
  page,
}) => {
  await page.goto("/?mode=member");
  await page.getByRole("button", { name: /انوائٹ کوڈ لکھ کر درج کریں/ }).click();
  await page.getByLabel(/QR انوائٹ کوڈ درج کریں/).fill(INVITE_CODE);
  await page.getByRole("button", { name: /فعال کریں/ }).click();
  await expect(page).not.toHaveURL(/mode=member/);

  await page.reload();

  await expect(welcomeHeading(page)).toBeHidden();
  await expect(page).not.toHaveURL(/mode=member/);
  await expect(page.getByRole("button", { name: /جمع/, exact: true })).toBeVisible();
});

test("leaving the family from the members panel clears the session and the query param", async ({
  page,
}) => {
  await page.goto("/?mode=member");
  await joinWithInviteCode(page);
  await expect(page).not.toHaveURL(/mode=member/);

  await page.getByRole("button", { name: /فیملی ممبران اور QR رسائی/ }).click();
  const leaveButton = page.getByRole("button", { name: "فیملی چھوڑیں" });
  await expect(leaveButton).toBeVisible();
  await leaveButton.click();

  await expect(page.getByText(/آپ نے فیملی چھوڑ لی/)).toBeVisible();
  await expect(page).not.toHaveURL(/mode=member/);

  await page.reload();
  await expect(welcomeHeading(page)).toBeHidden();
});

test("the owner can open admin mode from ?mode=member and it stays cleared after reload", async ({
  page,
}) => {
  await page.goto("/?mode=member");
  await expect(welcomeHeading(page)).toBeVisible();

  await adminSkipLink(page).click();

  await expect(welcomeHeading(page)).toBeHidden();
  await expect(page).not.toHaveURL(/mode=member/);
  await expect(page.getByRole("button", { name: /جمع/, exact: true })).toBeVisible();

  await page.reload();

  await expect(welcomeHeading(page)).toBeHidden();
  await expect(page).not.toHaveURL(/mode=member/);
});
