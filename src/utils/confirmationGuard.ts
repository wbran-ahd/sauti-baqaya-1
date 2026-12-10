// صوتی بقیہ — تصدیق گارڈ (Confirmation Guard)
//
// مقصد: آواز سے بننے والی ہر تبدیلی (create/update/delete/rollover/…) کو
// محفوظ طریقے سے تصدیق کے ساتھ باندھنا۔ یہ ماڈیول خالص (pure) ہے — کوئی
// Firestore، UI یا DOM رسائی نہیں کرتا۔
//
// قواعد:
// 1) تصدیق کی میعاد 60 سیکنڈ ہے۔ گزرنے پر تصدیق خود باطل ہو جاتی ہے۔
// 2) تصدیق اُس وقت کے ڈیٹا اسنیپ شاٹ (fingerprint) سے بندھی ہے۔ ڈیٹا بدلا تو
//    پرانی تصدیق باطل — غلط ریکارڈ پر تبدیلی نہیں لگ سکتی۔
// 3) رقم، نام، قسم اور کیٹیگری صرف `parseVoiceCommand` (ledger.ts) کے
//    تصدیق شدہ نتائج سے آتے ہیں۔ یہ ماڈیول کوئی رقم خود نہیں بناتا۔

import type { AgentPreview } from "./intelligence";
import { formatPKR } from "./ledger";

export const CONFIRMATION_TTL_MS = 60_000;

// ---------------------------------------------------------------------------
// ڈیٹا اسنیپ شاٹ (fingerprint)
// ---------------------------------------------------------------------------

export interface LedgerFingerprint {
  entriesCount: number;
  /** اندراجات (id + رقم + عنوان) کا ہلکا checksum — ترمیم پکڑنے کے لیے۔ */
  entriesDigest: number;
  latestEntryMs: number;
  membersCount: number;
  membersDigest: number;
  monthlyBudget: number;
  activeMonthKey: string;
}

export interface LedgerFingerprintInput {
  entries: Array<{
    id: string;
    title?: string;
    amount?: number;
    createdAtMs?: number;
  }>;
  members: Array<{ id: string; name?: string; active?: boolean }>;
  monthlyBudget: number;
  activeMonthKey: string;
}

function fnv1a(seed: number, text: string): number {
  let hash = seed;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function fingerprintLedger(
  input: LedgerFingerprintInput
): LedgerFingerprint {
  let latestEntryMs = 0;
  let entriesDigest = 2166136261;
  for (const e of input.entries) {
    const ms = typeof e.createdAtMs === "number" ? e.createdAtMs : 0;
    if (ms > latestEntryMs) latestEntryMs = ms;
    entriesDigest = fnv1a(
      entriesDigest,
      `${e.id}|${typeof e.amount === "number" ? e.amount : 0}|${e.title || ""};`
    );
  }

  let membersDigest = 2166136261;
  for (const m of input.members) {
    membersDigest = fnv1a(
      membersDigest,
      `${m.id}|${m.name || ""}|${m.active === false ? 0 : 1};`
    );
  }

  return {
    entriesCount: input.entries.length,
    entriesDigest,
    latestEntryMs,
    membersCount: input.members.length,
    membersDigest,
    monthlyBudget: typeof input.monthlyBudget === "number" ? input.monthlyBudget : 0,
    activeMonthKey: input.activeMonthKey || "",
  };
}

export function sameFingerprint(
  a: LedgerFingerprint,
  b: LedgerFingerprint
): boolean {
  return (
    a.entriesCount === b.entriesCount &&
    a.entriesDigest === b.entriesDigest &&
    a.latestEntryMs === b.latestEntryMs &&
    a.membersCount === b.membersCount &&
    a.membersDigest === b.membersDigest &&
    a.monthlyBudget === b.monthlyBudget &&
    a.activeMonthKey === b.activeMonthKey
  );
}

// ---------------------------------------------------------------------------
// اندراج کا ڈرافٹ (صرف ledger.ts کے تصدیق شدہ نتائج سے)
// ---------------------------------------------------------------------------

export interface VerifiedVoiceParse {
  cleanText: string;
  extractedAmount: number;
  detectedType: "jama" | "kharcha";
  detectedMember: string;
  detectedCategory: string;
}

export interface EntryDraft {
  type: "jama" | "kharcha";
  title: string;
  amount: number;
  memberName: string;
  category: string;
  note: string;
}

const MAX_TITLE = 140;
const MAX_NOTE = 240;

/**
 * تصدیق شدہ صوتی پارس سے فارم کا ڈرافٹ بناتا ہے۔ رقم نہ ملے یا صفر ہو تو
 * null — تاکہ خالی/من گھڑت رقم کبھی فارم میں نہ جائے۔
 */
export function buildEntryDraft(
  parsed: VerifiedVoiceParse | null | undefined
): EntryDraft | null {
  if (!parsed) return null;
  const amount = parsed.extractedAmount;
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const title = String(parsed.cleanText || "").trim().slice(0, MAX_TITLE);
  const category = String(parsed.detectedCategory || "").trim();
  const memberName = String(parsed.detectedMember || "").trim();

  return {
    type: parsed.detectedType === "jama" ? "jama" : "kharcha",
    title,
    amount,
    memberName,
    category,
    note: `${category} • آواز سے تصدیق شدہ`.slice(0, MAX_NOTE),
  };
}

export function draftSummaryUrdu(draft: EntryDraft): string {
  const typeLabel = draft.type === "jama" ? "جمع" : "خرچ";
  return [
    `قسم: ${typeLabel}`,
    `رقم: ${formatPKR(draft.amount)}`,
    `فرد: ${draft.memberName || "طے نہیں"}`,
    `کیٹیگری: ${draft.category || "طے نہیں"}`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// پینڈنگ تصدیق
// ---------------------------------------------------------------------------

export interface PendingConfirmation {
  preview: AgentPreview;
  rawUtterance: string;
  /** صرف تصدیق شدہ اعداد؛ null ہو تو فارم بھرنے کے بجائے صارف خود بھرے گا۔ */
  draft: EntryDraft | null;
  fingerprint: LedgerFingerprint;
  createdAtMs: number;
  traceId: string;
}

export type ConfirmationVerdict = "valid" | "expired" | "stale";

export interface ConfirmationCheck {
  verdict: ConfirmationVerdict;
  messageUrdu: string;
  remainingMs: number;
}

export function checkPendingConfirmation(
  pending: PendingConfirmation,
  nowMs: number,
  currentFingerprint: LedgerFingerprint
): ConfirmationCheck {
  const age = nowMs - pending.createdAtMs;
  if (!Number.isFinite(age) || age < 0 || age > CONFIRMATION_TTL_MS) {
    return {
      verdict: "expired",
      messageUrdu:
        "تصدیق کی میعاد (60 سیکنڈ) ختم ہو گئی۔ کوئی تبدیلی نہیں کی گئی — براہِ کرم دوبارہ بولیں۔",
      remainingMs: 0,
    };
  }

  if (!sameFingerprint(pending.fingerprint, currentFingerprint)) {
    return {
      verdict: "stale",
      messageUrdu:
        "کھاتے کا ڈیٹا بدل چکا ہے، اس لیے پرانی تصدیق باطل کر دی گئی۔ کوئی تبدیلی نہیں کی گئی — دوبارہ بولیں۔",
      remainingMs: 0,
    };
  }

  return {
    verdict: "valid",
    messageUrdu: "",
    remainingMs: CONFIRMATION_TTL_MS - age,
  };
}

// ---------------------------------------------------------------------------
// "ہاں" / "نہیں" کی شناخت (اردو + رومن)
// ---------------------------------------------------------------------------

const AFFIRMATIVE_PHRASES = [
  "ہاں",
  "جی ہاں",
  "جی",
  "تصدیق",
  "تصدیق کرو",
  "ٹھیک ہے",
  "ٹھیک",
  "درست ہے",
  "درست",
  "کر دو",
  "محفوظ کرو",
  "محفوظ کریں",
  "شامل کرو",
  "yes",
  "yeah",
  "yep",
  "haan",
  "han",
  "ha",
  "theek hai",
  "thik hai",
  "thk hai",
  "sahi hai",
  "confirm",
  "ok",
  "okay",
];

const NEGATIVE_PHRASES = [
  "نہیں",
  "نہیں کرو",
  "نہ کرو",
  "نہ",
  "منسوخ",
  "کینسل",
  "رد",
  "غلط",
  "رہنے دو",
  "چھوڑ دو",
  "no",
  "nope",
  "nahi",
  "nahin",
  "na",
  "cancel",
  "mat karo",
  "rehne do",
];

const MAX_COMMAND_CHARS = 48;

function normalizeSpeech(text: string): string {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED]/g, "") // اعراب
    .replace(/[؟?!.,،؛:"'()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasPhrase(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`, "u").test(text);
}

/** "نہیں" پہلے جانچا جاتا ہے تاکہ "ٹھیک ہے نہیں" مسترد ہو۔ */
export function isNegativeUtterance(text: string): boolean {
  const t = normalizeSpeech(text);
  if (!t) return false;
  return NEGATIVE_PHRASES.some((p) => hasPhrase(t, p));
}

export function isAffirmativeUtterance(text: string): boolean {
  const t = normalizeSpeech(text);
  if (!t || t.length > MAX_COMMAND_CHARS) return false;
  if (isNegativeUtterance(t)) return false;
  return AFFIRMATIVE_PHRASES.some((p) => hasPhrase(t, p));
}

// ---------------------------------------------------------------------------
// صارف کے لیے واضح اردو پیغام
// ---------------------------------------------------------------------------

export function buildConfirmationPrompt(pending: PendingConfirmation): string {
  const lines: string[] = [pending.preview.confirmUrdu];
  if (pending.draft) {
    lines.push("تصدیق سے پہلے یہ تفصیلات جانچیں:");
    lines.push(draftSummaryUrdu(pending.draft));
  } else {
    lines.push(pending.preview.detailUrdu);
    lines.push("رقم واضح نہیں سنی گئی — تصدیق پر فارم خود بھرنا ہو گا۔");
  }
  lines.push("تصدیق کے لیے «ہاں» کہیں — منسوخ کے لیے «نہیں»۔");
  return lines.join("\n");
}
