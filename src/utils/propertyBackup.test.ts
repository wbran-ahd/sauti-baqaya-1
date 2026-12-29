import test from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";

import {
  DEFAULT_MEMBER_PERMISSIONS,
  buildLedgerBackupJson,
  computeTotals,
  type ArchivedMonth,
  type FamilyMember,
  type LedgerEntry,
} from "./ledger";
import {
  MAX_BACKUP_ARCHIVES,
  parseLedgerBackup,
} from "./backup";

const SEED = 20261229;

const pad2 = (value: number) => String(value).padStart(2, "0");

const ID_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-".split("");
const INVITE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-".split("");
const WORD_PARTS = ["جمع", "خرچ", "راشن", "بجلی", "نبیل", "والد", "صاحب", "a", "b", "1"];

const idArb = fc
  .array(fc.constantFrom(...ID_CHARS), { minLength: 1, maxLength: 16 })
  .map((parts) => parts.join(""));

const wordArb = fc
  .array(fc.constantFrom(...WORD_PARTS), { minLength: 1, maxLength: 5 })
  .map((parts) => parts.join(" "));

const inviteArb = fc
  .array(fc.constantFrom(...INVITE_CHARS), { minLength: 4, maxLength: 12 })
  .map((parts) => parts.join(""));

const entryArb: fc.Arbitrary<LedgerEntry> = fc
  .record({
    id: idArb,
    type: fc.constantFrom("jama" as const, "kharcha" as const),
    title: wordArb,
    amount: fc.integer({ min: 1, max: 100_000_000 }),
    memberName: wordArb,
    dateTime: wordArb,
    note: wordArb,
    createdAtMs: fc.integer({ min: 1, max: 2_000_000_000 }),
  })
  .map((row) => ({ ...row }));

const memberArb: fc.Arbitrary<FamilyMember> = fc
  .record({
    id: idArb,
    name: wordArb,
    role: fc.constantFrom("ایڈمن" as const, "رکن" as const),
    joinedAt: wordArb,
    inviteCode: inviteArb,
    active: fc.boolean(),
    permissions: fc.constant(DEFAULT_MEMBER_PERMISSIONS),
  })
  .map((row) => ({ ...row }));

const archiveArb: fc.Arbitrary<ArchivedMonth> = fc
  .record({
    id: idArb,
    monthKey: fc
      .tuple(fc.integer({ min: 2000, max: 2099 }), fc.integer({ min: 1, max: 12 }))
      .map(([year, month]) => `${year}-${pad2(month)}`),
    monthLabel: wordArb,
    totalJama: fc.integer({ min: 0, max: 1_000_000 }),
    totalKharcha: fc.integer({ min: 0, max: 1_000_000 }),
    closingBaqi: fc.integer({ min: -1_000_000, max: 1_000_000 }),
    entriesCount: fc.constant(0),
    entries: fc.constant([] as LedgerEntry[]),
    archivedAtMs: fc.integer({ min: 1, max: 2_000_000_000 }),
    archivedDateText: wordArb,
  })
  .map((row) => ({ ...row }));

const sampleEntry: LedgerEntry = {
  id: "entry-1",
  type: "jama",
  title: "تنخواہ",
  amount: 50000,
  memberName: "نبیل",
  dateTime: "1 دسمبر، 9:00 AM",
  note: "",
  createdAtMs: 1_800_000_000_000,
};

test("property: JSON backup export→import preserves entries, members and archives", () => {
  fc.assert(
    fc.property(
      fc.array(entryArb, { minLength: 1, maxLength: 6 }),
      fc.array(memberArb, { maxLength: 4 }),
      fc.array(archiveArb, { maxLength: 3 }),
      (entries, members, archives) => {
        const json = buildLedgerBackupJson(
          "2026-12",
          "دسمبر 2026",
          25000,
          entries,
          members,
          archives
        );
        const parsed = parseLedgerBackup(json);

        assert.equal(parsed.ok, true);
        if (!parsed.ok) return;

        assert.equal(parsed.data.schemaVersion, "1.0.0");
        assert.deepEqual(parsed.data.entries, entries);
        assert.deepEqual(parsed.data.members, members);
        assert.deepEqual(parsed.data.archivedMonths, archives);
        assert.deepEqual(parsed.data.totals, computeTotals(entries));
        assert.equal(parsed.data.skippedEntries, 0);
      }
    ),
    { numRuns: 50, seed: SEED }
  );
});

test("export includes every archived month, not only the newest 60", () => {
  const archives: ArchivedMonth[] = Array.from({ length: 100 }, (_, index) => ({
    id: `archive-${index}`,
    monthKey: `20${pad2(index % 100)}-${pad2((index % 12) + 1)}`,
    monthLabel: `ماہ ${index}`,
    totalJama: 0,
    totalKharcha: 0,
    closingBaqi: 0,
    entriesCount: 0,
    entries: [],
    archivedAtMs: 1_800_000_000_000 + index,
    archivedDateText: "1 دسمبر",
  }));

  const json = buildLedgerBackupJson(
    "2026-12",
    "دسمبر 2026",
    0,
    [sampleEntry],
    [],
    archives
  );
  const parsed = parseLedgerBackup(json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.archivedMonths.length, 100);
});

test("restore rejects more archives than the loud cap instead of slicing", () => {
  const archives: ArchivedMonth[] = Array.from(
    { length: MAX_BACKUP_ARCHIVES + 1 },
    (_, index) => ({
      id: `archive-${index}`,
      monthKey: "2026-12",
      monthLabel: `ماہ ${index}`,
      totalJama: 0,
      totalKharcha: 0,
      closingBaqi: 0,
      entriesCount: 0,
      entries: [],
      archivedAtMs: 1_800_000_000_000,
      archivedDateText: "1 دسمبر",
    })
  );

  const json = buildLedgerBackupJson(
    "2026-12",
    "دسمبر 2026",
    0,
    [sampleEntry],
    [],
    archives
  );
  const parsed = parseLedgerBackup(json);
  assert.equal(parsed.ok, false);
  assert.match(parsed.error ?? "", /محفوظ مہینے/);
});
