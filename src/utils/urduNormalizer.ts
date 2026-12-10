// صوتی بقیہ — اردو / رومن اردو نارملائزر (Local, deterministic)
//
// مقصد: آواز یا ٹائپ سے آئے متن کو ایک ہی شکل میں لانا تاکہ پارسر
// (`ledger.ts` / `intentRouter.ts`) ہر بار ایک جیسا نتیجہ دے۔
//
// کیا کرتا ہے:
//  • اردو حروف کی مختلف شکلیں ایک کرتا ہے (ي → ی، ك → ک، ة → ہ)۔
//  • اعراب اور غیر مرئی حروف ہٹاتا ہے۔
//  • اردو/عربی ہندسے انگریزی ہندسوں میں بدلتا ہے۔
//  • رومن اردو الفاظ کو اردو میں بدلتا ہے (rashan → راشن، kharcha → خرچ)۔
//  • کئی جگہ خالی جگہ کو ایک کرتا ہے۔
//
// کیا نہیں کرتا:
//  • کوئی رقم خود نہیں بناتا۔ رقوم صرف `ledger.ts` کے تصدیق شدہ
//    فنکشن (`extractSafeAmount`, `parseUrduSpokenNumber`) سے آتی ہیں۔
//  • کوئی نیٹ ورک یا AI کال نہیں کرتا۔
//
// UI/UX impact: صفر۔ یہ صرف متن کی تیاری ہے۔

import { convertUrduDigits, extractSafeAmount } from "./ledger";

// ---------------------------------------------------------------------------
// حروف کی یکسانیت
// ---------------------------------------------------------------------------

const CHAR_FOLD: Record<string, string> = {
  "ي": "ی",
  "ى": "ی",
  "ك": "ک",
  "ﻙ": "ک",
  "ۀ": "ہ",
  "ة": "ہ",
  "ۃ": "ہ",
  "أ": "ا",
  "إ": "ا",
  "آ": "ا",
  "ٱ": "ا",
};

const DIACRITICS = /[\u064B-\u0652\u0670\u0653-\u0655\u06D6-\u06ED\u200C\u200D\u200E\u200F\uFEFF]/g;

/** اردو متن کو معیاری شکل میں لاتا ہے (رومن الفاظ کو چھوڑ کر)۔ */
export function normalizeUrduChars(raw: string): string {
  // “ئ” اور “ؤ” کو نہیں بدلتے: “بھائی” اور “دوائی” اسی شکل میں درست ہیں۔
  const folded = String(raw || "").replace(
    /[يىكﻙۀةۃأإآٱ]/g,
    (ch) => CHAR_FOLD[ch] || ch
  );
  return folded
    .replace(DIACRITICS, "")
    .replace(/[ـ]/g, "") // تطویل
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// رومن اردو → اردو (صرف مکمل الفاظ)
// ---------------------------------------------------------------------------

const ROMAN_WORDS: Record<string, string> = {
  // مالیات
  jama: "جمع",
  jmaa: "جمع",
  jamaa: "جمع",
  kharcha: "خرچ",
  kharch: "خرچ",
  kharach: "خرچ",
  kharchay: "خرچ",
  baqi: "بقایا",
  baqaya: "بقایا",
  baki: "بقایا",
  total: "کل",
  hisab: "حساب",
  hisaab: "حساب",
  rupay: "روپے",
  rupaye: "روپے",
  rupya: "روپے",
  rupiya: "روپے",
  rupees: "روپے",
  rs: "روپے",
  pkr: "روپے",
  paisa: "پیسہ",
  paisay: "پیسے",
  hazar: "ہزار",
  hazaar: "ہزار",
  lakh: "لاکھ",
  lac: "لاکھ",
  lak: "لاکھ",
  crore: "کروڑ",
  sau: "سو",
  so: "سو",
  // اخراجات
  rashan: "راشن",
  rasan: "راشن",
  grocery: "راشن",
  sabzi: "سبزی",
  sabzee: "سبزی",
  sabji: "سبزی",
  doodh: "دودھ",
  dudh: "دودھ",
  ghee: "گھی",
  ghi: "گھی",
  ata: "آٹا",
  chawal: "چاول",
  cheeni: "چینی",
  chini: "چینی",
  gosht: "گوشت",
  goshat: "گوشت",
  bijli: "بجلی",
  gas: "گیس",
  bill: "بل",
  bills: "بل",
  pani: "پانی",
  wifi: "وائی فائی",
  internet: "انٹرنیٹ",
  kiraya: "کرایہ",
  kirya: "کرایہ",
  kiraye: "کرایہ",
  school: "اسکول",
  fees: "فیس",
  fis: "فیس",
  dawa: "دوا",
  davai: "دوائی",
  dawai: "دوائی",
  doctor: "ڈاکٹر",
  hospital: "ہسپتال",
  kapray: "کپڑے",
  kapre: "کپڑے",
  petrol: "پیٹرول",
  safar: "سفر",
  ticket: "ٹکٹ",
  tankhwah: "تنخواہ",
  tankha: "تنخواہ",
  tanakhwah: "تنخواہ",
  salary: "تنخواہ",
  udhar: "ادھار",
  qarz: "قرض",
  karz: "قرض",
  // افراد
  ammi: "امی",
  ami: "امی",
  abbu: "ابو",
  abu: "ابو",
  walid: "والد",
  walida: "والدہ",
  bhai: "بھائی",
  bhaiya: "بھائی",
  bhaiyya: "بھائی",
  bara: "بڑا",
  bare: "بڑے",
  chota: "چھوٹا",
  chote: "چھوٹے",
  behen: "بہن",
  behn: "بہن",
  bahen: "بہن",
  beta: "بیٹا",
  beti: "بیٹی",
  biwi: "بیوی",
  wife: "بیوی",
  shohar: "شوہر",
  // فعل/سوال
  kitna: "کتنا",
  kitne: "کتنے",
  kitni: "کتی",
  kya: "کیا",
  kia: "کیا",
  batao: "بتاؤ",
  bata: "بتا",
  dikhao: "دکھاؤ",
  dikha: "دکھا",
  karo: "کرو",
  kro: "کرو",
  kar: "کر",
  kiya: "کیا",
  hai: "ہے",
  hain: "ہیں",
  tha: "تھا",
  thi: "تھی",
  ne: "نے",
  nay: "نے",
  ney: "نے",
  se: "سے",
  mein: "میں",
  main: "میں",
  ko: "کو",
  ka: "کا",
  ki: "کی",
  ke: "کے",
  aur: "اور",
  or: "اور",
  aaj: "آج",
  kal: "کل",
  mahina: "مہینہ",
  mahine: "مہینے",
  mah: "ماہ",
  pichle: "پچھلے",
  pichla: "پچھلا",
  pichli: "پچھلی",
  gushta: "گزشتہ",
  is: "اس",
  us: "اس",
  usne: "اس نے",
  saal: "سال",
  hafta: "ہفتہ",
  din: "دن",
  add: "شامل",
  update: "تبدیل",
  delete: "حذف",
  cancel: "منسوخ",
  confirm: "تصدیق",
  yes: "ہاں",
  haan: "ہاں",
  han: "ہاں",
  nahi: "نہیں",
  nahin: "نہیں",
  no: "نہیں",
  // گنتی کے چھوٹے الفاظ یہاں نہیں رکھے: "do" فعل بھی ہے (likh do)،
  // اور "saat" کا مطلب "ساتھ" بھی ہوتا ہے۔ انہیں ledger.ts خود سمجھتا ہے۔
};

const ROMAN_TOKEN = /^[a-zA-Z]+$/;

export interface NormalizedVoiceText {
  text: string;
  /** کتنے رومن الفاظ اردو میں بدلے گئے۔ */
  romanTokensMapped: number;
  language: "urdu" | "roman" | "mixed" | "unknown";
}

/** صوتی/ٹائپ شدہ متن کو مکمل نارملائز کرتا ہے۔ */
export function normalizeVoiceText(raw: string): NormalizedVoiceText {
  const base = normalizeUrduChars(convertUrduDigits(raw));
  if (!base) {
    return { text: "", romanTokensMapped: 0, language: "unknown" };
  }

  const hasUrdu = /[\u0600-\u06FF]/.test(base);
  let latinTokens = 0;
  let mapped = 0;

  const tokens = base.split(" ");
  const out = tokens.map((token) => {
    if (!ROMAN_TOKEN.test(token)) return token;
    latinTokens += 1;
    const lower = token.toLowerCase();
    const urdu = ROMAN_WORDS[lower];
    if (urdu) {
      mapped += 1;
      return urdu;
    }
    return token;
  });

  const text = out.join(" ").replace(/\s+/g, " ").trim();

  let language: NormalizedVoiceText["language"] = "unknown";
  if (hasUrdu && latinTokens === 0) language = "urdu";
  else if (!hasUrdu && latinTokens > 0) language = "roman";
  else if (hasUrdu && latinTokens > 0) language = "mixed";

  return { text, romanTokensMapped: mapped, language };
}

// ---------------------------------------------------------------------------
// آواز کے 3 متبادل نتائج میں سے بہترین کا انتخاب
// ---------------------------------------------------------------------------

const SCORE_VOCAB = [
  "جمع",
  "خرچ",
  "بقایا",
  "روپے",
  "راشن",
  "بجلی",
  "گیس",
  "کرایہ",
  "فیس",
  "دوائی",
  "تنخواہ",
  "بھائی",
  "امی",
  "ابو",
  "بیوی",
  "بیٹا",
  "بیٹی",
  "کپڑے",
  "پیٹرول",
];

export interface ChosenAlternative {
  text: string;
  index: number;
  score: number;
}

/**
 * `maxAlternatives = 3` کے نتائج میں سے بہترین متن چنتا ہے۔
 * ترجیح: تصدیق شدہ رقم + مانوس لفظ، پھر رقم، پھر مانوس لفظ، ورنہ پہلا نتیجہ۔
 * یہ صرف متن چنتا ہے — رقم یہاں نہیں بنتی۔
 */
export function chooseBestAlternative(
  alternatives: Array<string | undefined | null>
): ChosenAlternative {
  const cleaned = alternatives.map((a) => normalizeVoiceText(a || "").text);
  const firstNonEmpty = cleaned.findIndex((t) => t.length > 0);
  if (firstNonEmpty < 0) {
    return { text: "", index: 0, score: 0 };
  }

  let bestIndex = firstNonEmpty;
  let bestScore = -1;

  cleaned.forEach((text, index) => {
    if (!text) return;
    // رقم صرف تصدیق شدہ پارسر سے — صفر fallback، تاکہ کوئی رقم نہ بنے۔
    const hasAmount = extractSafeAmount(text, 0) > 0;
    const vocabHits = SCORE_VOCAB.reduce(
      (n, w) => (text.includes(w) ? n + 1 : n),
      0
    );
    const score = (hasAmount ? 2 : 0) + Math.min(vocabHits, 2);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });

  return {
    text: cleaned[bestIndex],
    index: bestIndex,
    score: Math.max(bestScore, 0),
  };
}
