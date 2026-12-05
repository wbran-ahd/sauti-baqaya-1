import test from "node:test";
import assert from "node:assert/strict";
import { generateSuggestions, type SpendingAdvice } from "./spendingSuggestions";

function entries(jama: number, kharcha: number) {
  return [
    { type: "jama" as const, amount: jama, title: "جمع", memberName: "نبیل", dateTime: "20 نومبر، شام 4:15", createdAtMs: Date.now() },
    { type: "kharcha" as const, amount: kharcha, title: "خرچ", memberName: "وائف", dateTime: "19 نومبر، صبح 11:20", createdAtMs: Date.now() - 86400000 },
  ];
}

test("generateSuggestions reflects balance when jama exceeds kharcha", () => {
  const advice = generateSuggestions(entries(10000, 4000), "دسمبر 2026", 0, []);
  const balanceAdvice = advice.find((a) => a.kind === "balance_positive");
  assert.ok(balanceAdvice, "expected a balance-positive insight");
  assert.ok(balanceAdvice?.insightUrdu.includes("بقایا"));
});

test("generateSuggestions flags negative balance", () => {
  const advice = generateSuggestions(entries(4000, 10000), "دسمبر 2026", 0, []);
  const spendAdvice = advice.find((a) => a.kind === "spending_watch");
  assert.ok(spendAdvice, "expected a spending-watch insight");
  assert.ok(spendAdvice?.insightUrdu.includes("نقصان") || spendAdvice?.insightUrdu.includes("زیادہ"));
});

test("generateSuggestions flags budget usage when over threshold", () => {
  const advice = generateSuggestions(entries(10000, 12000), "دسمبر 2026", 10000, []);
  const budgetAdvice = advice.find((a) => a.kind === "spending_watch" && a.category === "بجٹ");
  assert.ok(budgetAdvice);
});

test("generateSuggestions returns category trend when repeated titles exist", () => {
  const advice = generateSuggestions(
    [
      { type: "kharcha" as const, amount: 1000, title: "گروسری", memberName: "نبیل", dateTime: "20 نومبر", createdAtMs: Date.now() },
      { type: "kharcha" as const, amount: 1200, title: "گروسری", memberName: "وائف", dateTime: "19 نومبر", createdAtMs: Date.now() - 86400000 },
    ],
    "دسمبر 2026",
    0,
    []
  );
  const catAdvice = advice.find((a) => a.kind === "category_watch");
  assert.ok(catAdvice);
  assert.ok(catAdvice?.insightUrdu.includes("گروسری"));
});

test("generateSuggestions includes rollover readiness when archived month exists", () => {
  const archived = [
    { monthKey: "2026-11", monthLabel: "نومبر 2026", totalJama: 10000, totalKharcha: 6000, closingBaqi: 4000, entriesCount: 2 },
  ];
  const advice = generateSuggestions(entries(15000, 8000), "دسمبر 2026", 0, archived);
  const rolloverAdvice = advice.find((a) => a.kind === "rollover_ready");
  assert.ok(rolloverAdvice);
  assert.ok(rolloverAdvice?.insightUrdu.includes("نومبر"));
});

test("generateSuggestions returns an array (never throws) for minimal input", () => {
  const advice = generateSuggestions([], "دسمبر 2026", 0, []);
  assert.ok(Array.isArray(advice));
});
