import test from "node:test";
import assert from "node:assert/strict";
import { suggestCategory, overrideCategory } from "./smartCategories";

test("suggestCategory returns a deterministic category and reasoning", () => {
  const suggestion = suggestCategory("راشن اور کچن کی خریداری", "kharcha");
  assert.equal(suggestion.category, "راشن و کچن");
  assert.ok(suggestion.reasoning.length > 0);
  assert.ok(suggestion.confidence >= 0 && suggestion.confidence <= 1);
});

test("suggestCategory confidence is between 0 and 1 for varied inputs", () => {
  const inputs = [
    ["بل بجلی گیس", "kharcha"],
    ["تنخواہ سے جمع ہوا", "jama"],
    ["کچاس", "kharcha"],
  ];
  for (const [text, type] of inputs) {
    const suggestion = suggestCategory(text, type as "jama" | "kharcha");
    assert.ok(suggestion.confidence >= 0 && suggestion.confidence <= 1, text);
  }
});

test("overrideCategory replaces category with full confidence", () => {
  const original = suggestCategory("کچاس", "kharcha");
  const overridden = overrideCategory(original, "بلز (بجلی/گیس)");
  assert.equal(overridden.category, "بلز (بجلی/گیس)");
  assert.equal(overridden.confidence, 1.0);
});
