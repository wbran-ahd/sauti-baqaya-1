import test from "node:test";
import assert from "node:assert/strict";
import {
  toArchivedMonth,
  toFamilyMember,
  toInviteRecord,
  toLedgerEntry,
} from "./firestoreDocs";
import { ADMIN_PERMISSIONS, DEFAULT_MEMBER_PERMISSIONS } from "./ledger";

test("toLedgerEntry keeps valid fields and ignores junk", () => {
  const entry = toLedgerEntry("e1", {
    type: "jama",
    title: "تنخواہ",
    amount: 25000,
    memberName: "نبیل",
    dateTime: "1 دسمبر",
    note: "ماہانہ",
    createdAtMs: 1700000000000,
    ownerUid: "owner-1",
    extra: "ignored",
  });
  assert.deepEqual(entry, {
    id: "e1",
    type: "jama",
    title: "تنخواہ",
    amount: 25000,
    memberName: "نبیل",
    dateTime: "1 دسمبر",
    note: "ماہانہ",
    createdAtMs: 1700000000000,
    ownerUid: "owner-1",
  });
});

test("toLedgerEntry coerces missing or wrong-typed values safely", () => {
  const entry = toLedgerEntry("e2", {
    type: "معلوم نہیں",
    amount: "500",
    createdAtMs: Number.NaN,
  });
  assert.equal(entry.type, "kharcha");
  assert.equal(entry.amount, 0);
  assert.equal(entry.createdAtMs, undefined);
  assert.equal(entry.note, undefined);
  assert.equal(entry.ownerUid, undefined);
  assert.equal(toLedgerEntry("e3", null).title, "");
});

test("toFamilyMember normalizes permissions and keeps role fallbacks", () => {
  const admin = toFamilyMember("m1", {
    name: "والد",
    role: "ایڈمن",
    joinedAt: "1 دسمبر",
    inviteCode: "SB-FAM-ABC",
    active: true,
    permissions: { canViewJama: false },
  });
  assert.equal(admin.role, "ایڈمن");
  assert.equal(admin.permissions.canViewJama, false);
  assert.equal(admin.permissions.canDeleteEntries, true);
  assert.deepEqual(admin.permissions, {
    ...ADMIN_PERMISSIONS,
    canViewJama: false,
  });

  const member = toFamilyMember("m2", { active: false });
  assert.equal(member.role, "رکن");
  assert.equal(member.active, false);
  assert.deepEqual(member.permissions, DEFAULT_MEMBER_PERMISSIONS);
  assert.equal(toFamilyMember("m3", null).active, false);
});

test("toArchivedMonth parses embedded entries and drops broken shapes", () => {
  const archive = toArchivedMonth("2026-11", {
    monthKey: "2026-11",
    monthLabel: "نومبر 2026",
    totalJama: 100,
    totalKharcha: 40,
    closingBaqi: 60,
    entriesCount: 2,
    archivedAtMs: 1700000000000,
    archivedDateText: "1 دسمبر",
    entries: [
      { id: "a1", type: "jama", title: "جمع", amount: 100, memberName: "x", dateTime: "1" },
      { type: "kharcha", title: "خرچ", amount: 40, memberName: "y", dateTime: "2" },
    ],
  });
  assert.equal(archive.entries?.length, 2);
  assert.equal(archive.entries?.[0].id, "a1");
  assert.equal(archive.entries?.[1].id, "2026-11-entry-1");
  assert.equal(archive.totalJama, 100);
  assert.equal(archive.entriesCount, 2);

  const empty = toArchivedMonth("x", { entries: "not-a-list" });
  assert.equal(empty.entries, undefined);
  assert.equal(empty.archivedAtMs, 0);
});

test("toInviteRecord never exposes active=true without an explicit flag", () => {
  const invite = toInviteRecord({
    inviteCode: "SB-FAM-XYZ",
    familyId: "owner-1",
    memberId: "mem-1",
    permissions: { canAddJama: true },
  });
  assert.equal(invite.active, false);
  assert.equal(invite.permissions.canAddJama, true);
  assert.equal(invite.permissions.canViewKharcha, DEFAULT_MEMBER_PERMISSIONS.canViewKharcha);
  assert.equal(toInviteRecord(null).active, false);
});
