import test from "node:test";
import assert from "node:assert/strict";
import {
  INITIAL_ENTRIES,
  INITIAL_MEMBERS,
  ArchivedMonth,
  buildLedgerBackupJson,
} from "./ledger";
import {
  MAX_BACKUP_FILE_BYTES,
  parseLedgerBackup,
  previewLedgerBackup,
} from "./backup";

const DEMO_ENTRIES = [
  {
    id: "1",
    type: "jama" as const,
    title: "سعودیہ سے ماہانہ رقم منتقلی",
    amount: 85000,
    memberName: "بڑے بھائی (سعودیہ)",
    dateTime: "20 نومبر، شام 4:15",
    note: "گھر کے ماہانہ اخراجات اور راشن کے لیے بھیجے",
    createdAtMs: 1700496900000,
  },
  {
    id: "2",
    type: "jama" as const,
    title: "تنخواہ / ذاتی جمع",
    amount: 65000,
    memberName: "نبیل",
    dateTime: "18 نومبر، دوپہر 1:30",
    note: "اس مہینے کی تنخواہ میں سے گھر کے کھاتے میں جمع",
    createdAtMs: 1700314200000,
  },
  {
    id: "3",
    type: "kharcha" as const,
    title: "ماہانہ گروسری اور راشن",
    amount: 24500,
    memberName: "والد صاحب",
    dateTime: "20 نومبر، شام 6:05",
    note: "آٹا، چاول، گھی اور کچن کا سامان خریدا",
    createdAtMs: 1700503500000,
  },
  {
    id: "4",
    type: "kharcha" as const,
    title: "بجلی و گیس کے بل",
    amount: 14800,
    memberName: "چھوٹا بھائی",
    dateTime: "19 نومبر، صبح 11:20",
    note: "دیے گئے پیسوں میں سے گھر کے بل ادا کیے",
    createdAtMs: 1700392800000,
  },
  {
    id: "5",
    type: "kharcha" as const,
    title: "دوائیاں اور کلینک",
    amount: 6200,
    memberName: "وائف",
    dateTime: "17 نومبر، رات 8:40",
    note: "امی جان کی ماہانہ دوائیاں منگوائیں",
    createdAtMs: 1700253600000,
  },
];

const archive: ArchivedMonth = {
  id: "2026-10-1",
  monthKey: "2026-10",
  monthLabel: "اکتوبر 2026",
  totalJama: 10000,
  totalKharcha: 4000,
  closingBaqi: 6000,
  entriesCount: 1,
  entries: [DEMO_ENTRIES[0]],
  archivedAtMs: 1761955200000,
  archivedDateText: "1 نومبر، شام 6:00",
};

test("a JSON backup built by buildLedgerBackupJson restores exactly", () => {
  const json = buildLedgerBackupJson(
    "2026-11",
    "نومبر 2026",
    50000,
    DEMO_ENTRIES,
    INITIAL_MEMBERS,
    [archive]
  );

  const result = parseLedgerBackup(json);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.data.monthKey, "2026-11");
  assert.equal(result.data.monthLabel, "نومبر 2026");
  assert.equal(result.data.monthlyBudget, 50000);
  assert.equal(result.data.entries.length, DEMO_ENTRIES.length);
  assert.deepEqual(
    result.data.entries.map((e) => e.id),
    DEMO_ENTRIES.map((e) => e.id)
  );
  assert.deepEqual(
    result.data.entries.map((e) => e.amount),
    DEMO_ENTRIES.map((e) => e.amount)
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

test("unsafe ids and invite codes are replaced with rule-valid values", () => {
  const raw = JSON.stringify({
    version: "1.2.3",
    entries: [
      { id: "../evil/id", type: "jama", title: "جمع", amount: 100 },
    ],
    members: [
      { id: "bad id!", name: "والد صاحب", inviteCode: "bad code!" },
    ],
    archivedMonths: [
      { id: "bad/archive", monthLabel: "اکتوبر 2026", entries: [] },
    ],
  });

  const result = parseLedgerBackup(raw);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.schemaVersion, "1.2.3");
  assert.match(result.data.entries[0].id, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.match(result.data.members[0].id, /^[a-zA-Z0-9_-]{1,128}$/);
  assert.match(result.data.members[0].inviteCode, /^[A-Z0-9-]{4,32}$/);
  assert.match(result.data.archivedMonths[0].id, /^[a-zA-Z0-9_-]{1,128}$/);

  const preview = previewLedgerBackup(raw);
  assert.equal(preview.ok, true);
  assert.equal(preview.version, "1.2.3");
});

test("the backup size limit counts UTF-8 bytes, not characters", () => {
  const multibyte = "é".repeat(Math.ceil(MAX_BACKUP_FILE_BYTES / 2) + 16);
  assert.ok(multibyte.length < MAX_BACKUP_FILE_BYTES);
  const result = parseLedgerBackup(multibyte);
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /5 MB/);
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

test("oversized backups report the rows dropped by the cap", () => {
  const manyEntries = Array.from({ length: 1005 }, (_, index) => ({
    id: `bulk-${index}`,
    type: "jama",
    title: `اندراج ${index}`,
    amount: 100,
    memberName: "نبیل",
    dateTime: "1 دسمبر 2026",
    createdAtMs: 1_700_000_000_000,
  }));

  const result = parseLedgerBackup(
    JSON.stringify({
      schemaVersion: "1.0.0",
      entries: manyEntries,
      members: [],
      archivedMonths: [],
    })
  );

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.entries.length, 1000);
  assert.equal(result.data.skippedEntries, 5);
});
