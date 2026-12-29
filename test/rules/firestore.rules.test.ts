/**
 * Security rules tests for firestore.rules.
 *
 * Runs against the Firestore emulator: `npm run test:rules` (or `npm test`).
 * Covers every payload from security_spec.md §2 (Dirty Dozen), the positive
 * controls that keep those denials meaningful, and what happens when someone
 * joins with the demo invite code that is committed in src/utils/ledger.ts.
 */
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import { buildGrantClaim } from "../../src/utils/ledger";

const HERE = dirname(fileURLToPath(import.meta.url));
const RULES = readFileSync(resolve(HERE, "../../firestore.rules"), "utf8");
const PROJECT_ID = "demo-sauti-baqaya";
const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const [EMULATOR_HOST, EMULATOR_PORT] = EMULATOR.split(":");

// Family owner (verified Google user) — familyId is always their own uid.
const OWNER_UID = "owner-uid-001";
// A second family, used for cross-tenant attempts.
const OTHER_OWNER_UID = "owner-uid-900";
// Invited member holding an active grant with restricted permissions.
const MEMBER_UID = "member-uid-002";
// Invited member holding an active grant with every permission enabled.
const FULL_MEMBER_UID = "member-full-uid-003";
// View-gated members (canViewBaqi stays true to prove it does not bypass type rules).
const JAMA_ONLY_UID = "member-jama-only-uid-007";
const KHARCHA_ONLY_UID = "member-kharcha-only-uid-008";
// Can edit entries, but cannot add jama or kharcha.
const EDIT_ONLY_UID = "member-edit-only-uid-009";
// No view permissions at all.
const NO_VIEW_UID = "member-no-view-uid-010";
// Balance-only member: canViewBaqi is true but raw entry types are hidden.
const BAQI_ONLY_UID = "member-baqi-only-uid-011";
// Signed in, but their grant was revoked (active: false).
const REVOKED_UID = "member-revoked-uid-004";
// Verified user with no relationship to either family.
const STRANGER_UID = "stranger-uid-005";
// Signed in with an unverified email.
const UNVERIFIED_UID = "unverified-uid-006";
// Active grant whose member document was later deactivated (revoke half-done).
const STALE_UID = "member-stale-uid-012";
// Active grant whose member document was deleted.
const GHOST_UID = "member-ghost-uid-013";

// Same code that src/utils/ledger.ts seeds into /invites for every new family.
const LEAKED_INVITE_CODE = "SB-FAM-4109";
const SECOND_INVITE_CODE = "SB-FAM-9304";
const OTHER_FAMILY_INVITE_CODE = "SB-FAM-7777";

const RESTRICTED_PERMISSIONS = {
  canViewJama: true,
  canViewKharcha: true,
  canViewBaqi: true,
  canAddJama: true,
  canAddKharcha: false,
  canEditEntries: false,
  canDeleteEntries: false,
  canUseVoice: true,
  canDownloadReport: true,
};

const FULL_PERMISSIONS = {
  canViewJama: true,
  canViewKharcha: true,
  canViewBaqi: true,
  canAddJama: true,
  canAddKharcha: true,
  canEditEntries: true,
  canDeleteEntries: true,
  canUseVoice: true,
  canDownloadReport: true,
};

const JAMA_ONLY_PERMISSIONS = {
  ...RESTRICTED_PERMISSIONS,
  canViewJama: true,
  canViewKharcha: false,
  canViewBaqi: true,
};

const KHARCHA_ONLY_PERMISSIONS = {
  ...RESTRICTED_PERMISSIONS,
  canViewJama: false,
  canViewKharcha: true,
  canViewBaqi: true,
};

const EDIT_ONLY_PERMISSIONS = {
  ...FULL_PERMISSIONS,
  canAddJama: false,
  canAddKharcha: false,
};

const NO_VIEW_PERMISSIONS = {
  ...FULL_PERMISSIONS,
  canViewJama: false,
  canViewKharcha: false,
  canViewBaqi: false,
};

const BAQI_ONLY_PERMISSIONS = {
  ...FULL_PERMISSIONS,
  canViewJama: false,
  canViewKharcha: false,
  canViewBaqi: true,
};

const familyDoc = (ownerUid: string) => ({
  ownerUid,
  activeMonthKey: "2026-11",
  activeMonthLabel: "نومبر 2026",
  updatedAt: Timestamp.now(),
});

const entryDoc = (ownerUid: string, overrides: Record<string, unknown> = {}) => ({
  id: "e-jama-001",
  ownerUid,
  type: "jama",
  title: "سعودیہ سے ماہانہ رقم منتقلی",
  amount: 50000,
  memberName: "نبیل",
  dateTime: "20 نومبر، شام 4:15",
  note: "ماہانہ اخراجات کے لیے",
  createdAtMs: 1700496900000,
  createdAt: Timestamp.now(),
  ...overrides,
});

// Entry the owner writes: the app always sends serverTimestamp() for createdAt.
const newEntry = (
  ownerUid: string,
  id: string,
  overrides: Record<string, unknown> = {}
) => ({
  ...entryDoc(ownerUid, { id, ...overrides }),
  createdAt: serverTimestamp(),
});

const memberDoc = (
  ownerUid: string,
  overrides: Record<string, unknown> = {}
) => ({
  id: "mem-walid",
  ownerUid,
  name: "والد صاحب",
  role: "رکن",
  joinedAt: "10 نومبر",
  inviteCode: LEAKED_INVITE_CODE,
  active: true,
  permissions: RESTRICTED_PERMISSIONS,
  createdAt: Timestamp.now(),
  ...overrides,
});

const inviteDoc = (overrides: Record<string, unknown> = {}) => ({
  inviteCode: LEAKED_INVITE_CODE,
  familyId: OWNER_UID,
  ownerUid: OWNER_UID,
  memberId: "mem-walid",
  memberName: "والد صاحب",
  permissions: RESTRICTED_PERMISSIONS,
  active: true,
  createdAt: Timestamp.now(),
  updatedAt: Timestamp.now(),
  ...overrides,
});

const seededGrant = (
  memberUid: string,
  overrides: Record<string, unknown> = {}
) => ({
  memberUid,
  familyId: OWNER_UID,
  ownerUid: OWNER_UID,
  memberId: "mem-walid",
  inviteCode: LEAKED_INVITE_CODE,
  memberName: "والد صاحب",
  permissions: RESTRICTED_PERMISSIONS,
  active: true,
  createdAt: Timestamp.now(),
  updatedAt: Timestamp.now(),
  ...overrides,
});

// What App.tsx handleQrDecoded() writes when a member redeems an invite.
// یہی shared helper ایپ استعمال کرتی ہے، اس لیے payload کبھی الگ نہیں ہو سکتا۔
const claimPayload = (
  memberUid: string,
  overrides: Record<string, unknown> = {}
) => ({
  ...buildGrantClaim(
    {
      familyId: OWNER_UID,
      ownerUid: OWNER_UID,
      memberId: "mem-walid",
      inviteCode: LEAKED_INVITE_CODE,
      memberName: "والد صاحب",
      permissions: RESTRICTED_PERMISSIONS,
    },
    memberUid
  )!,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...overrides,
});

let testEnv: RulesTestEnvironment;

async function seed() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    await setDoc(doc(db, "families", OWNER_UID), familyDoc(OWNER_UID));
    await setDoc(
      doc(db, "families", OTHER_OWNER_UID),
      familyDoc(OTHER_OWNER_UID)
    );

    await setDoc(
      doc(db, "families", OWNER_UID, "entries", "e-jama-001"),
      entryDoc(OWNER_UID)
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "entries", "e-kharcha-001"),
      entryDoc(OWNER_UID, {
        id: "e-kharcha-001",
        type: "kharcha",
        title: "ماہانہ گروسری اور راشن",
        amount: 24500,
      })
    );

    await setDoc(
      doc(db, "families", OWNER_UID, "members", "mem-walid"),
      memberDoc(OWNER_UID)
    );
    // The second invite belongs to a real member: a claim is only valid for an
    // active member document whose current inviteCode is the claimed code.
    await setDoc(
      doc(db, "families", OWNER_UID, "members", "mem-brother-saudi"),
      memberDoc(OWNER_UID, {
        id: "mem-brother-saudi",
        name: "بڑے بھائی (سعودیہ)",
        inviteCode: SECOND_INVITE_CODE,
      })
    );

    // Every granted member needs its own member document: rules now derive
    // access from the member's `active` flag as well as from the grant.
    for (const [memberId, name, code] of [
      ["mem-full", "مکمل اجازت والا رکن", "SB-FAM-MFULL01"],
      ["mem-jama-only", "صرف جمع دیکھنے والا", "SB-FAM-MJAMA01"],
      ["mem-kharcha-only", "صرف خرچ دیکھنے والا", "SB-FAM-MKHAR01"],
      ["mem-edit-only", "صرف ترمیم کرنے والا", "SB-FAM-MEDIT01"],
      ["mem-no-view", "بغیر دیکھنے والا", "SB-FAM-MNOVW01"],
      ["mem-baqi-only", "صرف بقایا دیکھنے والا", "SB-FAM-MBAQI01"],
    ] as const) {
      await setDoc(
        doc(db, "families", OWNER_UID, "members", memberId),
        memberDoc(OWNER_UID, { id: memberId, name, inviteCode: code })
      );
    }

    await setDoc(doc(db, "invites", LEAKED_INVITE_CODE), inviteDoc());
    await setDoc(
      doc(db, "invites", SECOND_INVITE_CODE),
      inviteDoc({
        inviteCode: SECOND_INVITE_CODE,
        memberId: "mem-brother-saudi",
        memberName: "بڑے بھائی (سعودیہ)",
      })
    );
    await setDoc(
      doc(db, "invites", OTHER_FAMILY_INVITE_CODE),
      inviteDoc({
        inviteCode: OTHER_FAMILY_INVITE_CODE,
        familyId: OTHER_OWNER_UID,
        ownerUid: OTHER_OWNER_UID,
        memberId: "mem-other",
        memberName: "دوسرے خاندان کا رکن",
      })
    );

    await setDoc(
      doc(db, "families", OWNER_UID, "grants", MEMBER_UID),
      seededGrant(MEMBER_UID)
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", FULL_MEMBER_UID),
      seededGrant(FULL_MEMBER_UID, {
        memberId: "mem-full",
        memberName: "مکمل اجازت والا رکن",
        permissions: FULL_PERMISSIONS,
      })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", REVOKED_UID),
      seededGrant(REVOKED_UID, { active: false })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", JAMA_ONLY_UID),
      seededGrant(JAMA_ONLY_UID, {
        memberId: "mem-jama-only",
        memberName: "صرف جمع دیکھنے والا",
        permissions: JAMA_ONLY_PERMISSIONS,
      })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", KHARCHA_ONLY_UID),
      seededGrant(KHARCHA_ONLY_UID, {
        memberId: "mem-kharcha-only",
        memberName: "صرف خرچ دیکھنے والا",
        permissions: KHARCHA_ONLY_PERMISSIONS,
      })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", EDIT_ONLY_UID),
      seededGrant(EDIT_ONLY_UID, {
        memberId: "mem-edit-only",
        memberName: "صرف ترمیم کرنے والا",
        permissions: EDIT_ONLY_PERMISSIONS,
      })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", NO_VIEW_UID),
      seededGrant(NO_VIEW_UID, {
        memberId: "mem-no-view",
        memberName: "بغیر دیکھنے والا",
        permissions: NO_VIEW_PERMISSIONS,
      })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", BAQI_ONLY_UID),
      seededGrant(BAQI_ONLY_UID, {
        memberId: "mem-baqi-only",
        memberName: "صرف بقایا دیکھنے والا",
        permissions: BAQI_ONLY_PERMISSIONS,
      })
    );

    // Revocation must be enforced by the rules, not by the app finishing a
    // second write: an inactive member document and a deleted member document
    // both neutralize an otherwise active grant.
    await setDoc(
      doc(db, "families", OWNER_UID, "members", "mem-stale"),
      memberDoc(OWNER_UID, {
        id: "mem-stale",
        name: "معطل رکن",
        active: false,
        inviteCode: "SB-FAM-MSTALE1",
      })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", STALE_UID),
      seededGrant(STALE_UID, { memberId: "mem-stale" })
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "grants", GHOST_UID),
      seededGrant(GHOST_UID, { memberId: "mem-ghost" })
    );

    // One archive and one audit record so view-gating reads can be tested.
    await setDoc(
      doc(db, "families", OWNER_UID, "archives", "2026-10-seed"),
      {
        id: "2026-10-seed",
        ownerUid: OWNER_UID,
        monthKey: "2026-10",
        monthLabel: "اکتوبر 2026",
        totalJama: 0,
        totalKharcha: 0,
        closingBaqi: 0,
        entriesCount: 0,
        entries: [],
        archivedAtMs: 1700000000000,
        archivedDateText: "2026-10-31",
        createdAt: Timestamp.now(),
      }
    );
    await setDoc(
      doc(db, "families", OWNER_UID, "audit", "a-seed"),
      {
        action: "entry.create",
        actor: OWNER_UID,
        target: "e-jama-001",
        details: "seed",
        clientTimestamp: 1700000000000,
        createdAt: Timestamp.now(),
      }
    );
  });
}

// Every rule requires a verified Google token, so the contexts must carry one.
const verified = (uid: string) => ({
  email: `${uid}@sauti.test`,
  email_verified: true,
});

const authed = (uid: string) =>
  testEnv.authenticatedContext(uid, verified(uid));

const unverifiedDb = () =>
  testEnv
    .authenticatedContext(UNVERIFIED_UID, {
      email: "unverified@sauti.test",
      email_verified: false,
    })
    .firestore();

const ownerDb = () => authed(OWNER_UID).firestore();
const memberDb = () => authed(MEMBER_UID).firestore();
const fullMemberDb = () => authed(FULL_MEMBER_UID).firestore();
const jamaOnlyDb = () => authed(JAMA_ONLY_UID).firestore();
const kharchaOnlyDb = () => authed(KHARCHA_ONLY_UID).firestore();
const editOnlyDb = () => authed(EDIT_ONLY_UID).firestore();
const noViewDb = () => authed(NO_VIEW_UID).firestore();
const baqiOnlyDb = () => authed(BAQI_ONLY_UID).firestore();
const revokedDb = () => authed(REVOKED_UID).firestore();
const strangerDb = () => authed(STRANGER_UID).firestore();

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: RULES,
      host: EMULATOR_HOST,
      port: Number(EMULATOR_PORT),
    },
  });
  await seed();
});

beforeEach(async () => {
  if (!testEnv) return;
  await testEnv.clearFirestore();
  await seed();
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

describe("positive controls (so the denials below are meaningful)", () => {
  test("owner can create and list their own entries", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "families", OWNER_UID, "entries", "e-new-001"), {
        ...newEntry(OWNER_UID, "e-new-001"),
      })
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "entries"),
          where("ownerUid", "==", OWNER_UID)
        )
      )
    );
  });

  test("first sign-in queries work before families/{uid} exists", async () => {
    // A brand-new account has no family document yet; the app probes these
    // collections before creating it, so reads must not depend on the parent.
    const db = strangerDb();
    await assertSucceeds(
      getDocs(
        query(
          collection(db, "families", STRANGER_UID, "archives"),
          where("ownerUid", "==", STRANGER_UID)
        )
      )
    );
    await assertSucceeds(
      getDocs(collection(db, "families", STRANGER_UID, "audit"))
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(db, "families", STRANGER_UID, "entries"),
          where("ownerUid", "==", STRANGER_UID)
        )
      )
    );
  });

  test("guest upload: parent family doc must exist before its batched subcollection writes", async () => {
    // Regression guard for the guest-ledger migration: Firestore evaluates
    // rules against the pre-batch state, so creating families/{id} together
    // with its invites in ONE batch fails (isParentFamilyOwner sees no parent).
    const BATCH_OWNER = "owner-batch-uid-012";
    const db = authed(BATCH_OWNER).firestore();
    const inviteCode = "SB-FAM-BATCH01";
    const familyData = {
      ownerUid: BATCH_OWNER,
      activeMonthKey: "2026-12",
      activeMonthLabel: "دسمبر 2026",
      updatedAt: serverTimestamp(),
    };
    const inviteData = {
      inviteCode,
      familyId: BATCH_OWNER,
      ownerUid: BATCH_OWNER,
      memberId: "mem-batch",
      memberName: "نیا رکن",
      permissions: { ...RESTRICTED_PERMISSIONS },
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const sameBatch = writeBatch(db);
    sameBatch.set(doc(db, "families", BATCH_OWNER), familyData);
    sameBatch.set(doc(db, "invites", inviteCode), inviteData);
    await assertFails(sameBatch.commit());

    // Parent first, then the subcollection write in its own batch: succeeds.
    await assertSucceeds(setDoc(doc(db, "families", BATCH_OWNER), familyData));
    const afterParent = writeBatch(db);
    afterParent.set(doc(db, "invites", inviteCode), inviteData);
    await assertSucceeds(afterParent.commit());
  });

  test("member with an active grant can read the family entries", async () => {
    const db = memberDb();
    await assertSucceeds(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    // Grant list queries must be scoped to the entry type being viewed
    // (Firestore list rules evaluate the query's constrained fields).
    await assertSucceeds(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "entries"),
          where("ownerUid", "==", OWNER_UID),
          where("type", "==", "jama")
        )
      )
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "entries"),
          where("ownerUid", "==", OWNER_UID),
          where("type", "==", "kharcha")
        )
      )
    );
  });

  test("member with canAddJama can add a jama entry", async () => {
    const db = memberDb();
    await assertSucceeds(
      setDoc(doc(db, "families", OWNER_UID, "entries", "e-member-jama"), {
        ...newEntry(OWNER_UID, "e-member-jama", { memberName: "والد صاحب" }),
      })
    );
  });

  test("member with canDeleteEntries can delete an entry", async () => {
    const db = fullMemberDb();
    await assertSucceeds(
      deleteDoc(doc(db, "families", OWNER_UID, "entries", "e-kharcha-001"))
    );
  });

  test("owner can edit an entry", async () => {
    const db = ownerDb();
    await assertSucceeds(
      updateDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"), {
        title: "ترمیم شدہ عنوان",
        amount: 51000,
      })
    );
  });

  test("member with canEditEntries can edit an entry", async () => {
    const db = fullMemberDb();
    await assertSucceeds(
      updateDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"), {
        title: "ترمیم شدہ عنوان",
      })
    );
  });

  test("an entry edit cannot rewrite immutable or foreign fields", async () => {
    const db = ownerDb();
    const entry = doc(db, "families", OWNER_UID, "entries", "e-jama-001");
    await assertFails(updateDoc(entry, { ownerUid: OTHER_OWNER_UID }));
    await assertFails(updateDoc(entry, { createdAtMs: 1 }));
    await assertFails(updateDoc(entry, { id: "e-other" }));
    await assertFails(updateDoc(entry, { isAdmin: true }));
  });

  test("owner can update a member's permissions", async () => {
    const db = ownerDb();
    await assertSucceeds(
      updateDoc(doc(db, "families", OWNER_UID, "members", "mem-walid"), {
        permissions: FULL_PERMISSIONS,
      })
    );
  });

  test("owner can rotate a member's invite code (leak rotation)", async () => {
    const db = ownerDb();
    const rotated = "SB-FAM-ROTATED01";
    await assertSucceeds(
      setDoc(doc(db, "invites", rotated), {
        ...inviteDoc({ inviteCode: rotated }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(db, "families", OWNER_UID, "members", "mem-walid"), {
        inviteCode: rotated,
      })
    );
    // Once the shipped demo invite is gone, its code no longer opens the family.
    await assertSucceeds(deleteDoc(doc(db, "invites", LEAKED_INVITE_CODE)));
    await assertFails(
      setDoc(
        doc(strangerDb(), "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-walid",
          inviteCode: LEAKED_INVITE_CODE,
        })
      )
    );
  });

  test("a leaked invite that could only be deactivated is already unusable", async () => {
    // Rotation deactivates before deleting, so a failed delete must not leave a
    // redeemable code behind.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), "invites", LEAKED_INVITE_CODE), {
        active: false,
      });
    });

    await assertFails(
      setDoc(
        doc(strangerDb(), "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-walid",
          inviteCode: LEAKED_INVITE_CODE,
        })
      )
    );
  });

  test("a rotated invite keeps the member's QR usable", async () => {
    const owner = ownerDb();
    const rotated = "SB-FAM-NEWCODE1";
    await assertSucceeds(
      setDoc(doc(owner, "invites", rotated), {
        ...inviteDoc({ inviteCode: rotated }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(owner, "families", OWNER_UID, "members", "mem-walid"), {
        inviteCode: rotated,
      })
    );

    await assertSucceeds(
      setDoc(
        doc(strangerDb(), "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-walid",
          inviteCode: rotated,
        })
      )
    );
  });
});

describe("security_spec.md — Dirty Dozen payloads must be denied", () => {
  test("1. unauthenticated write to /families/{uid}/entries/{id}", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-anon"),
        newEntry(OWNER_UID, "e-anon")
      )
    );
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
  });

  test("2. unverified email write to /families/{uid}", async () => {
    const db = unverifiedDb();
    await assertFails(
      setDoc(doc(db, "families", UNVERIFIED_UID), familyDoc(UNVERIFIED_UID))
    );
    await assertFails(getDoc(doc(db, "families", OWNER_UID)));
  });

  test("3. cross-tenant list on /invites (enumeration)", async () => {
    const db = strangerDb();
    await assertFails(getDocs(collection(db, "invites")));
    // …while an exact-code get is the only supported lookup.
    await assertSucceeds(getDoc(doc(db, "invites", LEAKED_INVITE_CODE)));
  });

  test("4. privilege escalation: claim a grant with more rights than the invite", async () => {
    const db = strangerDb();
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-brother-saudi",
          inviteCode: SECOND_INVITE_CODE,
          permissions: { ...RESTRICTED_PERMISSIONS, canDeleteEntries: true },
        })
      )
    );
    // The same claim with the invite's real permissions is the allowed path.
    await assertSucceeds(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-brother-saudi",
          inviteCode: SECOND_INVITE_CODE,
        })
      )
    );
  });

  test("5. revoked member cannot read or write family entries", async () => {
    const db = revokedDb();
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-revoked"),
        newEntry(OWNER_UID, "e-revoked")
      )
    );
    await assertFails(
      deleteDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    // A deactivated grant also exposes nothing of the family document.
    await assertFails(getDoc(doc(db, "families", OWNER_UID)));
  });

  test("6. member without canAddKharcha cannot create a kharcha entry", async () => {
    const db = memberDb();
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-member-kharcha"),
        newEntry(OWNER_UID, "e-member-kharcha", {
          type: "kharcha",
          title: "بجلی کا بل",
        })
      )
    );
  });

  test("7. member without canEditEntries cannot update an entry", async () => {
    const db = memberDb();
    await assertFails(
      updateDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"), {
        amount: 1,
      })
    );
  });

  test("8. member without canDeleteEntries cannot delete an entry", async () => {
    const db = memberDb();
    await assertFails(
      deleteDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
  });

  test("9. shadow field injection (isAdmin / extra keys)", async () => {
    const owner = ownerDb();
    await assertFails(
      setDoc(doc(owner, "families", OWNER_UID, "entries", "e-shadow"), {
        ...newEntry(OWNER_UID, "e-shadow"),
        isAdmin: true,
      })
    );

    const stranger = strangerDb();
    await assertFails(
      setDoc(doc(stranger, "families", OWNER_UID, "grants", STRANGER_UID), {
        ...claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-brother-saudi",
          inviteCode: SECOND_INVITE_CODE,
        }),
        isAdmin: true,
      })
    );
  });

  test("10. oversized title and non-positive amount", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-long"),
        newEntry(OWNER_UID, "e-long", { title: "x".repeat(141) })
      )
    );
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-zero"),
        newEntry(OWNER_UID, "e-zero", { amount: 0 })
      )
    );
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-neg"),
        newEntry(OWNER_UID, "e-neg", { amount: -500 })
      )
    );
  });

  test("11. client-forged createdAt instead of request.time", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "families", OWNER_UID, "entries", "e-forged"), {
        ...entryDoc(OWNER_UID, { id: "e-forged" }),
        createdAt: Timestamp.fromMillis(Date.now() - 86400000),
      })
    );
  });

  test("12. path ID poisoning", async () => {
    const db = ownerDb();
    const longId = "e".repeat(129);
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", longId),
        newEntry(OWNER_UID, longId)
      )
    );
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "bad id!"),
        newEntry(OWNER_UID, "bad id!")
      )
    );
    await assertFails(getDoc(doc(db, "families", "bad id!", "entries", "e-1")));
    // id field must match the document id it is stored under.
    await assertFails(
      setDoc(doc(db, "families", OWNER_UID, "entries", "e-mismatch"), {
        ...newEntry(OWNER_UID, "e-mismatch"),
        id: "different-id",
      })
    );
  });
});

describe("monthly archive create — the feature firestore.rules line 204 previously blocked", () => {
  test("owner can create a well-formed monthly archive", async () => {
    const db = ownerDb();
    const now = Date.now();
    const archiveId = `2026-11-${now}`;
    await assertSucceeds(
      setDoc(
        doc(db, "families", OWNER_UID, "archives", archiveId),
        {
          id: archiveId,
          ownerUid: OWNER_UID,
          monthKey: "2026-11",
          monthLabel: "نومبر 2026",
          totalJama: 50000,
          totalKharcha: 24500,
          closingBaqi: 25500,
          entriesCount: 2,
          entries: [
            {
              id: "e-jama-001",
              type: "jama",
              title: "سعودیہ سے ماہانہ رقم منتقلی",
              amount: 50000,
              memberName: "نبیل",
              dateTime: "20 نومبر، شام 4:15",
              createdAtMs: 1700496900000,
            },
            {
              id: "e-kharcha-001",
              type: "kharcha",
              title: "ماہانہ گروسری اور راشن",
              amount: 24500,
              memberName: "نبیل",
              dateTime: "21 نومبر، صبح 9:00",
              createdAtMs: 1700583600000,
            },
          ],
          archivedAtMs: now,
          archivedDateText: "2026-11-30",
          createdAt: serverTimestamp(),
        }
      )
    );
  });

  test("owner cannot create an archive whose entriesCount disagrees with entries.size()", async () => {
    const db = ownerDb();
    const now = Date.now();
    const archiveId = `bad-${now}`;
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "archives", archiveId),
        {
          id: archiveId,
          ownerUid: OWNER_UID,
          monthKey: "2026-11",
          monthLabel: "نومبر 2026",
          totalJama: 50000,
          totalKharcha: 24500,
          closingBaqi: 25500,
          entriesCount: 3,
          entries: [
            {
              id: "e-jama-001",
              type: "jama",
              title: "سعودیہ سے ماہانہ رقم منتقلی",
              amount: 50000,
              memberName: "نبیل",
              dateTime: "20 نومبر، شام 4:15",
              createdAtMs: 1700496900000,
            },
            {
              id: "e-kharcha-001",
              type: "kharcha",
              title: "ماہانہ گروسری اور راشن",
              amount: 24500,
              memberName: "نبیل",
              dateTime: "21 نومبر، صبح 9:00",
              createdAtMs: 1700583600000,
            },
          ],
          archivedAtMs: now,
          archivedDateText: "2026-11-30",
          createdAt: serverTimestamp(),
        }
      )
    );
  });

  test("a non-owner cannot create an archive for someone else's family", async () => {
    const db = strangerDb();
    const now = Date.now();
    const archiveId = `stranger-${now}`;
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "archives", archiveId),
        {
          id: archiveId,
          ownerUid: OWNER_UID,
          monthKey: "2026-11",
          monthLabel: "نومبر 2026",
          totalJama: 0,
          totalKharcha: 0,
          closingBaqi: 0,
          entriesCount: 0,
          entries: [],
          archivedAtMs: now,
          archivedDateText: "2026-11-30",
          createdAt: serverTimestamp(),
        }
      )
    );
  });
});

describe("leaked demo invite code (SB-FAM-**** from src/utils/ledger.ts)", () => {
  test("a leaked code is a get-by-exact-code lookup and nothing else", async () => {
    const db = strangerDb();
    await assertSucceeds(getDoc(doc(db, "invites", LEAKED_INVITE_CODE)));
    // No scraping: knowing one code must not reveal the rest.
    await assertFails(getDocs(collection(db, "invites")));
    await assertFails(
      getDocs(
        query(collection(db, "invites"), where("familyId", "==", OWNER_UID))
      )
    );
  });

  test("an unverified user cannot redeem a leaked code", async () => {
    const db = unverifiedDb();
    await assertFails(getDoc(doc(db, "invites", LEAKED_INVITE_CODE)));
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", UNVERIFIED_UID),
        claimPayload(UNVERIFIED_UID, {
          memberUid: UNVERIFIED_UID,
          memberId: "mem-brother-saudi",
          inviteCode: SECOND_INVITE_CODE,
        })
      )
    );
  });

  test("a revoked (deleted or deactivated) invite cannot be redeemed", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await updateDoc(doc(db, "invites", SECOND_INVITE_CODE), {
        active: false,
      });
      await deleteDoc(doc(db, "invites", LEAKED_INVITE_CODE));
    });

    const db = strangerDb();
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-brother-saudi",
          inviteCode: SECOND_INVITE_CODE,
        })
      )
    );
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", MEMBER_UID),
        claimPayload(MEMBER_UID, {
          memberUid: MEMBER_UID,
          memberId: "mem-walid",
          inviteCode: LEAKED_INVITE_CODE,
        })
      )
    );
  });

  test("a valid code cannot be replayed against another family, member, or owner", async () => {
    const db = strangerDb();
    // Wrong family: OTHER_FAMILY_INVITE_CODE belongs to OTHER_OWNER_UID.
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-other",
          inviteCode: OTHER_FAMILY_INVITE_CODE,
          familyId: OWNER_UID,
          ownerUid: OTHER_OWNER_UID,
        })
      )
    );
    // Right invite, invented memberId.
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-invented",
          inviteCode: SECOND_INVITE_CODE,
        })
      )
    );
    // Grant issued for somebody else's uid.
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", "other-uid-777"),
        claimPayload("other-uid-777", {
          memberUid: "other-uid-777",
          memberId: "mem-brother-saudi",
          inviteCode: SECOND_INVITE_CODE,
        })
      )
    );
    // Cross-tenant read after all of the above.
    await assertFails(getDoc(doc(db, "families", OWNER_UID)));
  });

  test("redeeming a leaked code grants exactly the invite's permissions — no more", async () => {
    const db = strangerDb();
    await assertSucceeds(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-brother-saudi",
          inviteCode: SECOND_INVITE_CODE,
        })
      )
    );

    // Joined as a restricted member: read yes, add jama yes, no kharcha/edit/delete.
    await assertSucceeds(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    await assertSucceeds(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-joined-jama"),
        newEntry(OWNER_UID, "e-joined-jama", { memberName: "بڑے بھائی (سعودیہ)" })
      )
    );
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "entries", "e-joined-kharcha"),
        newEntry(OWNER_UID, "e-joined-kharcha", { type: "kharcha" })
      )
    );
    await assertFails(
      deleteDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    // Nobody can widen their own grant afterwards.
    await assertFails(
      updateDoc(doc(db, "families", OWNER_UID, "grants", STRANGER_UID), {
        permissions: FULL_PERMISSIONS,
        updatedAt: serverTimestamp(),
      })
    );
    // Nor can they mint a grant with an invite code that does not exist.
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", "stranger-uid-777"),
        claimPayload("stranger-uid-777", {
          memberUid: "stranger-uid-777",
          memberId: "mem-brother-saudi",
          inviteCode: "SB-FAM-0000",
        })
      )
    );
  });

  test("a shipped demo code that was never issued cannot be redeemed", async () => {
    // SB-FAM-5520 ships in src/utils/ledger.ts, but the app now seeds a random
    // code per family instead of provisioning the demo one.
    const shippedCode = "SB-FAM-5520";
    const db = strangerDb();
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", STRANGER_UID),
        claimPayload(STRANGER_UID, {
          memberUid: STRANGER_UID,
          memberId: "mem-brother-small",
          inviteCode: shippedCode,
        })
      )
    );
  });
});

describe("append-only audit log (families/{id}/audit)", () => {
  const auditPayload = (
    actor: string,
    overrides: Record<string, unknown> = {}
  ) => ({
    action: "entry.create",
    actor,
    target: "e-new-001",
    details: "راشن",
    clientTimestamp: 1700000000000,
    createdAt: serverTimestamp(),
    ...overrides,
  });

  test("owner can append and read audit records", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(
        doc(db, "families", OWNER_UID, "audit", "a1"),
        auditPayload(OWNER_UID)
      )
    );
    await assertSucceeds(
      getDocs(collection(db, "families", OWNER_UID, "audit"))
    );
  });

  test("member with an active grant can append an audit record", async () => {
    await assertSucceeds(
      setDoc(
        doc(fullMemberDb(), "families", OWNER_UID, "audit", "a2"),
        auditPayload(FULL_MEMBER_UID)
      )
    );
  });

  test("the blocked rollover audit action is allowed", async () => {
    await assertSucceeds(
      setDoc(
        doc(ownerDb(), "families", OWNER_UID, "audit", "a11"),
        auditPayload(OWNER_UID, { action: "archive.rollover.blocked" })
      )
    );
  });

  test("audit records cannot be updated or deleted", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(
        doc(db, "families", OWNER_UID, "audit", "a3"),
        auditPayload(OWNER_UID)
      )
    );
    await assertFails(
      updateDoc(doc(db, "families", OWNER_UID, "audit", "a3"), {
        details: "بدلا ہوا",
      })
    );
    await assertFails(
      deleteDoc(doc(db, "families", OWNER_UID, "audit", "a3"))
    );
  });

  test("client time instead of server time is rejected", async () => {
    await assertFails(
      setDoc(
        doc(ownerDb(), "families", OWNER_UID, "audit", "a4"),
        auditPayload(OWNER_UID, {
          createdAt: Timestamp.fromDate(new Date(1700000000000)),
        })
      )
    );
  });

  test("unknown action and extra fields are rejected", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "audit", "a5"),
        auditPayload(OWNER_UID, { action: "entry.hack" })
      )
    );
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "audit", "a6"),
        auditPayload(OWNER_UID, { extra: true })
      )
    );
  });

  test("actor must be the signed-in uid, not another member's name", async () => {
    // Owner tries to write an audit record in a member's name.
    await assertFails(
      setDoc(
        doc(ownerDb(), "families", OWNER_UID, "audit", "a9"),
        auditPayload(FULL_MEMBER_UID)
      )
    );
    // A member tries to write in the owner's name.
    await assertFails(
      setDoc(
        doc(fullMemberDb(), "families", OWNER_UID, "audit", "a10"),
        auditPayload(OWNER_UID)
      )
    );
  });

  test("voice/agent audit entries are owner-only (no member spam)", async () => {
    await assertSucceeds(
      setDoc(
        doc(ownerDb(), "families", OWNER_UID, "audit", "a-agent-owner"),
        auditPayload(OWNER_UID, { action: "agent.preview" })
      )
    );
    await assertFails(
      setDoc(
        doc(fullMemberDb(), "families", OWNER_UID, "audit", "a-agent-member"),
        auditPayload(FULL_MEMBER_UID, { action: "agent.preview" })
      )
    );
    await assertFails(
      setDoc(
        doc(noViewDb(), "families", OWNER_UID, "audit", "a-agent-readonly"),
        auditPayload(NO_VIEW_UID, { action: "agent.confirm" })
      )
    );
  });

  test("stranger and unverified users cannot append", async () => {
    await assertFails(
      setDoc(
        doc(strangerDb(), "families", OWNER_UID, "audit", "a7"),
        auditPayload(STRANGER_UID)
      )
    );
    await assertFails(
      setDoc(
        doc(unverifiedDb(), "families", OWNER_UID, "audit", "a8"),
        auditPayload(UNVERIFIED_UID)
      )
    );
  });
});

describe("P0-4 hardening — view permissions, type changes and rate limits", () => {
  test("canViewJama member reads jama entries and gets denied kharcha entries", async () => {
    const db = jamaOnlyDb();
    const entries = collection(db, "families", OWNER_UID, "entries");
    await assertSucceeds(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-kharcha-001"))
    );
    await assertSucceeds(
      getDocs(
        query(
          entries,
          where("ownerUid", "==", OWNER_UID),
          where("type", "==", "jama")
        )
      )
    );
    await assertFails(
      getDocs(
        query(
          entries,
          where("ownerUid", "==", OWNER_UID),
          where("type", "==", "kharcha")
        )
      )
    );
    // An unfiltered list cannot bypass the per-type view rule.
    await assertFails(
      getDocs(query(entries, where("ownerUid", "==", OWNER_UID)))
    );
  });

  test("canViewKharcha member reads kharcha entries and gets denied jama entries", async () => {
    const db = kharchaOnlyDb();
    const entries = collection(db, "families", OWNER_UID, "entries");
    await assertSucceeds(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-kharcha-001"))
    );
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    await assertSucceeds(
      getDocs(
        query(
          entries,
          where("ownerUid", "==", OWNER_UID),
          where("type", "==", "kharcha")
        )
      )
    );
    await assertFails(
      getDocs(
        query(
          entries,
          where("ownerUid", "==", OWNER_UID),
          where("type", "==", "jama")
        )
      )
    );
  });

  test("canEditEntries without add permission cannot change an entry's type", async () => {
    const db = editOnlyDb();
    const jamaRef = doc(db, "families", OWNER_UID, "entries", "e-jama-001");
    const kharchaRef = doc(
      db,
      "families",
      OWNER_UID,
      "entries",
      "e-kharcha-001"
    );

    // A normal edit is still allowed.
    await assertSucceeds(updateDoc(jamaRef, { title: "ترمیم شدہ عنوان" }));
    // Type changes require the matching add permission.
    await assertFails(updateDoc(jamaRef, { type: "kharcha" }));
    await assertFails(
      updateDoc(jamaRef, { type: "kharcha", title: "تبدیل شدہ" })
    );
    await assertFails(updateDoc(kharchaRef, { type: "jama" }));
  });

  test("member with matching add permission can change type and createdAt stays unchanged", async () => {
    const db = fullMemberDb();
    const ref = doc(db, "families", OWNER_UID, "entries", "e-jama-001");
    const before = await getDoc(ref);
    const beforeMs = (before.data()?.createdAt as Timestamp).toMillis();

    await assertSucceeds(
      updateDoc(ref, { type: "kharcha", title: "تبدیل شدہ اندراج" })
    );
    const after = await getDoc(ref);
    assert.equal(after.data()?.type, "kharcha");
    assert.equal((after.data()?.createdAt as Timestamp).toMillis(), beforeMs);

    // Resending or forging createdAt is still rejected on update.
    await assertFails(updateDoc(ref, { createdAt: Timestamp.now() }));
  });

  test("authorized owner update succeeds and keeps createdAt unchanged", async () => {
    const db = ownerDb();
    const ref = doc(db, "families", OWNER_UID, "entries", "e-jama-001");
    const before = await getDoc(ref);
    const beforeMs = (before.data()?.createdAt as Timestamp).toMillis();

    await assertSucceeds(updateDoc(ref, { title: "مالک کی ترمیم" }));
    const after = await getDoc(ref);
    assert.equal(after.data()?.title, "مالک کی ترمیم");
    assert.equal((after.data()?.createdAt as Timestamp).toMillis(), beforeMs);
  });

  test("rate_limits rejects non-server and numeric timestamps, accepts server timestamps", async () => {
    const db = memberDb();
    const ref = doc(db, "rate_limits", MEMBER_UID);

    await assertFails(
      setDoc(ref, {
        lastRequest: Timestamp.fromMillis(Date.now() - 60000),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(ref, {
        lastRequest: 1700000000000,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(ref, {
        lastRequest: serverTimestamp(),
        updatedAt: Timestamp.fromMillis(Date.now() - 60000),
      })
    );
    await assertSucceeds(
      setDoc(ref, {
        lastRequest: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  test("rate-limited invite lookup is denied within one second, then works again", async () => {
    const db = memberDb();
    const ref = doc(db, "rate_limits", MEMBER_UID);
    await assertSucceeds(
      setDoc(ref, {
        lastRequest: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // Immediate second lookup is blocked by isRateLimited().
    await assertFails(getDoc(doc(db, "invites", LEAKED_INVITE_CODE)));
    // The client cannot rewrite the stamp inside the window to bypass it.
    await assertFails(
      updateDoc(ref, {
        lastRequest: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await new Promise((resolve) => setTimeout(resolve, 1100));
    // Use a fresh client: the Firestore JS SDK keeps an earlier
    // permission-denied read cached for that document instance.
    const freshDb = memberDb();
    await assertSucceeds(
      getDoc(doc(freshDb, "invites", LEAKED_INVITE_CODE))
    );
  });

  test("member without view permissions cannot read entries, archives or audit", async () => {
    const db = noViewDb();
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-kharcha-001"))
    );
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "archives", "2026-10-seed"))
    );
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "audit", "a-seed"))
    );
  });

  test("member with both view permissions can read archives but never the cloud audit", async () => {
    const db = memberDb();
    await assertSucceeds(
      getDoc(doc(db, "families", OWNER_UID, "archives", "2026-10-seed"))
    );
    // Cloud audit holds entry titles and member names, so it is owner-only.
    await assertFails(getDoc(doc(db, "families", OWNER_UID, "audit", "a-seed")));
    await assertFails(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "audit"),
          where("actor", "==", OWNER_UID)
        )
      )
    );
  });

  test("a jama-only member cannot read archives that embed kharcha entries", async () => {
    const db = jamaOnlyDb();
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "archives", "2026-10-seed"))
    );
    await assertFails(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "archives"),
          where("ownerUid", "==", OWNER_UID)
        )
      )
    );
  });

  test("a member can read only its own member document (no inviteCode leaks)", async () => {
    const db = memberDb();
    await assertSucceeds(
      getDoc(doc(db, "families", OWNER_UID, "members", "mem-walid"))
    );
    await assertFails(
      getDoc(
        doc(db, "families", OWNER_UID, "members", "mem-brother-saudi")
      )
    );
    await assertFails(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "members"),
          where("ownerUid", "==", OWNER_UID)
        )
      )
    );
  });

  test("a claim is rejected when the member is inactive or the code was rotated", async () => {
    const claimerUid = "member-rotate-uid-020";
    const claim = (code: string) => ({
      ...buildGrantClaim(
        {
          familyId: OWNER_UID,
          ownerUid: OWNER_UID,
          memberId: "mem-walid",
          inviteCode: code,
          memberName: "والد صاحب",
          permissions: RESTRICTED_PERMISSIONS,
        },
        claimerUid
      )!,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Inactive member doc: the invite is still active, the claim must still fail.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await updateDoc(
        doc(adminDb, "families", OWNER_UID, "members", "mem-walid"),
        { active: false }
      );
    });
    await assertFails(
      setDoc(
        doc(
          authed(claimerUid).firestore(),
          "families",
          OWNER_UID,
          "grants",
          claimerUid
        ),
        claim(LEAKED_INVITE_CODE)
      )
    );

    // Active again, but the member's current code is different from the stale
    // invite code that leaked.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await updateDoc(
        doc(adminDb, "families", OWNER_UID, "members", "mem-walid"),
        { active: true, inviteCode: SECOND_INVITE_CODE }
      );
    });
    await assertFails(
      setDoc(
        doc(
          authed(claimerUid).firestore(),
          "families",
          OWNER_UID,
          "grants",
          claimerUid
        ),
        claim(LEAKED_INVITE_CODE)
      )
    );
  });

  test("an inactive member cannot re-claim its own grant from the old invite", async () => {
    // Revoking deactivates the grant; the member then deletes it and tries to
    // rebuild access from the invite that is still active.
    const db = revokedDb();
    await assertSucceeds(
      deleteDoc(doc(db, "families", OWNER_UID, "grants", REVOKED_UID))
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await updateDoc(
        doc(adminDb, "families", OWNER_UID, "members", "mem-walid"),
        { active: false }
      );
    });
    await assertFails(
      setDoc(
        doc(db, "families", OWNER_UID, "grants", REVOKED_UID),
        {
          ...buildGrantClaim(
            {
              familyId: OWNER_UID,
              ownerUid: OWNER_UID,
              memberId: "mem-walid",
              inviteCode: LEAKED_INVITE_CODE,
              memberName: "والد صاحب",
              permissions: RESTRICTED_PERMISSIONS,
            },
            REVOKED_UID
          )!,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      )
    );
  });

  test("a member can append only its own entry actions to the audit log", async () => {
    const db = memberDb();
    await assertSucceeds(
      setDoc(doc(db, "families", OWNER_UID, "audit", "m-entry-1"), {
        action: "entry.create",
        actor: MEMBER_UID,
        target: "e-jama-001",
        clientTimestamp: Date.now(),
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(db, "families", OWNER_UID, "audit", "m-forged-1"), {
        action: "member.update-permissions",
        actor: MEMBER_UID,
        target: "mem-walid",
        details: "forged",
        clientTimestamp: Date.now(),
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(db, "families", OWNER_UID, "audit", "m-forged-2"), {
        action: "backup.import",
        actor: MEMBER_UID,
        clientTimestamp: Date.now(),
        createdAt: serverTimestamp(),
      })
    );
  });

  test("baqi-only member cannot read archives or audit", async () => {
    const db = baqiOnlyDb();
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "archives", "2026-10-seed"))
    );
    await assertFails(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "archives"),
          where("ownerUid", "==", OWNER_UID)
        )
      )
    );
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "audit", "a-seed"))
    );
  });
});

describe("P0-5 revocation and family metadata hardening", () => {
  test("an inactive member document blocks an otherwise active grant", async () => {
    const db = authed(STALE_UID).firestore();
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    await assertFails(
      getDocs(
        query(
          collection(db, "families", OWNER_UID, "entries"),
          where("ownerUid", "==", OWNER_UID)
        )
      )
    );
    await assertFails(getDoc(doc(db, "families", OWNER_UID)));
  });

  test("a grant whose member document is gone grants nothing", async () => {
    const db = authed(GHOST_UID).firestore();
    await assertFails(
      getDoc(doc(db, "families", OWNER_UID, "entries", "e-jama-001"))
    );
    await assertFails(getDoc(doc(db, "families", OWNER_UID)));
  });

  test("owner can update only the allowed family metadata fields", async () => {
    const db = ownerDb();
    await assertSucceeds(
      updateDoc(doc(db, "families", OWNER_UID), {
        activeMonthKey: "2026-12",
        activeMonthLabel: "دسمبر 2026",
        monthlyBudget: 50000,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(db, "families", OWNER_UID), {
        ownerUid: MEMBER_UID,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(db, "families", OWNER_UID), {
        activeMonthKey: "2026-12",
        activeMonthLabel: "دسمبر 2026",
        extraKey: true,
        updatedAt: serverTimestamp(),
      })
    );
  });

  test("only the owner can delete an archived month", async () => {
    await assertSucceeds(
      deleteDoc(
        doc(ownerDb(), "families", OWNER_UID, "archives", "2026-10-seed")
      )
    );
    await assertSucceeds(
      setDoc(doc(ownerDb(), "families", OWNER_UID, "archives", "2026-10-seed"), {
        id: "2026-10-seed",
        ownerUid: OWNER_UID,
        monthKey: "2026-10",
        monthLabel: "اکتوبر 2026",
        totalJama: 0,
        totalKharcha: 0,
        closingBaqi: 0,
        entriesCount: 0,
        entries: [],
        archivedAtMs: 1700000000000,
        archivedDateText: "2026-10-31",
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      deleteDoc(
        doc(memberDb(), "families", OWNER_UID, "archives", "2026-10-seed")
      )
    );
  });
});
