import { test, expect, type Page } from "@playwright/test";

// Member permissions and revocation, exercised through the real UI.
//
// The app keeps a member session in localStorage when no Google account is
// signed in (`sb_active_member_session_v1`), so these tests seed that session
// and the member list, then check what the UI allows. The Firestore side of
// the same rules is covered by test/rules/firestore.rules.test.ts.

const INVITE_CODE = "SB-E2E-7100";
const MEMBER_NAME = "والد صاحب";

const PERMISSIONS = {
  canViewJama: true,
  canViewKharcha: true,
  canViewBaqi: true,
  canAddJama: true,
  canAddKharcha: true,
  canEditEntries: false,
  canDeleteEntries: false,
  canUseVoice: true,
  canDownloadReport: true,
};

type SeedOptions = {
  // The app syncs the session to the member record, so both must carry the
  // same permissions for a permission test to mean anything.
  permissions?: Record<string, boolean>;
  memberActive?: boolean;
  session?: boolean;
  entry?: boolean;
};

const seed = (page: Page, options: SeedOptions = {}) =>
  page.addInitScript((opts: SeedOptions) => {
    const permissions = opts.permissions;
    window.localStorage.setItem(
      "sb_local_members_v1",
      JSON.stringify([
        {
          id: "mem-e2e-perms",
          name: "والد صاحب",
          role: "رکن",
          joinedAt: "10 نومبر",
          inviteCode: "SB-E2E-7100",
          active: opts.memberActive ?? true,
          permissions,
        },
      ])
    );
    if (opts.session) {
      window.localStorage.setItem(
        "sb_active_member_session_v1",
        JSON.stringify({
          memberId: "mem-e2e-perms",
          memberName: "والد صاحب",
          inviteCode: "SB-E2E-7100",
          permissions,
        })
      );
    } else {
      window.localStorage.removeItem("sb_active_member_session_v1");
    }
    if (opts.entry) {
      window.localStorage.setItem(
        "sb_local_entries_v1",
        JSON.stringify([
          {
            id: "e-e2e-jama",
            type: "jama",
            title: "گھریلو ماہانہ جمع",
            amount: 12000,
            memberName: "نبیل",
            dateTime: "10 نومبر، صبح 10:00",
            note: "",
            createdAtMs: Date.now(),
          },
        ])
      );
    }
  }, {
    permissions: options.permissions ?? PERMISSIONS,
    memberActive: options.memberActive ?? true,
    session: options.session ?? true,
    entry: options.entry ?? false,
  } as SeedOptions);

const navButton = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

const optionsButton = (page: Page) =>
  page.getByRole("button", { name: "آپشنز نیچے کھولیں" });

test("a member without canAddKharcha sees no kharcha add action and a disabled type button", async ({
  page,
}) => {
  await seed(page, { permissions: { ...PERMISSIONS, canAddKharcha: false } });
  await page.goto("/");

  // Ledger is open, but only the tabs this member may see.
  await expect(navButton(page, "جمع")).toBeVisible();

  // Kharcha tab: the card opens, yet no "نیا اندراج" action exists.
  await navButton(page, "خرچ").click();
  await expect(optionsButton(page)).toBeVisible();
  await optionsButton(page).click();
  await expect(page.getByRole("button", { name: "نیا اندراج" })).toHaveCount(0);

  // Jama tab: the allowed action exists, and the modal disables kharcha.
  await navButton(page, "جمع").click();
  await optionsButton(page).click();
  await page.getByRole("button", { name: "نیا اندراج" }).click();

  const kharchaTypeButton = page.getByRole("button", {
    name: "خرچہ (پیسے خرچ ہوئے)",
  });
  const jamaTypeButton = page.getByRole("button", { name: "جمع (پیسے آئے)" });
  await expect(kharchaTypeButton).toBeDisabled();
  await expect(jamaTypeButton).toBeEnabled();
});

test("a read-only member cannot see the kharcha tab, voice, report or add actions", async ({
  page,
}) => {
  await seed(page, {
    permissions: {
      ...PERMISSIONS,
      canViewKharcha: false,
      canAddJama: false,
      canAddKharcha: false,
      canUseVoice: false,
      canDownloadReport: false,
    },
  });
  await page.goto("/");

  await expect(navButton(page, "جمع")).toBeVisible();
  await expect(navButton(page, "بقایا")).toBeVisible();
  await expect(navButton(page, "خرچ")).toHaveCount(0);

  // No action at all means the options menu itself is not rendered.
  await navButton(page, "جمع").click();
  await expect(optionsButton(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "نیا اندراج" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "بول کر لکھیں" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "رپورٹ ڈاؤن لوڈ کریں" })
  ).toHaveCount(0);
});

test("a member without edit or delete permissions gets no edit or delete buttons", async ({
  page,
}) => {
  await seed(page, {
    entry: true,
    permissions: {
      ...PERMISSIONS,
      canEditEntries: false,
      canDeleteEntries: false,
    },
  });
  await page.goto("/");

  await navButton(page, "جمع").click();
  await expect(page.getByText("گھریلو ماہانہ جمع", { exact: true })).toBeVisible();

  await expect(page.getByRole("button", { name: /^ترمیم کریں/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^حذف کریں/ })).toHaveCount(0);
});

test("a revoked member is locked out of the ledger and stays locked after reload", async ({
  page,
}) => {
  await seed(page, { memberActive: false });
  await page.goto("/");

  await expect(
    page.getByText(/ایڈمن نے آپ کی رسائی ختم یا معطل کر دی ہے/)
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "ایپ دوبارہ چلانے کے لیے نیا QR اسکین کریں" })
  ).toBeVisible();

  // No ledger, no tabs and no way back in without a fresh QR code.
  await expect(navButton(page, "جمع")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /ایڈمن \/ مالک ہیں؟/ })
  ).toHaveCount(0);

  await page.reload();
  await expect(
    page.getByText(/ایڈمن نے آپ کی رسائی ختم یا معطل کر دی ہے/)
  ).toBeVisible();
  await expect(navButton(page, "جمع")).toHaveCount(0);
});

test("a deactivated member's invite code cannot open the ledger", async ({
  page,
}) => {
  await seed(page, { memberActive: false, session: false });
  await page.goto("/?mode=member");

  await expect(
    page.getByRole("heading", { name: "صوتی بقیہ میں خوش آمدید" })
  ).toBeVisible();

  await page
    .getByRole("button", { name: /انوائٹ کوڈ لکھ کر درج کریں/ })
    .click();
  await page.getByLabel("QR انوائٹ کوڈ درج کریں").fill(INVITE_CODE);
  await page.getByRole("button", { name: "فعال کریں" }).click();

  await expect(
    page.getByText(/ایڈمن نے آپ کی رسائی معطل کر دی ہے/)
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "صوتی بقیہ میں خوش آمدید" })
  ).toBeVisible();
  await expect(page).toHaveURL(/mode=member/);

  const storedSession = await page.evaluate(() =>
    window.localStorage.getItem("sb_active_member_session_v1")
  );
  expect(storedSession).toBeNull();
});
