import test from "node:test";
import assert from "node:assert/strict";
import {
  ArchivedMonth,
  MAX_ARCHIVED_MONTHS,
  buildLedgerBackupJson,
} from "./ledger";
import { INITIAL_ENTRIES, INITIAL_MEMBERS } from "../../test/fixtures/ledgerFixtures";
import {
  MAX_ARCHIVE_RESTORE_ENTRIES,
  MAX_BACKUP_ARCHIVES,
  MAX_BACKUP_ENTRIES,
  MAX_BACKUP_FILE_BYTES,
  MAX_BATCH_WRITES,
  chunkWrites,
  entryUpdateFields,
  memberUpdateFields,
  parseLedgerBackup,
  planLedgerRestore,
  previewLedgerBackup,
  upsertById,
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

function archiveRow(index: number) {
  const month = (index % 12) + 1;
  const year = 2020 + Math.floor(index / 12);
  return {
    id: `arc-${index}`,
    monthKey: `${year}-${String(month).padStart(2, "0")}`,
    monthLabel: `محفوظ مہینہ ${index}`,
    totalJama: 1000 + index,
    totalKharcha: 400,
    closingBaqi: 600 + index,
    archivedAtMs: 1_700_000_000_000 + index,
    archivedDateText: "1 دسمبر 2026",
    entries: [] as unknown[],
  };
}

const ONE_VALID_ENTRY = {
  id: "e1",
  type: "jama",
  title: "جمع",
  amount: 100,
  memberName: "نبیل",
  dateTime: "1 دسمبر 2026",
  createdAtMs: 1_700_000_000_000,
};

function backupWith(overrides: Record<string, unknown>): string {
  return JSON.stringify({
    monthKey: "2026-11",
    monthLabel: "نومبر 2026",
    entries: [ONE_VALID_ENTRY],
    members: [],
    archivedMonths: [],
    ...overrides,
  });
}

test("30+ archived months restore intact instead of being sliced at 24", () => {
  const archives = Array.from({ length: 35 }, (_, index) => archiveRow(index));
  const raw = backupWith({ archivedMonths: archives });

  const result = parseLedgerBackup(raw);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.archivedMonths.length, 35);
  assert.deepEqual(
    result.data.archivedMonths.map((archive) => archive.id),
    archives.map((archive) => archive.id)
  );

  const preview = previewLedgerBackup(raw);
  assert.equal(preview.ok, true);
  assert.equal(preview.counts?.archives, 35);
});

test("the backup archive cap is independent of the UI retention (UI keeps 60)", () => {
  assert.ok(
    MAX_BACKUP_ARCHIVES > MAX_ARCHIVED_MONTHS,
    "a backup must not be capped by the UI retention"
  );
});

test("backups with more than the UI's 60 months restore in full", () => {
  const count = MAX_ARCHIVED_MONTHS + 30; // e.g. 90 archived months
  const archives = Array.from({ length: count }, (_, index) => archiveRow(index));
  const result = parseLedgerBackup(backupWith({ archivedMonths: archives }));

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.archivedMonths.length, count);
});

test("more archived months than the app keeps is rejected loudly, not sliced", () => {
  const archives = Array.from({ length: MAX_BACKUP_ARCHIVES + 1 }, (_, index) =>
    archiveRow(index)
  );
  const result = parseLedgerBackup(backupWith({ archivedMonths: archives }));

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, new RegExp(String(MAX_BACKUP_ARCHIVES)));
  assert.match(result.error, /کچھ بھی بحال نہیں/);
});

test("too many entries is rejected loudly instead of silently dropping the tail", () => {
  const entries = Array.from({ length: MAX_BACKUP_ENTRIES + 1 }, (_, index) => ({
    ...ONE_VALID_ENTRY,
    id: `bulk-${index}`,
  }));
  const result = parseLedgerBackup(backupWith({ entries }));

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, new RegExp(String(MAX_BACKUP_ENTRIES)));

  // Exactly at the cap is still a valid backup.
  const atCap = parseLedgerBackup(
    backupWith({ entries: entries.slice(0, MAX_BACKUP_ENTRIES) })
  );
  assert.equal(atCap.ok, true);
  if (!atCap.ok) return;
  assert.equal(atCap.data.entries.length, MAX_BACKUP_ENTRIES);
});

test("an archive with more entries than the rules accept is rejected loudly", () => {
  // firestore.rules: isValidFamilyArchive enforces data.entries.size() <= 1000.
  assert.equal(MAX_ARCHIVE_RESTORE_ENTRIES, 1000);
  const archive = archiveRow(0);
  archive.entries = Array.from({ length: 1001 }, () => ONE_VALID_ENTRY);
  const result = parseLedgerBackup(backupWith({ archivedMonths: [archive] }));

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /1001/);
});

test("repeating a restore is idempotent: no creates, no deletions, archives kept", () => {
  const archives = Array.from({ length: 32 }, (_, index) => archiveRow(index));
  const raw = backupWith({
    archivedMonths: archives,
    members: [
      {
        id: "mem-1",
        name: "نبیل",
        role: "رکن",
        joinedAt: "1 دسمبر 2026",
        inviteCode: "SB-FAM-AB23",
        active: true,
        permissions: {},
      },
    ],
  });
  const parsed = parseLedgerBackup(raw);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const data = parsed.data;

  // First restore into an empty family: everything is a create.
  const first = planLedgerRestore(data, {
    entryIds: [],
    memberIds: [],
    archiveIds: [],
  });
  assert.equal(first.entryCreates.length, data.entries.length);
  assert.equal(first.entryUpdates.length, 0);
  assert.equal(first.archiveCreates.length, 32);
  assert.equal(first.archiveSkips.length, 0);
  assert.equal(first.memberCreates.length, 1);
  assert.deepEqual(first.extras, { entries: [], members: [], archives: [] });

  // Second restore over the same documents: zero creates, zero deletions.
  const second = planLedgerRestore(data, {
    entryIds: data.entries.map((entry) => entry.id),
    memberIds: data.members.map((member) => member.id),
    archiveIds: data.archivedMonths.map((archive) => archive.id),
  });
  assert.equal(second.entryCreates.length, 0);
  assert.equal(second.entryUpdates.length, data.entries.length);
  assert.equal(second.memberCreates.length, 0);
  assert.equal(second.memberUpdates.length, 1);
  assert.equal(second.archiveCreates.length, 0);
  assert.equal(second.archiveSkips.length, 32);
  assert.deepEqual(second.extras, { entries: [], members: [], archives: [] });
});

test("documents missing from the backup are reported as extras, never planned for deletion", () => {
  const raw = backupWith({ archivedMonths: [archiveRow(0)] });
  const parsed = parseLedgerBackup(raw);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const plan = planLedgerRestore(parsed.data, {
    entryIds: ["e1", "cloud-only-entry"],
    memberIds: ["cloud-only-member"],
    archiveIds: ["cloud-only-archive"],
  });
  assert.deepEqual(plan.extras, {
    entries: ["cloud-only-entry"],
    members: ["cloud-only-member"],
    archives: ["cloud-only-archive"],
  });

  const preview = previewLedgerBackup(
    raw,
    ["e1", "cloud-only-entry"],
    ["cloud-only-member"],
    ["cloud-only-archive"]
  );
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.extras, { entries: 1, members: 1, archives: 1 });
  assert.ok(
    (preview.conflicts || []).some((conflict) => /محفوظ رہیں گے/.test(conflict))
  );
  // Overlaps are reported as upserts, not overwrites.
  assert.ok(
    (preview.conflicts || []).some((conflict) => /upsert/.test(conflict))
  );
});

test("update payloads never carry immutable createdAt-style fields", () => {
  const parsed = parseLedgerBackup(
    backupWith({
      members: [
        {
          id: "mem-1",
          name: "نبیل",
          role: "رکن",
          joinedAt: "1 دسمبر 2026",
          inviteCode: "SB-FAM-AB23",
          active: true,
          permissions: {},
        },
      ],
    })
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.deepEqual(
    Object.keys(entryUpdateFields(parsed.data.entries[0])).sort(),
    ["amount", "memberName", "note", "title", "type"]
  );
  assert.deepEqual(
    Object.keys(memberUpdateFields(parsed.data.members[0])).sort(),
    ["active", "inviteCode", "name", "permissions"]
  );

  // firestore.rules:352-371 treats these as immutable on entries (any change is
  // outside hasOnly([...]) and createdAt has an explicit equality check).
  const entryFields = entryUpdateFields(parsed.data.entries[0]);
  for (const immutableField of ["createdAt", "createdAtMs", "dateTime", "id", "ownerUid"]) {
    assert.equal(immutableField in entryFields, false, immutableField);
  }
  const memberFields = memberUpdateFields(parsed.data.members[0]);
  for (const immutableField of ["createdAt", "id", "ownerUid", "role", "joinedAt"]) {
    assert.equal(immutableField in memberFields, false, immutableField);
  }
});

test("local state upsert keeps existing rows unless a replace is requested", () => {
  const existing = [
    { id: "a", value: 1 },
    { id: "b", value: 2 },
  ];
  const incoming = [
    { id: "a", value: 9 },
    { id: "c", value: 3 },
  ];

  const merged = upsertById(existing, incoming, false);
  assert.deepEqual(merged.map((row) => row.id), ["a", "b", "c"]);
  assert.equal(merged.find((row) => row.id === "a")?.value, 9);
  assert.equal(merged.find((row) => row.id === "b")?.value, 2);

  assert.deepEqual(
    upsertById(existing, incoming, true).map((row) => row.id),
    ["a", "c"]
  );
});

test("write chunks never exceed Firestore's 500-write batch limit", () => {
  const entries = Array.from({ length: 650 }, (_, index) => ({
    ...ONE_VALID_ENTRY,
    id: `bulk-${index}`,
  }));
  const parsed = parseLedgerBackup(backupWith({ entries }));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const plan = planLedgerRestore(parsed.data, {
    entryIds: [],
    memberIds: [],
    archiveIds: [],
  });
  assert.ok(plan.entryCreates.length >= 600);

  const chunks = chunkWrites(plan.entryCreates);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= MAX_BATCH_WRITES));
  assert.ok(chunks.every((chunk) => chunk.length > 0));
  assert.equal(
    chunks.reduce((total, chunk) => total + chunk.length, 0),
    plan.entryCreates.length
  );

  // A caller cannot raise the chunk size above the hard Firestore limit.
  const clamped = chunkWrites(Array.from({ length: 1200 }, (_, index) => index), 5000);
  assert.ok(clamped.every((chunk) => chunk.length <= MAX_BATCH_WRITES));
  assert.equal(
    clamped.reduce((total, chunk) => total + chunk.length, 0),
    1200
  );

  // Deleting extras uses the same helper, so the limit holds there too.
  const deleteChunks = chunkWrites(
    Array.from({ length: 1001 }, (_, index) => `extra-${index}`)
  );
  assert.ok(deleteChunks.every((chunk) => chunk.length <= MAX_BATCH_WRITES));
});

test("restored members always get a non-empty joinedAt for the rules", () => {
  const backup = {
    version: "1.0.0",
    monthKey: "2026-12",
    monthLabel: "دسمبر 2026",
    monthlyBudget: 0,
    entries: [
      {
        id: "e1",
        type: "jama",
        title: "تنخواہ",
        amount: 5000,
        memberName: "نبیل",
        dateTime: "1 دسمبر",
      },
    ],
    members: [{ id: "m1", name: "نبیل", role: "رکن", inviteCode: "SB-FAM-AAAABBBB" }],
    archivedMonths: [],
  };
  const parsed = parseLedgerBackup(JSON.stringify(backup));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.members[0].joinedAt, "شروع سے فعال");
});
