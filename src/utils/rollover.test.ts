import test from "node:test";
import assert from "node:assert/strict";
import { LedgerEntry, ArchivedMonth } from "./ledger";
import {
  MAX_ARCHIVE_ENTRIES,
  MonthlyRolloverIO,
  buildMonthlyRolloverPlan,
  performMonthlyArchiveAndRollover,
} from "./rollover";

const entry = (overrides: Partial<LedgerEntry>): LedgerEntry => ({
  id: "entry-1",
  type: "jama",
  title: "تنخواہ",
  amount: 5000,
  memberName: "نبیل",
  dateTime: "20 نومبر، شام 4:15",
  note: "ماہانہ جمع",
  createdAtMs: 1700496900000,
  ...overrides,
});

const NOW = 1764547200000;

const sampleEntries: LedgerEntry[] = [
  entry({ id: "e1", type: "jama", amount: 5000 }),
  entry({ id: "e2", type: "kharcha", amount: 2000, title: "راشن" }),
];

test("buildMonthlyRolloverPlan archives the closing month and carries the balance", () => {
  const plan = buildMonthlyRolloverPlan({
    entries: sampleEntries,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.archiveRecord.monthKey, "2026-11");
  assert.equal(plan.archiveRecord.monthLabel, "نومبر 2026");
  assert.equal(plan.archiveRecord.totalJama, 5000);
  assert.equal(plan.archiveRecord.totalKharcha, 2000);
  assert.equal(plan.archiveRecord.closingBaqi, 3000);
  assert.equal(plan.archiveRecord.entriesCount, 2);
  assert.deepEqual(
    plan.archiveRecord.entries?.map((e) => e.id),
    ["e1", "e2"]
  );
  assert.equal(plan.archiveRecord.archivedAtMs, NOW);
  assert.match(plan.archiveRecord.id, /^2026-11-\d+$/);
  assert.ok(plan.archiveRecord.id.endsWith(String(NOW)));

  assert.deepEqual(plan.oldIds, ["e1", "e2"]);
  assert.equal(plan.nextMonthKey, "2026-12");
  assert.equal(plan.nextMonthLabel, "دسمبر 2026");
  assert.equal(plan.carryAmount, 3000);

  assert.ok(plan.openingEntry);
  assert.equal(plan.openingEntry?.type, "jama");
  assert.equal(plan.openingEntry?.amount, 3000);
  assert.equal(plan.openingEntry?.memberName, "نبیل");
  assert.match(plan.openingEntry?.title || "", /نومبر 2026/);
  assert.equal(plan.openingEntry?.createdAtMs, NOW);
});

test("a negative balance becomes a kharcha opening entry with the absolute amount", () => {
  const plan = buildMonthlyRolloverPlan({
    entries: [
      entry({ id: "a", type: "jama", amount: 1000 }),
      entry({ id: "b", type: "kharcha", amount: 4500 }),
    ],
    closingMonthKey: "2026-12",
    closingMonthLabel: "دسمبر 2026",
    nextMonthKey: "2027-01",
    nextMonthLabel: "جنوری 2027",
    now: NOW,
  });

  assert.equal(plan.carryAmount, -3500);
  assert.equal(plan.openingEntry?.type, "kharcha");
  assert.equal(plan.openingEntry?.amount, 3500);
});

test("a zero balance creates no opening entry", () => {
  const plan = buildMonthlyRolloverPlan({
    entries: [
      entry({ id: "a", type: "jama", amount: 2500 }),
      entry({ id: "b", type: "kharcha", amount: 2500 }),
    ],
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.carryAmount, 0);
  assert.equal(plan.openingEntry, null);
});

test("the archive keeps at most 500 entries", () => {
  const many = Array.from({ length: 620 }, (_, i) =>
    entry({ id: `bulk-${i}`, amount: 10 })
  );
  const plan = buildMonthlyRolloverPlan({
    entries: many,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(MAX_ARCHIVE_ENTRIES, 500);
  assert.equal(plan.archiveRecord.entriesCount, 500);
  assert.equal(plan.archiveRecord.entries?.length, 500);
  assert.equal(plan.oldIds.length, 620);
});

test("closing labels are sanitized before they reach the archive", () => {
  const plan = buildMonthlyRolloverPlan({
    entries: sampleEntries,
    closingMonthKey: "2026-11",
    closingMonthLabel: "<script>نومبر</script> 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.archiveRecord.monthLabel, "scriptنومبر/script 2026");
  assert.equal(plan.archiveRecord.monthKey, "2026-11");
});

test("performMonthlyArchiveAndRollover applies the plan through the injected store", async () => {
  const calls: string[] = [];
  const savedArchives: ArchivedMonth[] = [];
  const deleted: string[] = [];
  let monthUpdate: { monthKey: string; label: string } | null = null;
  const savedEntries: LedgerEntry[] = [];

  const io: MonthlyRolloverIO = {
    saveArchive: async (record) => {
      calls.push("archive");
      savedArchives.push(record);
    },
    updateFamilyMonth: async (next) => {
      calls.push("month");
      monthUpdate = next;
    },
    deleteEntry: async (id) => {
      calls.push(`delete:${id}`);
      deleted.push(id);
    },
    saveEntry: async (saved) => {
      calls.push("entry");
      savedEntries.push(saved);
    },
  };

  const plan = await performMonthlyArchiveAndRollover(
    {
      entries: sampleEntries,
      closingMonthKey: "2026-11",
      closingMonthLabel: "نومبر 2026",
      nextMonthKey: "2026-12",
      nextMonthLabel: "دسمبر 2026",
      now: NOW,
    },
    io
  );

  assert.deepEqual(calls, ["archive", "month", "delete:e1", "delete:e2", "entry"]);
  assert.equal(savedArchives.length, 1);
  assert.equal(savedArchives[0].id, plan.archiveId);
  assert.deepEqual(deleted, ["e1", "e2"]);
  assert.deepEqual(monthUpdate, { monthKey: "2026-12", label: "دسمبر 2026" });
  assert.equal(savedEntries.length, 1);
  assert.equal(savedEntries[0].amount, 3000);
});

test("performMonthlyArchiveAndRollover without a store only builds the plan", async () => {
  const plan = await performMonthlyArchiveAndRollover({
    entries: sampleEntries,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.archiveRecord.entriesCount, 2);
  assert.equal(plan.openingEntry?.amount, 3000);
});
