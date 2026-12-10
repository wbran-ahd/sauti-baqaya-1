// صوتی بقیہ — تصدیق گارڈ کے یونٹ ٹیسٹ

import test from "node:test";
import assert from "node:assert/strict";

import {
  CONFIRMATION_TTL_MS,
  buildConfirmationPrompt,
  buildEntryDraft,
  checkPendingConfirmation,
  draftSummaryUrdu,
  fingerprintLedger,
  isAffirmativeUtterance,
  isNegativeUtterance,
  sameFingerprint,
  type PendingConfirmation,
} from "./confirmationGuard";
import type { AgentPreview } from "./intelligence";
import { parseVoiceCommand } from "./ledger";

const ENTRIES = [
  { id: "e1", title: "راشن", amount: 3200, createdAtMs: 1000 },
  { id: "e2", title: "تنخواہ", amount: 50000, createdAtMs: 2000 },
];

function fp(entries = ENTRIES, budget = 0) {
  return fingerprintLedger({
    entries,
    members: [{ id: "m1", name: "بڑے بھائی", active: true }],
    monthlyBudget: budget,
    activeMonthKey: "2026-12",
  });
}

function preview(): AgentPreview {
  return {
    kind: "create_entry",
    willMutate: true,
    confirmUrdu: "نیا اندراج شامل کرنے سے پہلے تصدیق ضروری ہے۔",
    detailUrdu: "یہ اقدام کھاتے میں نئی سطر شامل کر دے گا۔",
    requestedMutation: {
      mutationType: "entry.create",
      target: "pending-entry",
      details: "voice",
    },
  };
}

function pending(now = 10_000): PendingConfirmation {
  return {
    preview: preview(),
    rawUtterance: "چھوٹے بھائی نے تین ہزار دو سو روپے راشن پر خرچ کیے",
    draft: buildEntryDraft(
      parseVoiceCommand("چھوٹے بھائی نے تین ہزار دو سو روپے راشن پر خرچ کیے")
    ),
    fingerprint: fp(),
    createdAtMs: now,
    traceId: "trace-1",
  };
}

test("fingerprint changes when an entry is edited without count change", () => {
  const before = fp();
  const edited = [{ ...ENTRIES[0], amount: 9999 }, ENTRIES[1]];
  assert.equal(before.entriesCount, 2);
  assert.equal(sameFingerprint(before, fp(edited)), false);
});

test("fingerprint changes when budget or month changes", () => {
  assert.equal(sameFingerprint(fp(), fp(ENTRIES, 50000)), false);
  const otherMonth = fingerprintLedger({
    entries: ENTRIES,
    members: [{ id: "m1", name: "بڑے بھائی", active: true }],
    monthlyBudget: 0,
    activeMonthKey: "2027-01",
  });
  assert.equal(sameFingerprint(fp(), otherMonth), false);
});

test("fresh confirmation is valid and reports remaining time", () => {
  const check = checkPendingConfirmation(pending(10_000), 25_000, fp());
  assert.equal(check.verdict, "valid");
  assert.equal(check.remainingMs, CONFIRMATION_TTL_MS - 15_000);
  assert.equal(check.messageUrdu, "");
});

test("confirmation expires after 60 seconds", () => {
  const check = checkPendingConfirmation(
    pending(10_000),
    10_000 + CONFIRMATION_TTL_MS + 1,
    fp()
  );
  assert.equal(check.verdict, "expired");
  assert.ok(check.messageUrdu.includes("60"));
});

test("confirmation is stale when ledger data changed", () => {
  const changed = [{ ...ENTRIES[0], title: "دوسرا خرچ" }, ENTRIES[1]];
  const check = checkPendingConfirmation(pending(10_000), 20_000, fp(changed));
  assert.equal(check.verdict, "stale");
  assert.ok(check.messageUrdu.length > 0);
});

test("entry draft uses only verified ledger parse and keeps the amount", () => {
  const parsed = parseVoiceCommand(
    "بڑے بھائی نے سعودیہ سے 50000 روپے جمع کروائے"
  );
  const draft = buildEntryDraft(parsed);
  assert.ok(draft);
  assert.equal(draft.type, "jama");
  assert.equal(draft.amount, 50000);
  assert.equal(draft.memberName, "بڑے بھائی (سعودیہ)");
  assert.ok(draft.title.length > 0);
});

test("entry draft is null when the amount is missing or invalid", () => {
  assert.equal(buildEntryDraft(null), null);
  assert.equal(
    buildEntryDraft({
      cleanText: "کچھ لکھا",
      extractedAmount: 0,
      detectedType: "kharcha",
      detectedMember: "وائف",
      detectedCategory: "گھریلو",
    }),
    null
  );
});

test("draft summary shows the verified amount in Urdu formatting", () => {
  const draft = buildEntryDraft(
    parseVoiceCommand("چھوٹے بھائی نے تین ہزار دو سو روپے راشن پر خرچ کیے")
  );
  assert.ok(draft);
  const summary = draftSummaryUrdu(draft);
  assert.ok(summary.includes("3,200"));
  assert.ok(summary.includes("خرچ"));
});

test("affirmative utterances in Urdu and Roman Urdu are detected", () => {
  ["ہاں", "جی ہاں", "ٹھیک ہے", "تصدیق", "haan", "yes", "theek hai"].forEach(
    (t) => assert.equal(isAffirmativeUtterance(t), true, t)
  );
});

test("negative utterances in Urdu and Roman Urdu are detected", () => {
  ["نہیں", "منسوخ", "نہ کرو", "نہیں کرو", "nahi", "cancel", "mat karo"].forEach(
    (t) => assert.equal(isNegativeUtterance(t), true, t)
  );
});

test("negative wins over affirmative and long sentences are not confirmations", () => {
  assert.equal(isAffirmativeUtterance("ٹھیک ہے نہیں"), false);
  assert.equal(
    isAffirmativeUtterance(
      "ہاں لیکن پہلے مجھے پچھلے مہینے کی پوری رپورٹ دکھا دو بھائی"
    ),
    false
  );
});

test("confirmation prompt lists verified details and the yes/no cue", () => {
  const prompt = buildConfirmationPrompt(pending());
  assert.ok(prompt.includes("ہاں"));
  assert.ok(prompt.includes("نہیں"));
  assert.ok(prompt.includes("3,200"));
});
