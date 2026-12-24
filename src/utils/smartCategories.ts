// صوتی بقیہ — Smart Auto Categories (Background Advisory Only)
//
// صرف پس منظر میں استعمال: voice/text اندراج کی بغیر ترمیم (mutate) کے
// categories کی طرف رہنمائی کے لیے۔ confidence/reasoning واپس کرتا ہے، اور
// one-step user override کے لیے rollback-friendly payload۔
//
// UI/UX impact: صفر۔ صرف تجویزیں (suggestions) ہیں، کوئی بھی write نہیں۔

import { detectUrduCategory, sanitizeText } from "./ledger";

export const SMART_CATEGORIES = [
  "راشن و کچن",
  "بلز (بجلی/گیس)",
  "دوائیاں و صحت",
  "کرایہ",
  "تعلیم و فیس",
  "سفر و پیٹرول",
  "تنخواہ / رقم",
  "گھریلو کھاتہ",
] as const;

export type SmartCategory = (typeof SMART_CATEGORIES)[number];

export interface CategorySuggestion {
  category: SmartCategory;
  confidence: number; // 0..1
  reasoning: string; // Urdu human-readable reason
  fromExistingDetect: boolean; // did existing detectUrduCategory already match
}

/**
 * Deterministic category recommendation for a voice/text entry.
 * Uses existing detectUrduCategory as the primary signal, then enriches it
 * with a short Urdu reason and a conservative confidence.
 */
export function suggestCategory(
  rawText: string,
  entryType: "jama" | "kharcha"
): CategorySuggestion {
  const raw = sanitizeText(rawText, 160);
  if (!raw) {
    return {
      category: entryType === "jama" ? "تنخواہ / رقم" : "گھریلو کھاتہ",
      confidence: 0.25,
      reasoning: "کسی بھی معلومات نہیں مل سکیں، میں عام زمرہ تجویز کر رہا ہوں۔",
      fromExistingDetect: false,
    };
  }

  const detected = detectUrduCategory(raw, entryType);
  const fromExistingDetect = SMART_CATEGORIES.includes(detected as SmartCategory);

  if (fromExistingDetect) {
    return {
      category: detected as SmartCategory,
      confidence: 0.78,
      reasoning: `موجودہ زمرہ کی پہچان کے مطابق: ${detected}۔`,
      fromExistingDetect: true,
    };
  }

  // Heuristic enrichment when existing detection falls through to household.
  const lower = raw.toLowerCase();
  if (
    / rashan | grocery | sabzi | rashan | رाशن | خوراک | کچن | kitchen | آٹا | چاول | گھی | دودھ | چینی | گوشت /i.test(raw) ||
    /rashan|grocery|sabzi|آٹا|چاول|گھی|دودھ|چینی|گوشت/i.test(lower)
  ) {
    return {
      category: "راشن و کچن",
      confidence: 0.55,
      reasoning: "کچن کی خریداری جیسی محدود معلومات یا اشارہ۔",
      fromExistingDetect: false,
    };
  }

  if (/ Bijli | bills | electricity | bills | gas | پانی | internet | وائی فائی | wifi | بل | بجلی | گیس | پانی | انٹرنیٹ | وائی فائی /i.test(raw) ||
    /bijli|gas|bill|wifi|electricity|پانی|انٹرنیٹ|وائی فائی/i.test(lower)
  ) {
    return {
      category: "بلز (بجلی/گیس)",
      confidence: 0.55,
      reasoning: "بجلی/گیس/پانی/انٹرنیٹ جیسے بلز کی سمت۔",
      fromExistingDetect: false,
    };
  }

  if (entryType === "jama") {
    return {
      category: "تنخواہ / رقم",
      confidence: 0.6,
      reasoning: "جمع کی جگہ انگیز کرتی معلومات۔",
      fromExistingDetect: false,
    };
  }

  return {
    category: "گھریلو کھاتہ",
    confidence: 0.4,
    reasoning: "ہم Ĵže کوئی مخصوص زمرہ مشہور نہیں ہو سکا، عام household کی سمت۔",
    fromExistingDetect: false,
  };
}

/**
 * Merge a user override into a stable suggestion payload so the runtime can
 * surface a one-step override without inventing new write paths.
 */
export function overrideCategory(
  original: CategorySuggestion,
  chosenCategory: SmartCategory
): CategorySuggestion {
  return {
    category: chosenCategory,
    confidence: 1.0,
    reasoning: "صارف کی ترجیح کے مطابق زمرہ منتخب کیا گیا۔",
    fromExistingDetect: false,
  };
}
