// صوتی بقیہ — 50 جملوں کا صوتی ٹیسٹ
// کوئی مائیک، نیٹ ورک یا AI نہیں۔ صرف نارملائزر + پارسر + سیشن حوالہ۔

import test from "node:test";
import assert from "node:assert/strict";

import {
  VOICE_TEST_SENTENCES,
  runVoiceTestSet,
} from "../../test/fixtures/voiceTestSet";

test("the voice test set has exactly 50 sentences", () => {
  assert.equal(VOICE_TEST_SENTENCES.length, 50);
  const ids = new Set(VOICE_TEST_SENTENCES.map((s) => s.id));
  assert.equal(ids.size, 50);
});

test("every sentence has a non-empty expectation or a reference", () => {
  for (const s of VOICE_TEST_SENTENCES) {
    assert.ok(s.text.trim().length > 0, `جملہ ${s.id} خالی ہے`);
    const hasExpectation =
      typeof s.expect.amount === "number" ||
      typeof s.expect.type === "string" ||
      typeof s.expect.reference === "string" ||
      typeof s.expect.kind === "string";
    assert.ok(hasExpectation, `جملہ ${s.id} کی توقع نہیں لکھی`);
  }
});

test("all 50 sentences pass normalization, parsing and reference detection", () => {
  const result = runVoiceTestSet();
  const detail = result.failures
    .map((f) => `#${f.id} «${f.text}» → ${f.why}`)
    .join("\n");
  assert.equal(result.total, 50);
  assert.equal(result.failures.length, 0, `ناکام جملے:\n${detail}`);
});
