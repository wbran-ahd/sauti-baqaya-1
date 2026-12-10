// صوتی بقیہ — سیشن کانٹیکسٹ (صرف ریم میں، 10 منٹ)
//
// مقصد: صارف کی پچھلی 5–6 باتوں کو یاد رکھنا، تاکہ «اُس نے»، «پچھلا اندراج»
// جیسے حوالے سمجھ میں آئیں۔
//
// سخت اصول:
//  • یہ ماڈیول رقوم کبھی محفوظ نہیں کرتا۔ `SessionTurn` میں رقم کا کوئی
//    فیلڈ نہیں ہے۔ رقم صرف `entries` (اصل کھاتہ) سے پڑھی جاتی ہے۔
//  • کچھ ڈسک پر نہیں لکھا جاتا۔ صفحہ بند ہونے پر سب ختم۔
//  • 10 منٹ بعد پرانی باتیں خود بخود بے کار ہو جاتی ہیں۔
//  • زیادہ سے زیادہ 6 باتیں رکھی جاتی ہیں۔
//
// UI/UX impact: صفر۔ صرف متن کی سمجھ۔

export const SESSION_TTL_MS = 10 * 60_000; // 10 منٹ
export const SESSION_MAX_TURNS = 6;

export type SessionTurnKind = "entry" | "query" | "confirm" | "other";

export interface SessionTurn {
  at: number;
  kind: SessionTurnKind;
  entryType?: "jama" | "kharcha";
  memberName?: string;
  category?: string;
  title?: string;
  /** محفوظ شدہ اندراج کی شناخت — رقم نہیں۔ */
  entryId?: string;
}

export interface SessionEntrySummary {
  entryId: string;
  entryType: "jama" | "kharcha";
  memberName?: string;
  category?: string;
  title?: string;
}

// صرف ریم: کوئی storage، کوئی Firestore نہیں۔
let turns: SessionTurn[] = [];
let lastSavedEntry: (SessionEntrySummary & { at: number }) | null = null;

function prune(now: number): void {
  turns = turns.filter((t) => now - t.at <= SESSION_TTL_MS);
  if (lastSavedEntry && now - lastSavedEntry.at > SESSION_TTL_MS) {
    lastSavedEntry = null;
  }
}

/** سیشن میں ایک بات شامل کرتا ہے (رقم کے بغیر)۔ */
export function recordSessionTurn(
  turn: Omit<SessionTurn, "at"> & { at?: number },
  now: number = Date.now()
): SessionTurn {
  prune(now);
  const entry: SessionTurn = {
    at: turn.at ?? now,
    kind: turn.kind,
    entryType: turn.entryType,
    memberName: turn.memberName,
    category: turn.category,
    title: turn.title,
    entryId: turn.entryId,
  };
  turns.push(entry);
  if (turns.length > SESSION_MAX_TURNS) {
    turns = turns.slice(turns.length - SESSION_MAX_TURNS);
  }
  return entry;
}

/** محفوظ ہونے والے اندراج کا خلاصہ یاد رکھتا ہے (رقم کے بغیر)۔ */
export function rememberSavedEntry(
  summary: SessionEntrySummary,
  now: number = Date.now()
): void {
  prune(now);
  lastSavedEntry = { ...summary, at: now };
  recordSessionTurn(
    {
      kind: "entry",
      entryType: summary.entryType,
      memberName: summary.memberName,
      category: summary.category,
      title: summary.title,
      entryId: summary.entryId,
    },
    now
  );
}

/** اب تک کی زندہ باتیں (پرانی خود بخود نکال دی جاتی ہیں)۔ */
export function getSessionTurns(now: number = Date.now()): SessionTurn[] {
  prune(now);
  return turns.map((t) => ({ ...t }));
}

/** سیشن کا آخری بات (اگر کوئی ہو)۔ */
export function getLastSessionTurn(now: number = Date.now()): SessionTurn | null {
  const live = getSessionTurns(now);
  return live.length ? live[live.length - 1] : null;
}

/** سیشن میں یاد رکھا گیا آخری محفوظ اندراج (رقم کے بغیر)۔ */
export function getLastSavedEntry(
  now: number = Date.now()
): SessionEntrySummary | null {
  prune(now);
  if (!lastSavedEntry) return null;
  const { entryId, entryType, memberName, category, title } = lastSavedEntry;
  return { entryId, entryType, memberName, category, title };
}

/** سیشن ختم (صرف ریم)۔ */
export function clearSessionContext(): void {
  turns = [];
  lastSavedEntry = null;
}

// ---------------------------------------------------------------------------
// حوالوں کی پہچان
// ---------------------------------------------------------------------------

export type SessionReference = "member" | "entry" | "none";

const MEMBER_PRONOUNS = [
  /(?:اُس|اس|اُن|ان|انہوں|انھوں|انہوں)\s*نے/,
  /\b(?:usne|us\s+ne|unhone|unhon\s+ne|un\s+ne)\b/i,
];

const ENTRY_NOUNS =
  /(اندراج|کھاتہ|خرچ|جمع|ریکارڈ|لین\s*دین|entry|record)/i;

const ENTRY_POINTERS =
  /(پچھل|پچھلی|پچھلے|پچھلا|گزشتہ|اوپر\s*والا|اوپر\s*والی|وہ\s*والا|وہ\s*والی|وہی|پہلے\s*والا|پہلے\s*والی)/;

const ENTRY_ROMAN_POINTERS =
  /\b(?:pichla|pichhla|pichli|pichhli|pichle|pichhle|wo\s+wala|wo\s+wali|wohi|same|dobara|phir\s+se)\b/i;

// تاریخ کے الفاظ: «پچھلے مہینے» حوالہ نہیں، وقت ہے۔
const DATE_WORDS =
  /(مہین|ماہ|ہفت|سال|دن|month|week|year|day)/i;

/** متن میں حوالہ ہے یا نہیں: «member»، «entry»، یا «none»۔ */
export function detectSessionReference(rawText: string): SessionReference {
  const text = String(rawText || "").trim();
  if (!text) return "none";

  const member = MEMBER_PRONOUNS.some((re) => re.test(text));
  if (member) return "member";

  if (ENTRY_NOUNS.test(text) && (ENTRY_POINTERS.test(text) || ENTRY_ROMAN_POINTERS.test(text))) {
    // «پچھلے مہینے کا خرچ» = تاریخ، اندراج کا حوالہ نہیں۔
    if (DATE_WORDS.test(text)) return "none";
    return "entry";
  }

  // «dobara» / «phir se» / «وہی» جیسے الفاظ اندراج کی طرف اشارہ ہیں۔
  if (/\b(?:dobara|phir\s+se|same|wohi)\b/i.test(text) || /(وہی|دوبارہ|پھر\s*سے)/.test(text)) {
    if (!DATE_WORDS.test(text)) return "entry";
  }

  return "none";
}

export interface SessionResolution {
  reference: SessionReference;
  /** متن جو پارسر کو دینا ہے (رقم شامل نہیں کی جاتی)۔ */
  text: string;
  memberName?: string;
  entryId?: string;
  title?: string;
  /** صارف کے لیے مختصر وضاحت (اردو)۔ */
  noteUrdu: string;
}

/**
 * «اُس نے» / «پچھلا اندراج» جیسے حوالوں کو سیشن سے جوڑتا ہے۔
 * رقم کبھی شامل یا محفوظ نہیں ہوتی: صرف نام، عنوان اور شناخت۔
 */
export function resolveSessionReference(
  rawText: string,
  now: number = Date.now()
): SessionResolution {
  const text = String(rawText || "");
  const reference = detectSessionReference(text);
  if (reference === "none") {
    return { reference: "none", text, noteUrdu: "" };
  }

  if (reference === "member") {
    const saved = getLastSavedEntry(now);
    const lastTurn = getLastSessionTurn(now);
    const memberName = saved?.memberName || lastTurn?.memberName;
    if (!memberName) {
      return {
        reference: "member",
        text,
        noteUrdu: "«اُس نے» کا کوئی پچھلا نام سیشن میں نہیں ملا۔ نام ساتھ بتائیں۔",
      };
    }
    // نام آگے لگاتے ہیں تاکہ پارسر ممبر پہچان لے۔ رقم نہیں چھیڑی جاتی۔
    return {
      reference: "member",
      text: `${memberName} ${text}`,
      memberName,
      noteUrdu: `«اُس نے» کا مطلب: ${memberName}۔`,
    };
  }

  const saved = getLastSavedEntry(now);
  if (!saved) {
    return {
      reference: "entry",
      text,
      noteUrdu: "پچھلا اندراج سیشن میں نہیں ملا۔ پہلے کوئی اندراج محفوظ کریں۔",
    };
  }
  return {
    reference: "entry",
    text,
    entryId: saved.entryId,
    memberName: saved.memberName,
    title: saved.title,
    noteUrdu: `پچھلا اندراج: «${saved.title || "بغیر عنوان"}» — ${saved.memberName || "نام نہیں"}۔`,
  };
}
