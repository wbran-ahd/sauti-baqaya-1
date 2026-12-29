// صوتی بقیہ — 50 جملوں کا صوتی ٹیسٹ سیٹ
//
// مقصد: نارملائزر، پارسر اور سیشن حوالوں کو ایک ساتھ جانچنا۔
// ہر جملہ یا تو رقم/قسم بتاتا ہے، یا حوالہ (اُس نے / پچھلا اندراج)۔
// کوئی نیٹ ورک، AI یا مائیک استعمال نہیں ہوتا۔

import { parseVoiceCommand } from "../../src/utils/ledger";
import { normalizeVoiceText } from "../../src/utils/urduNormalizer";
import { detectSessionReference, type SessionReference } from "../../src/utils/sessionContext";

export interface VoiceTestExpectation {
  type?: "jama" | "kharcha";
  amount?: number;
  reference?: SessionReference;
  /** سوال یا تصدیق کے جملے (رقم کی توقع نہیں)۔ */
  kind?: "query" | "confirm";
}

export interface VoiceTestSentence {
  id: number;
  text: string;
  expect: VoiceTestExpectation;
}

export const VOICE_TEST_SENTENCES: VoiceTestSentence[] = [
  { id: 1, text: "چھوٹا بھائی نے راشن پر 3200 روپے خرچ کیے", expect: { type: "kharcha", amount: 3200 } },
  { id: 2, text: "امی جان نے سبزیوں پر 850 روپے خرچ کیے", expect: { type: "kharcha", amount: 850 } },
  { id: 3, text: "والد صاحب نے بجلی کا بل 4500 روپے ادا کیا", expect: { type: "kharcha", amount: 4500 } },
  { id: 4, text: "وائف نے دوائی پر 1200 روپے خرچ کیے", expect: { type: "kharcha", amount: 1200 } },
  { id: 5, text: "بڑے بھائی (سعودیہ) نے پیٹرول پر 5000 روپے خرچ کیے", expect: { type: "kharcha", amount: 5000 } },
  { id: 6, text: "نبیل نے اسکول فیس 15000 روپے دی", expect: { type: "kharcha", amount: 15000 } },
  { id: 7, text: "امی جان نے کرایہ 25000 روپے دیا", expect: { type: "kharcha", amount: 25000 } },
  { id: 8, text: "چھوٹا بھائی نے کپڑے پر 3000 روپے خرچ کیے", expect: { type: "kharcha", amount: 3000 } },
  { id: 9, text: "والد صاحب نے گوشت پر 2200 روپے خرچ کیے", expect: { type: "kharcha", amount: 2200 } },
  { id: 10, text: "وائف نے دودھ اور انڈے 700 روپے میں خریدے", expect: { type: "kharcha", amount: 700 } },
  { id: 11, text: "چھوٹا بھائی ne rashan par 1800 rupay kharch kiye", expect: { type: "kharcha", amount: 1800 } },
  { id: 12, text: "ami jan ne sabzi par 650 rupay kharch kiye", expect: { type: "kharcha", amount: 650 } },
  { id: 13, text: "bade bhai ne petrol par 9000 rupay kharch kiye", expect: { type: "kharcha", amount: 9000 } },
  { id: 14, text: "nabeel ne school fees 12000 rupay di", expect: { type: "kharcha", amount: 12000 } },
  { id: 15, text: "wife ne dawa par 1500 rupay kharch kiye", expect: { type: "kharcha", amount: 1500 } },
  { id: 16, text: "چھوٹا بھائی نے teen hazar do so rupay rashan par kharch kiye", expect: { type: "kharcha", amount: 3200 } },
  { id: 17, text: "امی جان نے پانچ سو روپے سبزی پر خرچ کیے", expect: { type: "kharcha", amount: 500 } },
  { id: 18, text: "چھوٹا بھائی نے ۳۲۰۰ روپے راشن پر خرچ کیے", expect: { type: "kharcha", amount: 3200 } },
  { id: 19, text: "والد صاحب نے ۴۵۰۰ روپے بجلی کا بل دیا", expect: { type: "kharcha", amount: 4500 } },
  { id: 20, text: "چھوٹا بھائی نے 1500 روپے دوا پر خرچ کیے", expect: { type: "kharcha", amount: 1500 } },
  { id: 21, text: "نبیل نے 50000 روپے گھر کے خرچ کے لیے دیے", expect: { type: "kharcha", amount: 50000 } },
  { id: 22, text: "امی جان نے 2000 روپے راشن پر خرچ کیے", expect: { type: "kharcha", amount: 2000 } },
  { id: 23, text: "وائف نے 800 روپے پھل خریدے", expect: { type: "kharcha", amount: 800 } },
  { id: 24, text: "والد صاحب نے 3000 روپے گیس کا بل دیا", expect: { type: "kharcha", amount: 3000 } },
  { id: 25, text: "چھوٹا بھائی نے 250 روپے چائے پر خرچ کیے", expect: { type: "kharcha", amount: 250 } },
  { id: 26, text: "بڑے بھائی (سعودیہ) نے 50000 روپے جمع کروائے", expect: { type: "jama", amount: 50000 } },
  { id: 27, text: "نبیل نے تنخواہ 85000 روپے جمع کی", expect: { type: "jama", amount: 85000 } },
  { id: 28, text: "چھوٹا بھائی نے 5000 روپے جمع کروائے", expect: { type: "jama", amount: 5000 } },
  { id: 29, text: "امی جان نے 2000 روپے جمع کیے", expect: { type: "jama", amount: 2000 } },
  { id: 30, text: "bade bhai ne 50000 rupay jama kiye", expect: { type: "jama", amount: 50000 } },
  { id: 31, text: "nabeel ne tankhwah 85000 rupay jama ki", expect: { type: "jama", amount: 85000 } },
  { id: 32, text: "chote bhai ne 5000 rupay jama karwaye", expect: { type: "jama", amount: 5000 } },
  { id: 33, text: "امی جان نے پچاس ہزار روپے جمع کیے", expect: { type: "jama", amount: 50000 } },
  { id: 34, text: "بڑے بھائی نے دس ہزار روپے جمع کروائے", expect: { type: "jama", amount: 10000 } },
  { id: 35, text: "بڑے بھائی نے 12000 روپے جمع کروائے", expect: { type: "jama", amount: 12000 } },
  { id: 36, text: "اس مہینے کا کل خرچ کتنا ہے؟", expect: { kind: "query" } },
  { id: 37, text: "بقایا کتنا ہے؟", expect: { kind: "query" } },
  { id: 38, text: "پچھلے مہینے کا خرچ بتاؤ", expect: { kind: "query" } },
  { id: 39, text: "سب سے زیادہ خرچ کس نے کیا؟", expect: { kind: "query" } },
  { id: 40, text: "is mahine ka total kharcha kitna hai", expect: { kind: "query" } },
  { id: 41, text: "baqaya kitna hai", expect: { kind: "query" } },
  { id: 42, text: "راشن پر اس مہینے کتنے پیسے لگے؟", expect: { kind: "query" } },
  { id: 43, text: "امی جان نے اس مہینے کتنا خرچ کیا؟", expect: { kind: "query" } },
  { id: 44, text: "تنخواہ کتنی جمع ہوئی؟", expect: { kind: "query" } },
  { id: 45, text: "ہاں", expect: { kind: "confirm" } },
  { id: 46, text: "usne 2000 rupay kharch kiye", expect: { reference: "member" } },
  { id: 47, text: "اس نے 1500 روپے جمع کیے", expect: { reference: "member" } },
  { id: 48, text: "پچھلا اندراج دکھاؤ", expect: { reference: "entry" } },
  { id: 49, text: "pichla entry delete karo", expect: { reference: "entry" } },
  { id: 50, text: "dobara likho", expect: { reference: "entry" } },
];

export interface VoiceTestFailure {
  id: number;
  text: string;
  why: string;
}

export interface VoiceTestResult {
  total: number;
  passed: number;
  failures: VoiceTestFailure[];
}

/** پورا سیٹ چلاتا ہے (خالص فنکشن، کوئی I/O نہیں)۔ */
export function runVoiceTestSet(
  sentences: VoiceTestSentence[] = VOICE_TEST_SENTENCES
): VoiceTestResult {
  const failures: VoiceTestFailure[] = [];

  for (const item of sentences) {
    const { text, expect } = item;
    const normalized = normalizeVoiceText(text).text;
    if (!normalized) {
      failures.push({ id: item.id, text, why: "نارملائزیشن نے متن خالی کر دیا" });
      continue;
    }

    if (expect.kind) {
      // سوال/تصدیق کا جملہ: پارس ہونا کافی ہے، کوئی رقم کا دعوی نہیں۔
      const parsed = parseVoiceCommand(normalized);
      if (!parsed) {
        failures.push({ id: item.id, text, why: "پارسر نے نتیجہ نہیں دیا" });
      }
      continue;
    }

    if (expect.reference) {
      const got = detectSessionReference(normalized);
      if (got !== expect.reference) {
        failures.push({
          id: item.id,
          text,
          why: `حوالہ: ملا «${got}»، چاہیے «${expect.reference}»`,
        });
      }
      continue;
    }

    const parsed = parseVoiceCommand(normalized);
    if (!parsed) {
      failures.push({ id: item.id, text, why: "پارسر نے نتیجہ نہیں دیا" });
      continue;
    }
    if (expect.type && parsed.detectedType !== expect.type) {
      failures.push({
        id: item.id,
        text,
        why: `قسم: ملا «${parsed.detectedType}»، چاہیے «${expect.type}»`,
      });
      continue;
    }
    if (typeof expect.amount === "number" && parsed.extractedAmount !== expect.amount) {
      failures.push({
        id: item.id,
        text,
        why: `رقم: ملی ${parsed.extractedAmount}، چاہیے ${expect.amount}`,
      });
    }
  }

  return { total: sentences.length, passed: sentences.length - failures.length, failures };
}
