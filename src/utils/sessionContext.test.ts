// صوتی بقیہ — سیشن کانٹیکسٹ کے یونٹ ٹیسٹ
// اہم: کوئی ٹیسٹ ڈسک یا نیٹ ورک استعمال نہیں کرتا۔

import test from "node:test";
import assert from "node:assert/strict";

import {
  SESSION_MAX_TURNS,
  SESSION_TTL_MS,
  clearSessionContext,
  detectSessionReference,
  getLastSavedEntry,
  getSessionTurns,
  recordSessionTurn,
  rememberSavedEntry,
  resolveSessionReference,
} from "./sessionContext";

const MINUTE = 60_000;

test("session limits are 6 turns and 10 minutes", () => {
  assert.equal(SESSION_MAX_TURNS, 6);
  assert.equal(SESSION_TTL_MS, 10 * MINUTE);
});

test("only the last 6 turns are kept", () => {
  clearSessionContext();
  const t0 = 1_000_000;
  for (let i = 0; i < 9; i++) {
    recordSessionTurn({ kind: "other", title: `بات ${i}` }, t0 + i);
  }
  const turns = getSessionTurns(t0 + 9);
  assert.equal(turns.length, 6);
  assert.equal(turns[0].title, "بات 3");
  assert.equal(turns[5].title, "بات 8");
});

test("turns expire after 10 minutes", () => {
  clearSessionContext();
  const t0 = 2_000_000;
  recordSessionTurn({ kind: "query" }, t0);
  assert.equal(getSessionTurns(t0 + SESSION_TTL_MS).length, 1);
  assert.equal(getSessionTurns(t0 + SESSION_TTL_MS + 1).length, 0);
});

test("turns never store an amount", () => {
  clearSessionContext();
  const turn = recordSessionTurn({
    kind: "entry",
    entryType: "kharcha",
    memberName: "چھوٹا بھائی",
    title: "راشن",
  });
  assert.equal("amount" in turn, false);
  assert.equal(/amount|3200|5000/.test(JSON.stringify(turn)), false);
});

test("saved entry summary never contains an amount", () => {
  clearSessionContext();
  rememberSavedEntry({
    entryId: "e1",
    entryType: "kharcha",
    memberName: "چھوٹا بھائی",
    title: "راشن",
  });
  const saved = getLastSavedEntry();
  assert.ok(saved);
  assert.equal("amount" in saved, false);
  assert.equal(JSON.stringify(saved).includes("3200"), false);
});

test("«usne» is a member reference", () => {
  assert.equal(detectSessionReference("usne 2000 kharch kiye"), "member");
  assert.equal(detectSessionReference("اس نے 5000 جمع کیے"), "member");
});

test("«پچھلا اندراج» is an entry reference", () => {
  assert.equal(detectSessionReference("پچھلا اندراج حذف کرو"), "entry");
  assert.equal(detectSessionReference("pichla entry dikhao"), "entry");
});

test("«پچھلے مہینے» is a date, not an entry reference", () => {
  assert.equal(detectSessionReference("پچھلے مہینے کا خرچ"), "none");
  assert.equal(detectSessionReference("اس مہینے کا خرچ"), "none");
});

test("«dobara» points to the previous entry", () => {
  assert.equal(detectSessionReference("dobara likho"), "entry");
});

test("«اُس نے» uses the last saved member name", () => {
  clearSessionContext();
  const t0 = 3_000_000;
  rememberSavedEntry(
    {
      entryId: "e7",
      entryType: "kharcha",
      memberName: "چھوٹا بھائی",
      title: "راشن",
    },
    t0
  );
  const out = resolveSessionReference("usne 5000 rupay kharch kiye", t0 + 1000);
  assert.equal(out.reference, "member");
  assert.equal(out.memberName, "چھوٹا بھائی");
  assert.ok(out.text.startsWith("چھوٹا بھائی"));
  assert.ok(out.noteUrdu.includes("چھوٹا بھائی"));
});

test("«اُس نے» without session context says so and changes nothing", () => {
  clearSessionContext();
  const out = resolveSessionReference("usne 500 rupay kharch kiye");
  assert.equal(out.reference, "member");
  assert.equal(out.memberName, undefined);
  assert.equal(out.text, "usne 500 rupay kharch kiye");
  assert.ok(out.noteUrdu.includes("نہیں ملا"));
});

test("«پچھلا اندراج» returns the saved entry id and title", () => {
  clearSessionContext();
  const t0 = 4_000_000;
  rememberSavedEntry(
    {
      entryId: "e9",
      entryType: "jama",
      memberName: "بڑا بھائی",
      title: "تنخواہ",
    },
    t0
  );
  const out = resolveSessionReference("پچھلا اندراج دکھاؤ", t0 + 500);
  assert.equal(out.reference, "entry");
  assert.equal(out.entryId, "e9");
  assert.ok(out.noteUrdu.includes("تنخواہ"));
  assert.equal(/\d/.test(out.noteUrdu), false);
});

test("«پچھلا اندراج» without a saved entry is reported honestly", () => {
  clearSessionContext();
  const out = resolveSessionReference("پچھلا اندراج دکھاؤ");
  assert.equal(out.reference, "entry");
  assert.equal(out.entryId, undefined);
  assert.ok(out.noteUrdu.includes("نہیں ملا"));
});

test("saved entry is forgotten after 10 minutes", () => {
  clearSessionContext();
  const t0 = 5_000_000;
  rememberSavedEntry(
    { entryId: "e1", entryType: "kharcha", memberName: "امی", title: "دوائی" },
    t0
  );
  assert.ok(getLastSavedEntry(t0 + SESSION_TTL_MS));
  assert.equal(getLastSavedEntry(t0 + SESSION_TTL_MS + 1), null);
});

test("normal text has no reference", () => {
  assert.equal(detectSessionReference("بجلی کا بل 4500"), "none");
  assert.equal(detectSessionReference(""), "none");
});

test("clear removes all in-memory context", () => {
  clearSessionContext();
  rememberSavedEntry({
    entryId: "e3",
    entryType: "kharcha",
    memberName: "امی",
    title: "سبزی",
  });
  clearSessionContext();
  assert.equal(getSessionTurns().length, 0);
  assert.equal(getLastSavedEntry(), null);
});
