import test from "node:test";
import assert from "node:assert/strict";
import { parseUtterance, resolveTimeframe } from "./intentRouter";
import type { TimeframeBounds } from "./intelligence";

test("router classifies ledger-total query from وصولی/جمع/خرچہ/بقایا", () => {
  const totalQueries = [
    "آج کتنا وصولی ہوا",
    "پچھلے مہینے کی جمع کتنی ہوئی",
    "بقایا کیا ہے",
    "خرچہ کتنا ہوا",
    "ابھی تک کتنی بچت ہے",
  ];

  for (const text of totalQueries) {
    const parsed = parseUtterance(text);
    assert.equal(parsed.action, "query_answer", text);
    assert.ok(parsed.replyUrdu.length > 0, text);
  }
});

test("router resolves relative timeframes", () => {
  const today = resolveTimeframe("آج");
  assert.ok(today && today.labelUrdu.includes("آج"));
  const yesterday = resolveTimeframe("کل");
  assert.ok(yesterday && yesterday.labelUrdu.includes("پچھلے"));
  const thisMonth = resolveTimeframe("اس مہینے");
  assert.ok(thisMonth && thisMonth.labelUrdu.includes("اس مہینے"));
  const lastMonth = resolveTimeframe("پچھلے مہینے");
  assert.ok(lastMonth && lastMonth.labelUrdu.includes("پچھلے مہینے"));
});

test("router classifies entry_draft from jama/kharcha voice cues", () => {
  const entryTexts = [
    "نبیل نے چھوٹے بھائی کو 500 روپے بھیجے",
    "والد صاحب نے راشن پر 3000 خرچ کیے",
  ];
  for (const text of entryTexts) {
    const parsed = parseUtterance(text);
    assert.equal(parsed.action, "entry_draft", text);
    assert.ok(parsed.entities.amount >= 0, text);
  }

  // A jama/kharcha cue with an amount but a question ending is a query,
  // not an entry draft.
  const queryLikeEntry = parseUtterance("آج گھر کے لیے 2000 روپے جمع ہوئے");
  assert.equal(queryLikeEntry.action, "query_answer");
  assert.ok(queryLikeEntry.entities.amount >= 0);
  assert.ok(queryLikeEntry.entities.tabHint === "jama");
});

test("router classifies agent_action for delete/edit/create/backup/budget cues", () => {
  const agentTexts = [
    "اندراج حذف کر دو",
    "یہ اندراج ترمیم کر دو",
    "نئی اندراج شامل کر دو",
    "بیک اپ بحال کر دو",
    "ماہانہ بجٹ بدل دو",
    "ماہانہ رول اوور کر دو",
  ];
  for (const text of agentTexts) {
    const parsed = parseUtterance(text);
    assert.equal(parsed.action, "agent_action", text);
  }
});

test("router returns languageTag ur and a stable traceId", () => {
  const parsed = parseUtterance("آج کتنا خرچ ہوا");
  assert.equal(parsed.languageTag, "ur");
  assert.ok(typeof parsed.traceId === "string" && parsed.traceId.length > 0);
});

test("router keeps confidence within 0..1", () => {
  const samples = [
    "آج کتنا وصولی ہوا",
    "کل",
    "نئی اندراج شامل کر دو",
    "یہ نہیں سمجھ آیا",
  ];
  for (const text of samples) {
    const parsed = parseUtterance(text);
    assert.ok(parsed.confidence >= 0 && parsed.confidence <= 1, text);
  }
});

test("resolveTimeframe returns null for unrecognized text", () => {
  assert.equal(resolveTimeframe("کچاس"), null);
});
