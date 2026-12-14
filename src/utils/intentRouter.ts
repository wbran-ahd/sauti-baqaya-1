// صوتی بقیہ — Intent & Context Router (Urdu Financial Phrasing Resolver)
//
// Deterministic routing of Urdu/mixed financial utterances into typed
// intelligence intents. This layer does NOT mutate ledger state and does NOT
// replace parseVoiceCommand; it sits above the voice flow for intelligent
// routing, query answering, filter/report cue detection, and guarded
// agent-action preview only.
//
// مصبیہ: spoken Urdu (`ur`) کو center keep کرتے ہوئے financial signals
// (وصولی / جمع / خرچہ / خرچ / بقایا) اور relative timeframes کو معیاری
// intent categories میں رٹ디어 کیا جاتا ہے۔

import { createEntryId } from "./ledger";

import type {
  IntelligenceAction,
  ParsedUtterance,
  TimeframeBounds,
  UtteranceEntities,
} from "./intelligence";

// ---------------------------------------------------------------------------
// Timeframe resolver (relative time → exact UTC bounds)
// ---------------------------------------------------------------------------

const DAY_MS = 86400000;

function midnightUtc(dateMs: number): number {
  const d = new Date(dateMs);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime();
}

function normalizeUrduWhitespace(s: string): string {
  return String(s || "").trim().replace(/\s+/g, " ");
}

/** "آج" → full current day in UTC. */
function todayBounds(): TimeframeBounds {
  const now = Date.now();
  const start = midnightUtc(now);
  return {
    labelUrdu: "آج",
    startMs: start,
    endMs: start + DAY_MS - 1,
  };
}

/** "پچھلے آٹھ / کل" → previous day window. */
function yesterdayBounds(): TimeframeBounds {
  const now = Date.now();
  const start = midnightUtc(now) - DAY_MS;
  return {
    labelUrdu: "پچھلے کل / آنے والے کے بعد کی موفق",
    startMs: start,
    endMs: start + DAY_MS - 1,
  };
}

/** "اس مہینے" → current calendar month so far. */
function thisMonthBounds(): TimeframeBounds {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
  return {
    labelUrdu: "اس مہینے",
    startMs: start.getTime(),
    endMs: end.getTime(),
  };
}

/** "پچھلے مہینے" → previous calendar month. */
function lastMonthBounds(): TimeframeBounds {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const prevMonth = month === 0 ? 11 : month - 1;
  const prevYear = month === 0 ? year - 1 : year;
  const start = new Date(Date.UTC(prevYear, prevMonth, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(prevYear, prevMonth + 1, 0, 23, 59, 59, 999));
  return {
    labelUrdu: "پچھلے مہینے",
    startMs: start.getTime(),
    endMs: end.getTime(),
  };
}

function parseRelativeTimeframe(raw: string): TimeframeBounds | null {
  const t = normalizeUrduWhitespace(raw).toLowerCase();
  if (!t) return null;

  // "آج" and "today"-style cues.
  if (
    /آج|today|today's/i.test(t) &&
    !/(پچھلے|گزشتہ|برános|مالے|ابدا|کل|امرو| Pardus)/.test(t)
  ) {
    return todayBounds();
  }

  // "کل" / "yesterday" cues (precedence over "today" when combined).
  if (/کل|yesterday|برگذشتہ آٹھ|پچھلے آٹھ| calibr"/.test(t)) {
    return yesterdayBounds();
  }

  // "اس مہینے"
  if (/اس مہینے|مہینے کے اندر|ہیں| this month|is maahine/.test(t)) {
    return thisMonthBounds();
  }

  // "پچھلے مہینے"
  if (/پچھلے مہینے|گزشتہ مہینے|برگذشتہ مہینہ| last month|pichlay maahine/.test(t)) {
    return lastMonthBounds();
  }

  // Specific "ایک مہینے پہلے" / "Month ago" style is mapped to last month too.
  if (/ایک مہینے پہلے|یک مہینہ پہلے|month ago|پہلے کے|moon/.test(t)) {
    return lastMonthBounds();
  }

  return null;
}

// ---------------------------------------------------------------------------
// Financial keyword signals
// ---------------------------------------------------------------------------

const TOTAL_KEYWORDS = [
  "وصولی",
  "جمع",
  "خرچہ",
  "خرچ",
  "بقایا",
  "بچت",
  "خال",
  "کھاتہ",
];

function hasTotalKeyword(t: string): boolean {
  for (const k of TOTAL_KEYWORDS) {
    if (t.includes(k)) return true;
  }
  return false;
}

function isJamaPhrase(t: string, lower: string): boolean {
  return (
    /جمع|آئے|ملے|بھیجے|تنخواہ|سعودیہ|جما|jama|salary|bheje|آئے ہوئے/i.test(t) ||
    lower.includes("jama") ||
    lower.includes("salary") ||
    lower.includes("bheje")
  );
}

function isKharchaPhrase(t: string, lower: string): boolean {
  return (
    /خرچہ|خرچ|kharcha|کھایا|khaya|چھوٹا|exp/i.test(t) ||
    lower.includes("kharcha") ||
    lower.includes("khaya")
  );
}

// ---------------------------------------------------------------------------
// Entity extractors (party, category, window text, amount, tabHint)
// ---------------------------------------------------------------------------

const FAMILY_MEMBERS = [
  "نبیل",
  "والد صاحب",
  "بڑے بھائی (سعودیہ)",
  "چھوٹا بھائی",
  "وائف",
  "امی جان",
];

function detectParty(raw: string, lower: string): string {
  if (/والد|ابو|walid|abbu|دادی|dadi/i.test(raw)) return "والد صاحب";
  if (/بڑے بھائی|سعودیہ|saudia|بھائی بزرگ/i.test(raw)) return "بڑے بھائی (سعودیہ)";
  if (/چھوٹے بھائی|چھوٹا|chota|bھائی چھوٹا/i.test(raw)) return "چھوٹا بھائی";
  if (/وائف|بیگم|wife|/i.test(raw)) return "وائف";
  if (/امی|ammi|میں/i.test(raw)) return "امی جان";
  if (/نبیل|nabeel|بنی|/i.test(raw)) return "نبیل";
  // fallback: match from known family member list if present.
  for (const m of FAMILY_MEMBERS) {
    if (lower.includes(m.toLowerCase())) return m;
  }
  return "";
}

function detectCategoryHint(raw: string, lower: string): string {
  if (/راشن|گروسری|سبزی|پھل|آٹا|چاول|گھی|دودھ|چینی|گوشت|کچن|sabzi|rashan|grocery|doodh/i.test(raw))
    return "راشن و کچن";
  if (/بل|بجلی|گیس|پانی|انٹرنیٹ|وائی فائی|bijli|gas|bill|wifi/i.test(raw))
    return "بلز (بجلی/گیس)";
  if (/دوا|دوائی|ڈاکٹر|کلینک|ہسپتال|ٹیسٹ|علاج|dawai|doctor|clinic/i.test(raw))
    return "دوائیاں و صحت";
  if (/کرایہ|مکان|رہائش|kiraya|rent/i.test(raw)) return "کرایہ";
  if (/فیس|اسکول|کالج|کتاب|تعلیم|school|fees|tuition/i.test(raw))
    return "تعلیم و فیس";
  if (/پیٹرول|ڈیزل|سفر|گاڑی|بائیک|petrol|rikshaw|uber/i.test(raw))
    return "سفر و پیٹرول";
  if (/تنخواہ|سعودیہ|بھیجے|منتقلی|salary|jama/i.test(raw)) return "تنخواہ / رقم";
  return "";
}

function extractAmountFromUtterance(raw: string): number {
  // Use numeric digits and Urdu-digit-friendly normalization where present.
  const t = String(raw || "");
  const match = t.match(/\d[\d,,.]*/);
  if (!match) return 0;
  const cleaned = match[0].replace(/[^0-9.]/g, "");
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0 || num > 100000000) return 0;
  return Math.round(num);
}

function detectTabHint(raw: string, lower: string): "jama" | "kharcha" | "baqi" | "" {
  if (isJamaPhrase(raw, lower)) return "jama";
  if (isKharchaPhrase(raw, lower)) return "kharcha";
  if (/بقایا|بقیہ|baqi|balance|ادھار|کھاتہ کی باقی/i.test(raw)) return "baqi";
  return "";
}

// ---------------------------------------------------------------------------
// Intent classification
// ---------------------------------------------------------------------------

function classifyIntent(
  raw: string,
  lower: string,
  timeframe: TimeframeBounds | null,
  tabHint: "jama" | "kharcha" | "baqi" | ""
): IntelligenceAction {
  const hasTotal = hasTotalKeyword(raw);
  const hasJama = isJamaPhrase(raw, lower);
  const hasKharcha = isKharchaPhrase(raw, lower);

  // Agent-action cues: create/edit/delete/member/budget/rollover/backup verbs.
  const agentVerbs = /import|restore|حذف|حذف کرو|ter|حذف کریں|ترمیم|ترمیم کرو|بدلی|بدل|نئی|نیا|entry|اندراج|شامل|کرو|کریں|محفوظ|ڈاؤن لوڈ|ڈاؤن|download|download|bھیک اپ|بیکاپ|بک اپ|بیک اپ|مہینہ|ماہانہ|ماہ|رجوع|رو لو ور|ہٹا|ختم|معطل|تجدید|تبدیلی|تبدیل|قیمت|بجٹ|budget|ماہانہ بجٹ|میمر|cancel/i.test(raw);

  // Query cues: how much / what / why / how / today/last/period references.
  const queryCues = /(کتن|کتنے|کم|کیا|کیوں|کیسے|ھے|ہو|ابھی|رجوع|متعلق|کیا ہے|کیا ہوا|تعداد|آج کیا|پچھلے کیا|اس مہینے کیا|raj|aaj|kal|pichlay)/i.test(raw);

  // Filter/report cues: download/report/filter/preferences/details/month cues.
  const reportCues = /(ڈاؤن|ڈاؤن لوڈ|download|رپورٹ|report|فلٹر|فیلٹر|تفصیل|مرکزی|list|فہرست|آج|کل|مہینہ|ماہانہ|ماہ|آئندہ|کھلی|کھولی)/i.test(raw);

  if (agentVerbs) return "agent_action";

  // Clear question phrasing (how much / what / why / happened / is) with a
  // total keyword, timeframe, or tab-hint is a ledger query, not an entry.
  const isQuestion =
    /(کتن|کتنی|کم|کیا|کیوں|کیسے|ہوئی|ہوا|ھے|ہو|؟|how much|what|why|how)/i.test(raw);
  if (isQuestion && (hasTotal || timeframe || tabHint)) {
    return "query_answer";
  }

  // Entry-draft cues: a jama/kharcha/entry keyword with an amount and no
  // question phrasing is a voice entry, not a ledger query.
  if (
    (hasJama || hasKharcha ||
     /نئی|نیا|entry|اندراج|شامل|کرو|کریں|محفوظ|karo/i.test(raw)) &&
    amountText(raw) &&
    !isQuestion
  ) {
    return "entry_draft";
  }
  if (queryCues && (hasTotal || timeframe || tabHint)) {
    return "query_answer";
  }
  if (reportCues) {
    return "filter_or_report";
  }
  return "query_answer";
}

function amountText(raw: string): boolean {
  return /\d[\d,,.]*/.test(raw);
}

// ---------------------------------------------------------------------------
// Main router
// ---------------------------------------------------------------------------

export function parseUtterance(
  rawText: string,
  options: {
    entryParse?: {
      cleanText: string;
      extractedAmount: number;
      detectedType: "jama" | "kharcha";
      detectedMember: string;
      detectedCategory: string;
    } | null;
  } = {}
): ParsedUtterance {
  const raw = normalizeUrduWhitespace(rawText);
  if (!raw) {
    return blankParsedUtterance("براہِ کرم کوئی جملہ بولیں یا درج کریں");
  }

  const lower = raw.toLowerCase();
  const timeframe = parseRelativeTimeframe(raw);
  const tabHint = detectTabHint(raw, lower);
  const action = classifyIntent(raw, lower, timeframe, tabHint);
  // صفر کا مطلب ہے «رقم نہیں سنی گئی» — پھر بھی کوئی فرضی رقم نہیں بنتی۔
  const verifiedAmount = options.entryParse?.extractedAmount;
  const amount =
    typeof verifiedAmount === "number" && verifiedAmount > 0
      ? verifiedAmount
      : extractAmountFromUtterance(raw);
  const party = options.entryParse?.detectedMember ?? detectParty(raw, lower);
  const category = options.entryParse?.detectedCategory ?? detectCategoryHint(raw, lower);
  const traceId = createEntryId();

  const replyUrdu = buildReply(action, timeframe, tabHint, amount, party, category);
  const confidence = computeConfidence(action, timeframe, tabHint, amount, party, category);

  const entities: UtteranceEntities = {
    amount,
    timeframe: timeframe ? timeframe.labelUrdu : "",
    party,
    category,
    windowText: timeframe ? `${timeframe.labelUrdu}` : "",
    tabHint,
  };

  return {
    urduText: raw,
    languageTag: "ur",
    action,
    subKind: subKindFor(action, tabHint, timeframe, raw),
    entities,
    replyUrdu,
    confidence,
    traceId,
  };
}

function blankParsedUtterance(fallbackReply: string): ParsedUtterance {
  return {
    urduText: "",
    languageTag: "ur",
    action: "query_answer",
    subKind: "no_intent",
    entities: {
      amount: 0,
      timeframe: "",
      party: "",
      category: "",
      windowText: "",
      tabHint: "",
    },
    replyUrdu: fallbackReply,
    confidence: 0,
    traceId: createEntryId(),
  };
}

function subKindFor(
  action: IntelligenceAction,
  tabHint: "jama" | "kharcha" | "baqi" | "",
  timeframe: TimeframeBounds | null,
  raw: string
): string {
  if (action === "entry_draft") {
    return tabHint === "jama" ? "entry_draft_jama" : tabHint === "kharcha" ? "entry_draft_kharcha" : "entry_draft_generic";
  }
  if (action === "query_answer") {
    if (timeframe) {
      if (timeframe.labelUrdu.includes("آج")) return "query_today";
      if (timeframe.labelUrdu.includes("پچھلے")) return "query_last_period";
      return "query_period";
    }
    if (tabHint) return "query_" + tabHint;
    return "query_general";
  }
  if (action === "filter_or_report") {
    if (tabHint === "baqi") return "report_baqi";
    if (tabHint === "jama") return "report_jama";
    if (tabHint === "kharcha") return "report_kharcha";
    return "report_general";
  }
  if (action === "agent_action") {
    if (/حذف|ڈیلیٹ|delete|ختم|hata|ہٹا/i.test(raw)) return "agent_delete";
    if (/ترمیم|بدلی|ترمیم|edit|update|بدلی/i.test(raw)) return "agent_edit";
    if (/نئی|نیا|new|entry|اندراج|شامل|کرو|کریں|add/i.test(raw)) return "agent_create";
    if (/بیک|import|restore|بیک اپ|بیکاپ|backup|ڈاؤن|download/i.test(raw)) return "agent_backup";
    if (/مہینہ|ماہانہ|rollover|ماہ|رجوع|بجٹ|budget|ماہانہ بجٹ/i.test(raw)) return "agent_budget_or_rollover";
    if (/member|میمر|toggle|معطل|تجدید|تبدیلی|قیمت|بجٹ|budget/i.test(raw)) return "agent_member_or_budget";
    return "agent_generic";
  }
  return "unknown";
}

function buildReply(
  action: IntelligenceAction,
  timeframe: TimeframeBounds | null,
  tabHint: "jama" | "kharcha" | "baqi" | "",
  amount: number,
  party: string,
  category: string
): string {
  if (action === "query_answer") {
    const period = timeframe ? timeframe.labelUrdu : "کل";
    const subject = tabHint === "jama" ? "جمع" : tabHint === "kharcha" ? "خرچ" : tabHint === "baqi" ? "بقایا" : "کھاتے";
    return `آپ کے سوال کا جواب دینے کی کوشش کروں گا۔ ${period} ${subject} کی معلومات دیکھنے کی کوشش کروں گا۔`;
  }
  if (action === "filter_or_report") {
    return `فلٹر یا رپورٹ کی طرف اشارہ ملا — میں دیکھ سکتا ہوں۔`;
  }
  if (action === "agent_action") {
    return `کماز میں کوئی-action کا اشارہ ملا۔ صریح تأکید کے بعد ہی کام کروں گا۔`;
  }
  if (action === "entry_draft") {
    return `اندراج کا اشارہ ملا — entry ذخیرہ کرنے کی کوشش کروں گا۔`;
  }
  return "میں درست نہیں سمجھ سکا، دوبارہ کوشش کریں۔";
}

function computeConfidence(
  action: IntelligenceAction,
  timeframe: TimeframeBounds | null,
  tabHint: "jama" | "kharcha" | "baqi" | "",
  amount: number,
  party: string,
  category: string
): number {
  let c = 0.5;
  if (action === "query_answer" && timeframe) c += 0.1;
  if (action === "agent_action") c += 0.05;
  if (tabHint) c += 0.08;
  if (amount > 0) c += 0.07;
  if (party) c += 0.05;
  if (category) c += 0.05;
  if (action === "entry_draft" && amount === 0 && !party && !category) c -= 0.15;
  return Math.max(0, Math.min(1, c));
}

/**
 * مخصوص utterance میں سے relative timeframe وضاحت کرنے والا helper
 * (Public for tests and for Business Manager reports).
 */
export function resolveTimeframe(raw: string): TimeframeBounds | null {
  return parseRelativeTimeframe(raw);
}
