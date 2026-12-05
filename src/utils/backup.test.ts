import test from "node:test";
import assert from "node:assert/strict";
import {
  INITIAL_ENTRIES,
  INITIAL_MEMBERS,
  ArchivedMonth,
  buildLedgerBackupJson,
} from "./ledger";
import { parseLedgerBackup } from "./backup";

const archive: ArchivedMonth = {
  id: "2026-10-1",
  monthKey: "2026-10",
  monthLabel: "اکتوبر 2026",
  totalJama: 10000,
  totalKharcha: 4000,
  closingBaqi: 6000,
  entriesCount: 1,
  entries: [INITIAL_ENTRIES[0]],
  archivedAtMs: 1761955200000,
  archivedDateText: "1 نومبر، شام 6:00",
};

test("a JSON backup built by buildLedgerBackupJson restores exactly", () => {
  const json = buildLedgerBackupJson(
    "2026-11",
    "نومبر 2026",
    50000,
    INITIAL_ENTRIES,
    INITIAL_MEMBERS,
    [archive]
  );

  const result = parseLedgerBackup(json);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.data.monthKey, "2026-11");
  assert.equal(result.data.monthLabel, "نومبر 2026");
  assert.equal(result.data.monthlyBudget, 50000);
  assert.equal(result.data.entries.length, INITIAL_ENTRIES.length);
  assert.deepEqual(
    result.data.entries.map((e) => e.id),
    INITIAL_ENTRIES.map((e) => e.id)
  );
  assert.deepEqual(
    result.data.entries.map((e) => e.amount),
    INITIAL_ENTRIES.map((e) => e.amount)
  );
  assert.equal(result.data.totals.totalBaqi, 104500);
  assert.equal(result.data.members.length, INITIAL_MEMBERS.length);
  assert.equal(result.data.archivedMonths.length, 1);
  assert.equal(result.data.archivedMonths[0].monthLabel, "اکتوبر 2026");
  assert.equal(result.data.skippedEntries, 0);
});

test("malformed or unrelated JSON is rejected with an Urdu error", () => {
  const broken = parseLedgerBackup("{not json");
  assert.equal(broken.ok, false);
  if (!broken.ok) assert.match(broken.error, /JSON/);

  const empty = parseLedgerBackup("   ");
  assert.equal(empty.ok, false);

  const arrayRoot = parseLedgerBackup("[1,2,3]");
  assert.equal(arrayRoot.ok, false);

  const noEntries = parseLedgerBackup('{"monthKey":"2026-11"}');
  assert.equal(noEntries.ok, false);

  const entriesNotArray = parseLedgerBackup('{"entries":"nope"}');
  assert.equal(entriesNotArray.ok, false);

  const noValidEntries = parseLedgerBackup(
    '{"entries":[{"type":"other","amount":100,"title":"x"}]}'
  );
  assert.equal(noValidEntries.ok, false);
});

test("restored entries are sanitized and unsafe fields are dropped", () => {
  const raw = JSON.stringify({
    monthKey: "2026-11",
    monthLabel: "<b>نومبر</b> 2026",
    monthlyBudget: -900,
    entries: [
      {
        id: "<img src=x>e1",
        type: "jama",
        title: "<script>تنخواہ</script>",
        amount: "3,200",
        memberName: "",
        dateTime: "20 نومبر",
        note: "<b>نوٹ</b>",
        createdAtMs: -5,
      },
      {
        id: "bad-amount",
        type: "kharcha",
        title: "خرچ",
        amount: -50,
      },
      {
        id: "bad-type",
        type: "transfer",
        title: "خرچ",
        amount: 100,
      },
    ],
    members: [
      {
        id: "m1",
        name: "<i>والد صاحب</i>",
        role: "مالک",
        inviteCode: "sb-fam-4109",
        active: false,
        permissions: { canViewJama: false },
      },
      { id: "m2", name: "   " },
    ],
    archivedMonths: [
      {
        id: "arc1",
        monthKey: "2026-10",
        monthLabel: "اکتوبر 2026",
        totalJama: 5000,
        totalKharcha: 1000,
        closingBaqi: 4000,
        archivedAtMs: 1761955200000,
        entries: [],
      },
      { id: "arc2", monthLabel: "" },
    ],
  });

  const result = parseLedgerBackup(raw);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.data.monthlyBudget, 0);
  assert.equal(result.data.monthLabel, "bنومبر/b 2026");
  assert.equal(result.data.entries.length, 1);
  assert.equal(result.data.skippedEntries, 2);

  const restored = result.data.entries[0];
  assert.equal(restored.title, "scriptتنخواہ/script");
  assert.equal(restored.amount, 3200);
  assert.equal(restored.memberName, "دیگر");
  assert.equal(restored.note, "bنوٹ/b");
  assert.ok(restored.createdAtMs && restored.createdAtMs > 0);

  assert.equal(result.data.members.length, 1);
  assert.equal(result.data.members[0].name, "iوالد صاحب/i");
  assert.equal(result.data.members[0].role, "رکن");
  assert.equal(result.data.members[0].inviteCode, "SB-FAM-4109");
  assert.equal(result.data.members[0].active, false);
  assert.equal(result.data.members[0].permissions.canViewJama, false);
  assert.equal(result.data.members[0].permissions.canAddJama, true);

  assert.equal(result.data.archivedMonths.length, 1);
  assert.equal(result.data.archivedMonths[0].closingBaqi, 4000);
});

test("an invalid month key falls back to the current month and totals follow entries", () => {
  const result = parseLedgerBackup(
    JSON.stringify({
      monthKey: "not-a-month",
      entries: [
        { id: "x", type: "jama", title: "جمع", amount: 9000 },
        { id: "y", type: "kharcha", title: "خرچ", amount: 4000 },
      ],
    })
  );

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.match(result.data.monthKey, /^\d{4}-\d{2}$/);
  assert.equal(result.data.monthLabel.length > 0, true);
  assert.equal(result.data.totals.totalBaqi, 5000);
  assert.equal(result.data.members.length, 0);
  assert.equal(result.data.archivedMonths.length, 0);
});
