// صوتی بقیہ — اردو/رومن اردو نارملائزر کے یونٹ ٹیسٹ

import test from "node:test";
import assert from "node:assert/strict";

import {
  chooseBestAlternative,
  normalizeUrduChars,
  normalizeVoiceText,
} from "./urduNormalizer";
import { extractSafeAmount, parseVoiceCommand } from "./ledger";

test("Urdu letters are folded to one standard shape", () => {
  assert.equal(normalizeUrduChars("كي"), "کی");
  assert.equal(normalizeUrduChars("خانة"), "خانہ");
  assert.equal(normalizeUrduChars("آٹا"), "اٹا");
});

test("diacritics and tatweel are removed", () => {
  assert.equal(normalizeUrduChars("کَھاـرچ"), "کھارچ");
});

test("Urdu and Arabic digits become plain digits", () => {
  assert.equal(normalizeVoiceText("۳۲۰۰ روپے").text, "3200 روپے");
  assert.equal(normalizeVoiceText("٥٠٠٠ روپے").text, "5000 روپے");
});

test("Roman Urdu sentence becomes Urdu and keeps the amount", () => {
  const out = normalizeVoiceText(
    "chote bhai ne teen hazar do so rupay rashan par kharch kiye"
  );
  assert.equal(out.language, "roman");
  assert.ok(out.romanTokensMapped >= 5);
  assert.ok(out.text.includes("چھوٹے"));
  assert.ok(out.text.includes("راشن"));
  assert.ok(out.text.includes("خرچ"));
});

test("mixed Urdu + Roman input is normalized without losing Urdu words", () => {
  const out = normalizeVoiceText("بڑے بھائی ne 50000 rupay jama kiye");
  assert.equal(out.language, "mixed");
  assert.ok(out.text.includes("بڑے بھائی"));
  assert.ok(out.text.includes("50000"));
  assert.ok(out.text.includes("جمع"));
});

test("unknown English words are kept as they are", () => {
  const out = normalizeVoiceText("school fees 2500");
  assert.ok(out.text.includes("اسکول"));
  assert.ok(out.text.includes("فیس"));
  assert.ok(out.text.includes("2500"));
});

test("normalizer changes words only and never adds digits", () => {
  assert.equal(normalizeVoiceText("").text, "");
  const out = normalizeVoiceText("kharcha likh do");
  assert.equal(/\d/.test(out.text), false);
  assert.ok(out.text.includes("خرچ"));
  // "do" (فعل) کو ہندسے میں نہیں بدلا گیا۔
  assert.ok(out.text.includes("do"));
});

test("normalized Roman Urdu is understood by the verified ledger parser", () => {
  const out = normalizeVoiceText(
    "chote bhai ne teen hazar do so rupay rashan par kharch kiye"
  );
  const parsed = parseVoiceCommand(out.text);
  assert.ok(parsed);
  assert.equal(parsed.extractedAmount, 3200);
  assert.equal(parsed.detectedType, "kharcha");
  assert.equal(parsed.detectedMember, "چھوٹا بھائی");
});

test("Roman Urdu income sentence is mapped to jama", () => {
  const out = normalizeVoiceText("bade bhai ne 50000 rupay jama kiye");
  const parsed = parseVoiceCommand(out.text);
  assert.ok(parsed);
  assert.equal(parsed.detectedType, "jama");
  assert.equal(parsed.extractedAmount, 50000);
});

test("best alternative prefers the one with a verified amount and known words", () => {
  const chosen = chooseBestAlternative([
    "راشن پر خرچ",
    "راشن پر تین ہزار دو سو روپے خرچ",
    "راشن پر خرچ کی",
  ]);
  assert.equal(chosen.index, 1);
  assert.ok(chosen.score >= 3);
});

test("best alternative falls back to the first non-empty text", () => {
  const chosen = chooseBestAlternative(["", "کچھ بات", ""]);
  assert.equal(chosen.text, "کچھ بات");
});

test("empty alternatives produce empty text", () => {
  const chosen = chooseBestAlternative([undefined, null, ""]);
  assert.equal(chosen.text, "");
  assert.equal(chosen.score, 0);
});
