import test from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";

import { exportLedgerCsv, type LedgerEntry } from "./ledger";

const SEED = 20261229;
const RUNS = 100;

const FORMULA_START = /^[=+\-@\t\r]/;

// Minimal RFC-4180 parser used only to read the exporter's own output back.
function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// Mirrors the exporter's contract: trim, and prefix a quote for formula starts.
function expectedCell(raw: string): string {
  const trimmed = raw.trim();
  const formula = /^[=+\-@]/.test(trimmed) || /^[\t\r]/.test(raw);
  return formula ? `'${raw}` : trimmed;
}

const CELL_PARTS = [
  "جمع",
  "خرچ",
  "راشن",
  "بجلی",
  "نبیل",
  "والد صاحب",
  " ",
  "،",
  "a",
  "1",
  "-",
  "+",
  "=",
  "@",
  '"',
  ",",
  "\n",
  "\t",
  "\r",
];

const cellArb = fc
  .array(fc.constantFrom(...CELL_PARTS), { maxLength: 10 })
  .map((parts) => parts.join(""));

const entryArb = (title: string): LedgerEntry => ({
  id: "entry-1",
  type: "jama",
  title,
  amount: 1000,
  memberName: "نبیل",
  dateTime: "1 دسمبر، 9:00 AM",
  note: "",
  createdAtMs: 1_800_000_000_000,
});

const entriesArb = fc
  .array(
    fc.record({
      title: cellArb,
      amount: fc.integer({ min: 0, max: 100_000_000 }),
      memberName: cellArb,
      dateTime: cellArb,
      note: cellArb,
    }),
    { maxLength: 8 }
  )
  .map((rows) =>
    rows.map(
      (row, index): LedgerEntry => ({
        id: `entry-${index}`,
        type: index % 2 === 0 ? "jama" : "kharcha",
        title: row.title,
        amount: row.amount,
        memberName: row.memberName,
        dateTime: row.dateTime,
        note: row.note,
        createdAtMs: 1_800_000_000_000,
      })
    )
  );

test("property: every CSV row has six columns and one row per entry", () => {
  fc.assert(
    fc.property(entriesArb, (entries) => {
      const rows = parseCsv(exportLedgerCsv(entries, []));
      assert.equal(rows.length, entries.length + 1);
      for (const row of rows) assert.equal(row.length, 6);
    }),
    { numRuns: RUNS, seed: SEED }
  );
});

test("property: CSV cells neutralize formula starts and round-trip exactly", () => {
  fc.assert(
    fc.property(cellArb, (cell) => {
      const rows = parseCsv(exportLedgerCsv([entryArb(cell)], []));
      const parsed = rows[1][3];
      assert.equal(parsed, expectedCell(cell));

      const rawStartsFormula = FORMULA_START.test(cell.trim()) || /^[\t\r]/.test(cell);
      if (rawStartsFormula) {
        assert.ok(parsed.startsWith("'"), `formula prefix missing: ${JSON.stringify(parsed)}`);
        assert.ok(
          !FORMULA_START.test(parsed),
          `formula character leaked: ${JSON.stringify(parsed)}`
        );
      }
    }),
    { numRuns: RUNS, seed: SEED }
  );
});

test("CSV escaping keeps quotes, commas and newlines inside a single cell", () => {
  const nasty = 'a,b "c"\nd';
  const rows = parseCsv(exportLedgerCsv([entryArb(nasty)], []));
  assert.equal(rows[1][3], nasty);
  assert.equal(rows[1].length, 6);
});

test("CSV formula injection is neutralized for every documented prefix", () => {
  for (const cell of ["=SUM(A1)", "+1", "-1", "@cmd", "\tx", "\rx"]) {
    const rows = parseCsv(exportLedgerCsv([entryArb(cell)], []));
    const parsed = rows[1][3];
    assert.equal(parsed, `'${cell}`);
    assert.ok(!FORMULA_START.test(parsed), `leaked: ${JSON.stringify(parsed)}`);
  }
});

test("CSV output keeps Urdu text and the BOM for Excel", () => {
  const csv = exportLedgerCsv([entryArb("چائے کا خرچ")], []);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("چائے کا خرچ"));
});
