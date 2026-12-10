// صوتی بقیہ — فزی میچ کے یونٹ ٹیسٹ

import test from "node:test";
import assert from "node:assert/strict";

import { bestLabelMatch, editDistance, similarity } from "./fuzzyMatch";
import { SMART_CATEGORIES } from "./smartCategories";

test("edit distance is exact for simple pairs", () => {
  assert.equal(editDistance("راشن", "راشن"), 0);
  assert.equal(editDistance("راشن", "راشں"), 1);
});

test("similarity is 1 for identical text and lower for different text", () => {
  assert.equal(similarity("چھوٹا بھائی", "چھوٹا بھائی"), 1);
  assert.ok(similarity("چھوٹا بھائی", "بڑا بھائی") < 0.8);
});

test("member name with a wrong letter still matches the family member", () => {
  const match = bestLabelMatch("چھوتا بھائی", ["بڑا بھائی", "چھوٹا بھائی"]);
  assert.ok(match);
  assert.equal(match.value, "چھوٹا بھائی");
  assert.ok(match.score >= 0.72);
});

test("Roman Urdu member name matches the Urdu member name", () => {
  const match = bestLabelMatch("chota bhai", ["چھوٹا بھائی", "بڑا بھائی"]);
  assert.ok(match);
  assert.equal(match.value, "چھوٹا بھائی");
});

test("category typo matches the existing smart category", () => {
  const match = bestLabelMatch("راشں و کچن", SMART_CATEGORIES);
  assert.ok(match);
  assert.equal(match.value, "راشن و کچن");
});

test("amount-only text is never fuzzy matched", () => {
  assert.equal(bestLabelMatch("3200", ["3200", "راشن"]), null);
  assert.equal(bestLabelMatch("۳۲۰۰", ["راشن"]), null);
  assert.equal(bestLabelMatch("", ["راشن"]), null);
});

test("unrelated text returns no match", () => {
  assert.equal(bestLabelMatch("بجلی کا بل", ["راشن و کچن"], 0.72), null);
});

test("similar existing title is found for a warning", () => {
  const match = bestLabelMatch("راشن کا خرچ", [
    "راشن کا خرچہ",
    "پیٹرول",
    "بجلی کا بل",
  ], 0.86);
  assert.ok(match);
  assert.equal(match.value, "راشن کا خرچہ");
});

test("clearly different title is not flagged", () => {
  assert.equal(bestLabelMatch("اسکول کی فیس", ["پیٹرول", "دوائی"], 0.86), null);
});
