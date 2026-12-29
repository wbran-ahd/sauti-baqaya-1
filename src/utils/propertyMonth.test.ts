import test from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";

import {
  URDU_MONTHS,
  getNextMonthKeyAndLabel,
  getSystemCurrentMonthInfo,
} from "./ledger";
import { resolveTimeframe } from "./intentRouter";

const SEED = 20261229;
const RUNS = 100;

const pad2 = (value: number) => String(value).padStart(2, "0");

test("property: month key/label derive from any date and advance by one month", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1970, max: 2099 }),
      fc.integer({ min: 0, max: 11 }),
      fc.integer({ min: 1, max: 28 }),
      (year, monthIndex, day) => {
        const date = new Date(year, monthIndex, day, 12, 0, 0);
        const info = getSystemCurrentMonthInfo(date);

        assert.equal(info.monthKey, `${year}-${pad2(monthIndex + 1)}`);
        assert.equal(info.label, `${URDU_MONTHS[monthIndex]} ${year}`);

        const next = getNextMonthKeyAndLabel(info.monthKey, info.label);
        const nextYear = monthIndex === 11 ? year + 1 : year;
        const nextMonthIndex = monthIndex === 11 ? 0 : monthIndex + 1;
        assert.equal(next.monthKey, `${nextYear}-${pad2(nextMonthIndex + 1)}`);
        assert.equal(next.label, `${URDU_MONTHS[nextMonthIndex]} ${nextYear}`);
      }
    ),
    { numRuns: RUNS, seed: SEED }
  );
});

test("December rolls over into January of the next year", () => {
  const next = getNextMonthKeyAndLabel("2099-12", "دسمبر 2099");
  assert.deepEqual(next, { monthKey: "2100-01", label: "جنوری 2100" });
});

test("today window is one local day that contains now", () => {
  const today = resolveTimeframe("آج");
  if (!today) throw new Error("آج should resolve");
  const now = Date.now();
  const start = new Date(today.startMs);
  const end = new Date(today.endMs);

  assert.ok(today.startMs <= now && now <= today.endMs);
  assert.equal(start.getHours(), 0);
  assert.equal(start.getMinutes(), 0);
  assert.equal(start.getSeconds(), 0);
  assert.equal(start.getMilliseconds(), 0);
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMinutes(), 59);
  assert.equal(end.getSeconds(), 59);
  assert.equal(end.getMilliseconds(), 999);
  assert.equal(start.toDateString(), end.toDateString());
});

test("this-month window starts on day 1 and ends on the calendar last day", () => {
  const bounds = resolveTimeframe("اس مہینے");
  if (!bounds) throw new Error("اس مہینے should resolve");
  const start = new Date(bounds.startMs);
  const end = new Date(bounds.endMs);
  const now = Date.now();

  assert.equal(start.getDate(), 1);
  assert.equal(start.getHours(), 0);
  assert.equal(end.getMonth(), start.getMonth());
  const lastDay = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  assert.equal(end.getDate(), lastDay);
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMilliseconds(), 999);
  assert.ok(bounds.startMs <= now && now <= bounds.endMs);
});

test("last-month window ends before this month starts and is contiguous", () => {
  const last = resolveTimeframe("پچھلے مہینے");
  const current = resolveTimeframe("اس مہینے");
  if (!last || !current) throw new Error("month cues should resolve");
  const lastStart = new Date(last.startMs);
  const currentStart = new Date(current.startMs);

  assert.ok(last.endMs < current.startMs);
  assert.equal(lastStart.getMonth(), (currentStart.getMonth() + 11) % 12);
  assert.equal(lastStart.getDate(), 1);
  assert.equal(last.endMs, current.startMs - 1);
});

test("property: non-cue text never resolves to a timeframe", () => {
  const noise = fc
    .array(
      fc.constantFrom("راشن", "بجلی", "خرچ", "جمع", "تنخواہ", " ", "،", "۔"),
      { minLength: 1, maxLength: 10 }
    )
    .map((parts) => parts.join(""));

  fc.assert(
    fc.property(noise, (text) => {
      assert.equal(resolveTimeframe(text), null);
    }),
    { numRuns: RUNS, seed: SEED }
  );
});
