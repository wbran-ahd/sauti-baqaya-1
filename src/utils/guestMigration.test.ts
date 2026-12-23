import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGuestMigrationPayloads,
  hasGuestLedgerData,
  type GuestLedgerSnapshot,
} from "./guestMigration";
import type { FamilyMember, LedgerEntry } from "./ledger";

const FAMILY_ID = "owner-uid-123";

function entry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: "e-1",
    type: "jama",
    title: "تنخواہ",
    amount: 50000,
    memberName: "والد صاحب",
    dateTime: "1 دسمبر 2026، 9:00 AM",
    createdAtMs: 1_700_000_000_000,
    ...overrides,
  } as LedgerEntry;
}

function member(overrides: Partial<FamilyMember> = {}): FamilyMember {
  return {
    id: "mem-1",
    name: "والد صاحب",
    role: "رکن",
    joinedAt: "1 دسمبر 2026",
    inviteCode: "SB-FAM-ABCD",
    active: true,
    permissions: {
      canViewJama: true,
      canViewKharcha: true,
      canViewBaqi: true,
      canAddJama: true,
      canAddKharcha: false,
      canEditEntries: false,
      canDeleteEntries: false,
      canUseVoice: false,
      canDownloadReport: false,
    },
    ...overrides,
  } as FamilyMember;
}

function snapshot(overrides: Partial<GuestLedgerSnapshot> = {}): GuestLedgerSnapshot {
  return {
    entries: [entry()],
    members: [member()],
    archives: [],
    monthlyBudget: 0,
    monthMeta: { monthKey: "2026-12", label: "دسمبر 2026" },
    ...overrides,
  };
}

test("hasGuestLedgerData ignores an empty guest ledger", () => {
  assert.equal(
    hasGuestLedgerData(
      snapshot({ entries: [], members: [], archives: [], monthlyBudget: 0 })
    ),
    false
  );
  assert.equal(hasGuestLedgerData(snapshot()), true);
  assert.equal(hasGuestLedgerData(snapshot({ entries: [], monthlyBudget: 2500 })), true);
});

test("buildGuestMigrationPayloads stamps the family id and keeps valid entries", () => {
  const payloads = buildGuestMigrationPayloads(
    FAMILY_ID,
    snapshot({
      entries: [entry(), entry({ id: "e-bad", amount: 0 })],
    })
  );

  assert.equal(payloads.entries.length, 1, "zero-amount rows are dropped");
  const [first] = payloads.entries;
  assert.equal(first.id, "e-1");
  assert.equal(first.data.ownerUid, FAMILY_ID);
  assert.equal(first.data.type, "jama");
  assert.equal(first.data.amount, 50000);
  assert.equal("createdAt" in first.data, false, "writer adds the server stamp");
});

test("buildGuestMigrationPayloads creates one invite per member with its permissions", () => {
  const payloads = buildGuestMigrationPayloads(FAMILY_ID, snapshot());

  assert.equal(payloads.members.length, 1);
  assert.equal(payloads.invites.length, 1);
  const invite = payloads.invites[0];
  assert.equal(invite.id, "SB-FAM-ABCD");
  assert.equal(invite.data.inviteCode, "SB-FAM-ABCD");
  assert.equal(invite.data.familyId, FAMILY_ID);
  assert.equal(invite.data.memberId, "mem-1");
  assert.equal(invite.data.active, true);
  assert.equal(
    (invite.data.permissions as { canAddKharcha: boolean }).canAddKharcha,
    false
  );
});

test("buildGuestMigrationPayloads keeps the local month and budget", () => {
  const payloads = buildGuestMigrationPayloads(
    FAMILY_ID,
    snapshot({ monthlyBudget: 42000 })
  );
  assert.deepEqual(payloads.family, {
    activeMonthKey: "2026-12",
    activeMonthLabel: "دسمبر 2026",
    monthlyBudget: 42000,
  });
});

test("buildGuestMigrationPayloads carries archives with a matching entry count", () => {
  const payloads = buildGuestMigrationPayloads(
    FAMILY_ID,
    snapshot({
      archives: [
        {
          id: "2026-11",
          monthKey: "2026-11",
          monthLabel: "نومبر 2026",
          totalJama: 100,
          totalKharcha: 40,
          closingBaqi: 60,
          entriesCount: 1,
          entries: [entry({ id: "e-arch-1" })],
          archivedAtMs: 1_700_000_100_000,
          archivedDateText: "1 دسمبر 2026",
        } as never,
      ],
    })
  );

  assert.equal(payloads.archives.length, 1);
  assert.equal(payloads.archives[0].data.entriesCount, 1);
  assert.equal(payloads.archives[0].data.ownerUid, FAMILY_ID);
});

test("invalid rows are dropped instead of failing the whole batch", () => {
  const payloads = buildGuestMigrationPayloads(
    FAMILY_ID,
    snapshot({
      entries: [
        entry({ id: "e-1" }),
        entry({ id: "bad id!", title: "خراب" }),
        entry({ id: "e-zero", amount: 0 }),
        entry({ id: "e-huge", amount: 200_000_000 }),
        entry({ id: "e-empty", title: "   " }),
        entry({ id: "e-1", title: "دہرایا ہوا" }),
      ],
    })
  );

  assert.deepEqual(
    payloads.entries.map((item) => item.id),
    ["e-1"]
  );
  assert.equal(payloads.entries[0].data.type, "jama");
  assert.equal(payloads.entries[0].data.ownerUid, FAMILY_ID);
});

test("unsafe invite codes are replaced and duplicates get their own code", () => {
  const payloads = buildGuestMigrationPayloads(
    FAMILY_ID,
    snapshot({
      members: [
        member({ id: "mem-1", inviteCode: "bad code!" }),
        member({ id: "mem-2", inviteCode: "SB-FAM-ABCD" }),
        member({ id: "mem-3", inviteCode: "SB-FAM-ABCD" }),
      ],
    })
  );

  assert.equal(payloads.members.length, 3);
  assert.equal(payloads.invites.length, 3);
  const codes = payloads.invites.map((invite) => invite.id);
  assert.equal(new Set(codes).size, 3);
  for (const code of codes) {
    assert.match(code, /^[A-Z0-9-]{4,32}$/);
  }
  const first = payloads.members[0].data.inviteCode;
  assert.match(String(first), /^[A-Z0-9-]{4,32}$/);
});

test("guest text is sanitized before it reaches the cloud", () => {
  const payloads = buildGuestMigrationPayloads(
    FAMILY_ID,
    snapshot({
      entries: [entry({ title: "<b>تنخواہ</b>\u202E", note: "نوٹ\u200F" })],
    })
  );

  assert.equal(payloads.entries[0].data.title, "bتنخواہ/b");
  assert.equal(payloads.entries[0].data.note, "نوٹ");
});
