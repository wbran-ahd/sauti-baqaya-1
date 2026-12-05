// صوتی بقیہ — Duplicate Entry Detection (Background Advisory Only)
//
// صرف پس منظر میں استعمال: آتے ہوئے voice/text اندراج کو موجودہ ریکارڈس کے
// ساتھ (رقم، تفصیل/طرفدار، تاریخ/وقت کے پنجرے) موازنہ کر کے ممکنہ duplicate
// کی clear Urdu confirmation prompt واپس آتی ہے۔کسی بھی mutation کا قرار نہیں۔
//
// UI/UX impact: صفر۔ صرف prompt والن صارف کے لیے ہے، entry ذخیرہ یا
// mutation یہی existing flow ہیں۔

import { sanitizeText } from "./ledger";

export type DuplicateMatch = "strong" | "possible" | "none";

export interface DuplicateCheckResult {
  match: DuplicateMatch;
  /** Clear Urdu confirmation prompt for the user. */
  confirmUrdu: string;
  /** Which existing entry(ies) looked similar (for display only). */
  similarTargets: string[];
  /** Why the system flagged this. */
  reasonUrdu: string;
}

const AMOUNT_TOLERANCE_PERCENT = 0.10; // +/-10%
const AMOUNT_TOLERANCE_ABS = 200; // fixed Rs. wiggle room

function amountsLookSimilar(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  const tolerance = Math.max(
    Math.round(Math.max(a, b) * AMOUNT_TOLERANCE_PERCENT),
    AMOUNT_TOLERANCE_ABS
  );
  return diff <= tolerance;
}

function textOverlap(a: string, b: string): number {
  const setA = new Set(tokenize(sanitizeText(a, 120).toLowerCase()));
  const setB = new Set(tokenize(sanitizeText(b, 120).toLowerCase()));
  let overlap = 0;
  for (const t of setA) {
    if (setB.has(t)) overlap += 1;
  }
  return overlap;
}

function tokenize(s: string): string[] {
  return s
    .split(/[ ,؛،۔۔]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function partyMatch(candidateParty: string, existingParty: string): boolean {
  const a = sanitizeText(candidateParty, 64).toLowerCase();
  const b = sanitizeText(existingParty, 64).toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  return false;
}

/**
 * Background duplicate check for an incoming voice/text entry.
 * Returns a user-facing prompt (if any) without mutating anything.
 */
export function checkForDuplicate(
  candidate: {
    amount: number;
    title: string;
    memberName: string;
    dateTimeRaw?: string;
    createdAtMs?: number;
  },
  existingEntries: Array<{
    id: string;
    amount: number;
    title: string;
    memberName: string;
    dateTime: string;
    createdAtMs?: number;
  }>
): DuplicateCheckResult {
  if (!existingEntries.length) {
    return {
      match: "none",
      confirmUrdu: "",
      similarTargets: [],
      reasonUrdu: "",
    };
  }

  const now = Date.now();
  const candidateMs = candidate.createdAtMs ?? now;
  const candidateParty = sanitizeText(candidate.memberName, 64);
  const candidateTitle = sanitizeText(candidate.title, 140);

  const candidates: { entry: typeof existingEntries[0]; score: number; why: string }[] = [];

  for (const existing of existingEntries) {
    const existingParty = sanitizeText(existing.memberName, 64);
    const existingTitle = sanitizeText(existing.title, 140);
    const existingMs = existing.createdAtMs ?? 0;

    const amountSimilar = candidate.amount > 0 && existing.amount > 0 && amountsLookSimilar(candidate.amount, existing.amount);
    const partySame = candidateParty && existingParty && partyMatch(candidate.memberName, existing.memberName);

    let score = 0;
    const reasons: string[] = [];

    if (amountSimilar) {
      score += 30;
      reasons.push("رقم کلاسیکی طور پر مشابہ ہے");
    }

    if (partySame) {
      score += 25;
      reasons.push("ایک ہی شخص کی طرف سے");
    }

    const titleOverlap = textOverlap(candidateTitle, existingTitle);
    if (titleOverlap >= 3) {
      score += 20;
      reasons.push("تفصیل میں کافی overlap ہے");
    } else if (titleOverlap >= 2) {
      score += 12;
      reasons.push("تفصیل میں معمولی overlap ہے");
    } else if (titleOverlap >= 1) {
      score += 3;
      reasons.push("تفصیل میں بہت چھوٹا overlap ہے");
    }

    // Time-window closeness: if the candidate has a timestamp, prefer entries
    // within a few days of it.
    if (candidateMs && existingMs) {
      const diffDays = Math.abs(candidateMs - existingMs) / 86400000;
      if (diffDays <= 1) {
        score += 15;
        reasons.push("قریب کی تاریخ/وقت");
      } else if (diffDays <= 3) {
        score += 8;
        reasons.push("تاریخ کچھ قریب ہے");
      }
    } else {
      // No timestamp on either side: rely more on text/amount.
      if (amountSimilar && (titleOverlap >= 2 || partySame)) {
        score += 10;
        reasons.push("تاریخ نہیں، مگر amount/title/party کی بنیاد پر");
      }
    }

    if (score >= 15 && amountSimilar) {
      candidates.push({ entry: existing, score, why: reasons.join(", ") });
    }
  }

  if (candidates.length === 0) {
    return {
      match: "none",
      confirmUrdu: "",
      similarTargets: [],
      reasonUrdu: "",
    };
  }

  // Pick strongest candidate.
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  const match =
    best.score >= 90 ? "strong" : best.score >= 45 ? "possible" : "none";

  const similarTargets = candidates
    .filter((c) => c.score >= 40)
    .slice(0, 3)
    .map((c) => `• ${sanitizeText(c.entry.title, 80)} (${c.entry.memberName})`);

  const confirmUrdu =
    match === "strong"
      ? `یہ اندراج ممکنہ طور پر پہلے سے موجود ${best.entry.memberName} کے اندراج سے ملتا جولتا ہے۔ کیا آپ واقعی نیا اندراج شامل کرنا چاہتے ہیں؟
${similarTargets.join("\n")}`
      : match === "possible"
      ? `یہ اندراج پہلے سے موجود ریکارڈ سے ملتا جولتا ہو سکتا ہے — بالخصوص amount اور طرفدار کی بنیاد پر۔`.concat(
          similarTargets.length ? `\n${similarTargets.join("\n")}` : ""
        )
      : "";

  return {
    match,
    confirmUrdu,
    similarTargets,
    reasonUrdu: best.why,
  };
}
