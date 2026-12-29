import test from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";

import { extractSafeAmount, parseUrduSpokenNumber } from "./ledger";

// Fixed seed + run count: the generated cases are identical on every machine and
// every CI run, so a regression never shows up only on one runner.
const SEED = 20261229;
const RUNS = 100;

test("property: plain integer amounts round-trip through both parsers", () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 100_000_000 }), (amount) => {
      assert.equal(parseUrduSpokenNumber(String(amount)), amount);
      assert.equal(extractSafeAmount(String(amount), 0), amount);
    }),
    { numRuns: RUNS, seed: SEED }
  );
});

test("property: '<a> lakh <b> hazar' composes generically, never with fixed offsets", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 99 }),
      fc.integer({ min: 0, max: 99 }),
      (lakh, hazar) => {
        const text = `${lakh} lakh ${hazar} hazar`;
        const expected = lakh * 100_000 + hazar * 1_000;
        assert.equal(parseUrduSpokenNumber(text), expected);
        assert.equal(extractSafeAmount(text, 0), expected);
      }
    ),
    { numRuns: RUNS, seed: SEED }
  );
});

test("property: word-based compounds accumulate (سو / ہزار / لاکھ)", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 9 }),
      fc.integer({ min: 1, max: 9 }),
      (hundreds, thousands) => {
        const text = `${hundreds} سو ${thousands} ہزار`;
        assert.equal(
          parseUrduSpokenNumber(text),
          hundreds * 100 + thousands * 1000
        );
      }
    ),
    { numRuns: RUNS, seed: SEED }
  );
});

test("property: text without a numeric token never fabricates an amount", () => {
  const nonNumericText = fc
    .array(
      fc.constantFrom("راشن", "بجلی", "خرچ", "جمع", "تنخواہ", " ", "،", "۔", "!"),
      { minLength: 1, maxLength: 12 }
    )
    .map((parts) => parts.join(""));

  fc.assert(
    fc.property(nonNumericText, (text) => {
      assert.equal(parseUrduSpokenNumber(text), null);
      assert.equal(extractSafeAmount(text, 0), 0);
      // Lesson: a missing spoken amount must stay 0, never a fabricated 2500.
      assert.equal(extractSafeAmount(text), 0);
    }),
    { numRuns: RUNS, seed: SEED }
  );
});

test("property: extractSafeAmount is always a bounded non-negative integer", () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 40 }), (text) => {
      const value = extractSafeAmount(text, 0);
      assert.ok(Number.isInteger(value), `not an integer: ${value}`);
      assert.ok(value >= 0 && value <= 100_000_000, `out of range: ${value}`);
    }),
    { numRuns: RUNS, seed: SEED }
  );
});
