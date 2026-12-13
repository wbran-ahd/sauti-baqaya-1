// صوتی بقیہ — محفوظ فزی میچ (Fuzzy Match)
//
// استعمال صرف تین جگہوں پر:
//   1) فیملی ممبر کے نام
//   2) اندراج کا عنوان (ملتا جلتا اندراج دکھانے کے لیے)
//   3) موجودہ کیٹیگریاں (`smartCategories.ts`)
//
// اصول: رقم پر کبھی فزی میچ نہیں۔ اگر متن میں صرف ہندسے ہوں تو یہ ماڈیول
// فوراً null دیتا ہے۔ رقوم صرف `ledger.ts` کے تصدیق شدہ نتائج سے آتی ہیں۔
//
// UI/UX impact: صفر۔ صرف متن کا موازنہ۔

import { normalizeVoiceText } from "./urduNormalizer";

export const FUZZY_MIN_SCORE = 0.72;

function normalizeForMatch(raw: string): string {
  return normalizeVoiceText(raw)
    .text.toLowerCase()
    .replace(/[^0-9a-z\u0600-\u06FF\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** لیون شٹائن فاصلہ (deterministic, bounded)۔ */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }
  return prev[b.length];
}

/** 0..1 کے درمیان مشابہت۔ 1 = بالکل یکساں۔ */
export function similarity(a: string, b: string): number {
  const x = normalizeForMatch(a);
  const y = normalizeForMatch(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const longest = Math.max(x.length, y.length);
  return Math.max(0, 1 - editDistance(x, y) / longest);
}

function looksLikeAmountOnly(text: string): boolean {
  const t = String(text || "").trim();
  if (!t) return true;
  return !/[a-z\u0600-\u06FF]/i.test(t);
}

export interface LabelMatch {
  value: string;
  score: number;
}

/**
 * صرف متن کے لیبلز میں بہترین مماثل چنتا ہے۔
 * ہندسے/رقم جیسی قدریں ہمیشہ مسترد ہوتی ہیں (null)۔
 */
export function bestLabelMatch(
  query: string,
  candidates: readonly string[],
  minScore: number = FUZZY_MIN_SCORE
): LabelMatch | null {
  if (looksLikeAmountOnly(query)) return null;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  let best: LabelMatch | null = null;
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || !candidate.trim()) continue;
    const score = similarity(query, candidate);
    if (score >= minScore && (!best || score > best.score)) {
      best = { value: candidate, score };
    }
  }
  return best;
}

/** ensure minimum string length for reliable matching */
export function minMatchLength(text: string, minLen: number = 2): string {
  const t = String(text).trim();
  return t.length >= minLen ? t : "";
}
