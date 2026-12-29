import test from "node:test";
import assert from "node:assert/strict";
import { LedgerEntry, ArchivedMonth } from "./ledger";
import {
  MAX_ARCHIVE_ENTRIES,
  archiveEntriesByteSize,
  MonthlyRolloverIO,
  buildMonthlyRolloverPlan,
  performMonthlyArchiveAndRollover,
  resetAppliedIdempotencyKeys,
  rolloverIdempotencyKey,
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
  assert.equal(plan.archiveRecord.id, "2026-11");
  assert.equal(plan.openingEntry?.id, "2026-11-open");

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

test("rollover ids are deterministic and stale opening entries are excluded on retry", () => {
  const first = buildMonthlyRolloverPlan({
    entries: sampleEntries,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });
  assert.ok(first.openingEntry);

  const retryEntries = [
    ...sampleEntries,
    { ...first.openingEntry!, createdAtMs: NOW + 5000 },
  ];
  const retry = buildMonthlyRolloverPlan({
    entries: retryEntries,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW + 5000,
  });

  assert.equal(retry.archiveId, first.archiveId);
  assert.equal(retry.openingEntry?.id, first.openingEntry?.id);
  assert.equal(retry.openingEntry?.amount, 3000);
  assert.equal(retry.archiveRecord.entriesCount, 2);
  assert.equal(retry.archiveRecord.closingBaqi, 3000);
  assert.deepEqual(retry.oldIds, ["e1", "e2"]);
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

test("the archive soft-blocks over-cap months without dropping entries", () => {
  const overCapCount = MAX_ARCHIVE_ENTRIES + 120;
  const many = Array.from({ length: overCapCount }, (_, i) =>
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

  assert.equal(plan.blocked, true);
  assert.ok(plan.blockedReason);
  assert.match(
    plan.blockedReason,
    new RegExp(`${overCapCount}.*${MAX_ARCHIVE_ENTRIES}`)
  );
  assert.equal(plan.oldIds.length, 0);
  assert.equal(plan.openingEntry, null);
  assert.equal(plan.carryAmount, 0);
  // Still, totals reflect the month exactly (before any deletion/carry).
  assert.equal(plan.archiveRecord.entriesCount, overCapCount);
  assert.equal(plan.archiveRecord.totalJama, overCapCount * 10);
  assert.equal(plan.archiveRecord.totalKharcha, 0);
  assert.equal(plan.archiveRecord.closingBaqi, overCapCount * 10);
});

test("the archive keeps exactly the cap at the exact limit", () => {
  const exactly500 = Array.from({ length: MAX_ARCHIVE_ENTRIES }, (_, i) =>
    entry({ id: `bulk-${i}`, amount: 10 })
  );
  const plan = buildMonthlyRolloverPlan({
    entries: exactly500,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.blocked, false);
  assert.equal(plan.archiveRecord.entriesCount, MAX_ARCHIVE_ENTRIES);
  assert.equal(plan.archiveRecord.entries?.length, MAX_ARCHIVE_ENTRIES);
  assert.equal(plan.oldIds.length, MAX_ARCHIVE_ENTRIES);
  assert.equal(plan.archiveRecord.totalJama, MAX_ARCHIVE_ENTRIES * 10);
  assert.equal(plan.archiveRecord.totalKharcha, 0);
  assert.equal(plan.archiveRecord.closingBaqi, MAX_ARCHIVE_ENTRIES * 10);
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

  assert.deepEqual(calls, ["archive", "entry", "month", "delete:e1", "delete:e2"]);
  assert.equal(savedArchives.length, 1);
  assert.equal(savedArchives[0].id, plan.archiveId);
  assert.deepEqual(deleted, ["e1", "e2"]);
  assert.deepEqual(monthUpdate, { monthKey: "2026-12", label: "دسمبر 2026" });
  assert.equal(savedEntries.length, 1);
  assert.equal(savedEntries[0].amount, 3000);
  // Deterministic opening-entry id makes a retry idempotent.
  assert.equal(savedEntries[0].id, "2026-11-open");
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

test("rollover: oldIds contains only archived ids, not all ids (data-loss fix)", () => {
  // When the month is within the soft cap, every entry is archived, so oldIds
  // must exactly match the archived entries. This confirms the totals and
  // carryAmount stay aligned with the actual archive contents.
  const closeToLimit = Array.from(
    { length: MAX_ARCHIVE_ENTRIES - 1 },
    (_, i) =>
      entry({ id: `bulk-${i}`, amount: 10 })
  );
  const plan = buildMonthlyRolloverPlan({
    entries: closeToLimit,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.oldIds.length, plan.archiveRecord.entriesCount);
  const archivedIds = new Set(plan.archiveRecord.entries?.map((e) => e.id));
  for (const id of plan.oldIds) {
    assert.ok(archivedIds.has(id), `oldId ${id} was not archived`);
  }
  // Every archived id must be in oldIds too.
  for (const id of archivedIds) {
    assert.ok(plan.oldIds.includes(id), `archived id ${id} missing from oldIds`);
  }
});

test("rollover: less-than-500 case still archives and deletes all entries (regression)", () => {
  const few = Array.from({ length: 120 }, (_, i) =>
    entry({ id: `small-${i}`, amount: 10 })
  );
  const plan = buildMonthlyRolloverPlan({
    entries: few,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.archiveRecord.entriesCount, 120);
  assert.equal(plan.archiveRecord.entries?.length, 120);
  assert.equal(plan.oldIds.length, 120);
  const archivedIds = new Set(plan.archiveRecord.entries?.map((e) => e.id));
  for (const id of plan.oldIds) {
    assert.ok(archivedIds.has(id));
  }
  // totals must match the archived month exactly.
  assert.equal(plan.totals.totalJama, 120 * 10);
  assert.equal(plan.archiveRecord.totalJama, 120 * 10);
  assert.equal(plan.archiveRecord.totalKharcha, 0);
  assert.equal(plan.archiveRecord.closingBaqi, 120 * 10);
  assert.deepEqual(plan.oldIds, plan.archiveRecord.entries?.map((e) => e.id));
});

test("rollover: zero entries produces an empty plan without crashing", () => {
  const plan = buildMonthlyRolloverPlan({
    entries: [],
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.archiveRecord.entriesCount, 0);
  assert.equal(plan.archiveRecord.entries?.length, 0);
  assert.deepEqual(plan.oldIds, []);
  assert.equal(plan.carryAmount, 0);
  assert.equal(plan.openingEntry, null);
  assert.equal(plan.totals.totalJama, 0);
  assert.equal(plan.totals.totalKharcha, 0);
  assert.equal(plan.totals.totalBaqi, 0);
  assert.equal(plan.archiveRecord.totalJama, 0);
  assert.equal(plan.archiveRecord.totalKharcha, 0);
  assert.equal(plan.archiveRecord.closingBaqi, 0);
});

test("batch safety: saveArchive failure stops before touching month or entries", async () => {
  resetAppliedIdempotencyKeys();
  const calls: string[] = [];
  let monthUpdate: { monthKey: string; label: string } | null = null;
  const deleted: string[] = [];
  const savedEntries: LedgerEntry[] = [];

  const io: MonthlyRolloverIO = {
    saveArchive: async () => {
      calls.push("archive");
      throw new Error("network failure");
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

  assert.deepEqual(calls, ["archive"]);
  assert.equal(monthUpdate, null);
  assert.deepEqual(deleted, []);
  assert.deepEqual(savedEntries, []);
  assert.equal(plan.alreadyApplied, false);
  assert.equal(plan.failed, true);
  assert.ok(plan.outcomeNote);
  assert.equal(plan.blocked, false);
});

test("batch safety: month update failure reverts the old month", async () => {
  resetAppliedIdempotencyKeys();
  const calls: string[] = [];
  const monthUpdates: Array<{ monthKey: string; label: string }> = [];
  const deleted: string[] = [];
  const savedEntries: LedgerEntry[] = [];

  const io: MonthlyRolloverIO = {
    saveArchive: async () => {
      calls.push("archive");
    },
    updateFamilyMonth: async (next) => {
      calls.push("month");
      monthUpdates.push(next);
      if (next.monthKey === "2026-12") {
        throw new Error("network failure");
      }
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

  assert.deepEqual(calls, ["archive", "entry", "month", "month"]);
  assert.equal(monthUpdates.length, 2);
  assert.equal(monthUpdates[0].monthKey, "2026-12");
  assert.equal(monthUpdates[1].monthKey, "2026-11");
  assert.deepEqual(deleted, []);
  // Opening balance is saved before the month update, so a later failure
  // cannot lose the carry-forward.
  assert.equal(savedEntries.length, 1);
  assert.equal(plan.alreadyApplied, false);
  assert.equal(plan.failed, true);
  assert.ok(plan.outcomeNote);
  assert.equal(plan.blocked, false);
});

test("batch safety: deleteEntry failure stops after revert and leaves opening entry unsaved", async () => {
  resetAppliedIdempotencyKeys();
  const calls: string[] = [];
  let monthUpdate: { monthKey: string; label: string } | null = null;
  const monthUpdates: Array<{ monthKey: string; label: string }> = [];
  const deleted: string[] = [];
  const savedEntries: LedgerEntry[] = [];

  const io: MonthlyRolloverIO = {
    saveArchive: async () => {
      calls.push("archive");
    },
    updateFamilyMonth: async (next) => {
      calls.push("month");
      monthUpdates.push(next);
    },
    deleteEntry: async (id) => {
      calls.push(`delete:${id}`);
      deleted.push(id);
      if (id === "e2") {
        throw new Error("delete failed");
      }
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

  assert.deepEqual(calls, [
    "archive",
    "entry",
    "month",
    "delete:e1",
    "delete:e2",
    "month",
  ]);
  assert.equal(monthUpdates.length, 2);
  assert.equal(monthUpdates[0].monthKey, "2026-12");
  assert.equal(monthUpdates[1].monthKey, "2026-11");
  assert.deepEqual(deleted, ["e1", "e2"]);
  assert.equal(savedEntries.length, 1);
  assert.equal(plan.alreadyApplied, false);
  assert.equal(plan.failed, true);
  assert.ok(plan.outcomeNote);
  assert.equal(plan.blocked, false);
});

test("batch safety: opening entry failure stops before month change and keeps old entries", async () => {
  resetAppliedIdempotencyKeys();
  const calls: string[] = [];
  const monthUpdates: Array<{ monthKey: string; label: string }> = [];
  const deleted: string[] = [];
  const savedEntries: LedgerEntry[] = [];

  const io: MonthlyRolloverIO = {
    saveArchive: async () => {
      calls.push("archive");
    },
    updateFamilyMonth: async (next) => {
      calls.push("month");
      monthUpdates.push(next);
    },
    deleteEntry: async (id) => {
      calls.push(`delete:${id}`);
      deleted.push(id);
    },
    saveEntry: async () => {
      calls.push("entry");
      throw new Error("entry save failed");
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

  // Opening entry is saved before the month changes: its failure leaves the
  // month untouched and deletes no entries (no lost carry-forward balance).
  assert.deepEqual(calls, ["archive", "entry"]);
  assert.equal(monthUpdates.length, 0);
  assert.deepEqual(deleted, []);
  assert.deepEqual(savedEntries, []);
  assert.equal(plan.alreadyApplied, false);
  assert.equal(plan.failed, true);
  assert.ok(plan.outcomeNote);
  assert.equal(plan.blocked, false);
});

test("atomic commit applies the whole rollover in one call", async () => {
  resetAppliedIdempotencyKeys();
  let atomicOps:
    | {
        archiveId: string;
        monthKey: string;
        openingAmount: number | null;
        deleteIds: string[];
      }
    | null = null;

  const io: MonthlyRolloverIO = {
    saveArchive: async () => {
      throw new Error("sequential path must not be used");
    },
    updateFamilyMonth: async () => {
      throw new Error("sequential path must not be used");
    },
    deleteEntry: async () => {
      throw new Error("sequential path must not be used");
    },
    saveEntry: async () => {
      throw new Error("sequential path must not be used");
    },
    commitAtomic: async (ops) => {
      atomicOps = {
        archiveId: ops.archive.id,
        monthKey: ops.month.monthKey,
        openingAmount: ops.openingEntry?.amount ?? null,
        deleteIds: ops.deleteIds,
      };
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

  assert.deepEqual(atomicOps, {
    archiveId: plan.archiveId,
    monthKey: "2026-12",
    openingAmount: 3000,
    deleteIds: ["e1", "e2"],
  });
  assert.equal(plan.alreadyApplied, true);
  assert.equal(plan.failed, false);
});

test("atomic commit failure leaves month unchanged and marks the plan failed", async () => {
  resetAppliedIdempotencyKeys();
  const io: MonthlyRolloverIO = {
    saveArchive: async () => {},
    updateFamilyMonth: async () => {},
    deleteEntry: async () => {},
    saveEntry: async () => {},
    commitAtomic: async () => {
      throw new Error("batch rejected");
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

  assert.equal(plan.alreadyApplied, false);
  assert.equal(plan.failed, true);
  assert.ok(plan.outcomeNote);
  assert.equal(plan.blocked, false);
});

test("batch safety: idempotency key is stable per closing/next month pair", () => {
  assert.equal(
    rolloverIdempotencyKey("2026-11", "2026-12"),
    rolloverIdempotencyKey("2026-11", "2026-12")
  );
  assert.notEqual(
    rolloverIdempotencyKey("2026-11", "2026-12"),
    rolloverIdempotencyKey("2026-11", "2027-01")
  );
});

test("archive size guard: a month that fits the count cap but not the 1 MiB doc limit is blocked", () => {
  const longText = "ب".repeat(140);
  const longNote = "ن".repeat(240);
  const heavy = Array.from({ length: 900 }, (_, index) =>
    entry({
      id: `heavy-${index}`,
      title: longText,
      note: longNote,
      memberName: "م".repeat(64),
    })
  );

  const plan = buildMonthlyRolloverPlan({
    entries: heavy,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });

  assert.equal(plan.blocked, true);
  assert.match(plan.blockedReason ?? "", /حجم/);
  // Nothing is deleted or carried when the month is blocked.
  assert.deepEqual(plan.oldIds, []);
  assert.equal(plan.openingEntry, null);
});

test("archiveEntriesByteSize counts UTF-8 bytes, not UTF-16 code units", () => {
  const urdu = [entry({ title: "ا".repeat(500) })];
  const ascii = [entry({ title: "a".repeat(500) })];
  const difference = archiveEntriesByteSize(urdu) - archiveEntriesByteSize(ascii);
  // 500 Urdu characters cost 2 bytes each; the same ASCII text costs 1 byte.
  assert.equal(difference, 500);
});

test("a normal month is not blocked by the size guard", () => {
  const plan = buildMonthlyRolloverPlan({
    entries: sampleEntries,
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    now: NOW,
  });
  assert.equal(plan.blocked, false);
  assert.equal(plan.archiveRecord.entriesCount, 2);
});

test("interrupted rollover reuses the saved archive and deletes only its leftovers", () => {
  const saved: ArchivedMonth = {
    id: "2026-11",
    monthKey: "2026-11",
    monthLabel: "نومبر 2026",
    totalJama: 9000,
    totalKharcha: 4000,
    closingBaqi: 5000,
    entriesCount: 2,
    entries: [
      { id: "e1", type: "jama", title: "تنخواہ", amount: 5000, memberName: "نبیل", dateTime: "x", createdAtMs: NOW },
      { id: "e2", type: "jama", title: "اضافی", amount: 4000, memberName: "نبیل", dateTime: "x", createdAtMs: NOW },
    ],
    archivedAtMs: NOW,
    archivedDateText: "x",
  };
  const plan = buildMonthlyRolloverPlan({
    entries: [
      entry({ id: "e1", type: "jama", amount: 5000 }),
      entry({ id: "e2", type: "jama", amount: 4000 }),
      entry({ id: "new-entry", type: "kharcha", amount: 100 }),
    ],
    closingMonthKey: "2026-11",
    closingMonthLabel: "نومبر 2026",
    nextMonthKey: "2026-12",
    nextMonthLabel: "دسمبر 2026",
    existingArchive: saved,
    now: NOW,
  });

  assert.equal(plan.blocked, false);
  assert.equal(plan.archiveId, "2026-11");
  assert.equal(plan.archiveRecord, saved);
  assert.deepEqual(plan.oldIds, ["e1", "e2"]);
  assert.equal(plan.carryAmount, 5000);
  assert.equal(plan.openingEntry?.amount, 5000);
  assert.equal(plan.openingEntry?.type, "jama");
});
