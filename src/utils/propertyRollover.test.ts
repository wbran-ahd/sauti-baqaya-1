import test from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";

import { computeTotals, type LedgerEntry } from "./ledger";
import {
  MAX_ARCHIVE_ENTRIES,
  MAX_ARCHIVE_JSON_BYTES,
  archiveEntriesByteSize,
  buildMonthlyRolloverPlan,
  performMonthlyArchiveAndRollover,
  resetAppliedIdempotencyKeys,
  type MonthlyRolloverIO,
} from "./rollover";

const SEED = 20261229;
const RUNS = 60;

const entry = (overrides: Partial<LedgerEntry>): LedgerEntry => ({
  id: "entry-1",
  type: "jama",
  title: "تنخواہ",
  amount: 5000,
  memberName: "نبیل",
  dateTime: "1 دسمبر، 9:00 AM",
  note: "",
  createdAtMs: 1_800_000_000_000,
  ...overrides,
});

const entryCoreArb = fc.record({
  type: fc.constantFrom("jama" as const, "kharcha" as const),
  title: fc.string({ maxLength: 24 }),
  amount: fc.integer({ min: 0, max: 5_000_000 }),
  memberName: fc.string({ maxLength: 12 }),
  dateTime: fc.string({ maxLength: 12 }),
  note: fc.string({ maxLength: 24 }),
  createdAtMs: fc.integer({ min: 1, max: 2_000_000_000 }),
});

const entriesArb = fc
  .array(entryCoreArb, { maxLength: 20 })
  .map((rows) => rows.map((row, index) => ({ ...row, id: `entry-${index}` })));

const baseInput = (entries: LedgerEntry[]) => ({
  entries,
  closingMonthKey: "2026-12",
  closingMonthLabel: "دسمبر 2026",
  nextMonthKey: "2027-01",
  nextMonthLabel: "جنوری 2027",
  now: 1_800_000_000_000,
});

test("property: rollover ids and archived ids are deterministic", () => {
  fc.assert(
    fc.property(entriesArb, (entries) => {
      const input = baseInput(entries);
      const first = buildMonthlyRolloverPlan(input);
      const second = buildMonthlyRolloverPlan(input);
      assert.equal(first.archiveId, second.archiveId);
      assert.equal(first.openingEntry?.id, second.openingEntry?.id);
      assert.deepEqual(first.oldIds, second.oldIds);
      assert.equal(first.archiveRecord.archivedAtMs, input.now);
    }),
    { numRuns: RUNS, seed: SEED }
  );
});

test("property: the archive, the deleted ids and the totals always agree", () => {
  fc.assert(
    fc.property(entriesArb, (entries) => {
      const plan = buildMonthlyRolloverPlan(baseInput(entries));
      assert.equal(plan.blocked, false);
      assert.deepEqual(
        plan.oldIds,
        entries.map((item) => item.id)
      );
      assert.equal(new Set(plan.oldIds).size, plan.oldIds.length);
      assert.equal(plan.archiveRecord.entriesCount, entries.length);
      assert.deepEqual(
        plan.archiveRecord.entries?.map((item) => item.id),
        plan.oldIds
      );
      assert.equal(
        plan.carryAmount,
        computeTotals(plan.archiveRecord.entries ?? []).totalBaqi
      );
    }),
    { numRuns: RUNS, seed: SEED }
  );
});

test("a stale opening entry from an interrupted rollover is never archived", () => {
  const input = baseInput([
    entry({ id: "2026-12-open", type: "jama", amount: 9000 }),
    entry({ id: "entry-b", type: "kharcha", amount: 1000 }),
  ]);
  const plan = buildMonthlyRolloverPlan(input);
  assert.deepEqual(plan.oldIds, ["entry-b"]);
  assert.equal(plan.archiveRecord.entriesCount, 1);
  assert.equal(plan.archiveRecord.closingBaqi, -1000);
});

test("count cap blocks the rollover with no ids to delete", () => {
  const entries = Array.from({ length: MAX_ARCHIVE_ENTRIES + 1 }, (_, index) =>
    entry({ id: `entry-${index}` })
  );
  const plan = buildMonthlyRolloverPlan(baseInput(entries));
  assert.equal(plan.blocked, true);
  assert.deepEqual(plan.oldIds, []);
  assert.equal(plan.openingEntry, null);
  assert.match(plan.blockedReason ?? "", new RegExp(String(MAX_ARCHIVE_ENTRIES + 1)));
});

test("byte boundary: 899999 bytes allowed, 900001 bytes blocked", () => {
  const base = entry({ id: "entry-1", title: "" });
  const baseSize = archiveEntriesByteSize([base]);
  const at = (bytes: number) =>
    entry({ id: "entry-1", title: "a".repeat(bytes - baseSize) });

  const under = at(MAX_ARCHIVE_JSON_BYTES - 1);
  assert.equal(archiveEntriesByteSize([under]), MAX_ARCHIVE_JSON_BYTES - 1);
  const allowed = buildMonthlyRolloverPlan(baseInput([under]));
  assert.equal(allowed.blocked, false);
  assert.equal(allowed.oldIds.length, 1);

  const over = at(MAX_ARCHIVE_JSON_BYTES + 1);
  assert.equal(archiveEntriesByteSize([over]), MAX_ARCHIVE_JSON_BYTES + 1);
  const blocked = buildMonthlyRolloverPlan(baseInput([over]));
  assert.equal(blocked.blocked, true);
  assert.deepEqual(blocked.oldIds, []);
  assert.equal(blocked.openingEntry, null);
});

test("property: a repeated rollover commits exactly once", async () => {
  await fc.assert(
    fc.property(entriesArb, async (entries) => {
      resetAppliedIdempotencyKeys();
      let commits = 0;
      const io: MonthlyRolloverIO = {
        saveArchive: async () => {},
        updateFamilyMonth: async () => {},
        deleteEntry: async () => {},
        saveEntry: async () => {},
        commitAtomic: async () => {
          commits += 1;
        },
      };

      const input = baseInput(entries);
      const first = await performMonthlyArchiveAndRollover(input, io);
      const second = await performMonthlyArchiveAndRollover(input, io);

      assert.equal(commits, 1);
      assert.equal(first.blocked, false);
      assert.equal(second.blocked, false);
      assert.match(second.outcomeNote ?? "", /پہلے سے/);
      assert.deepEqual(second.oldIds, first.oldIds);
    }),
    { numRuns: 40, seed: SEED }
  );
});
