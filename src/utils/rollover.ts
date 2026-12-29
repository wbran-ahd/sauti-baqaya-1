import {
  ArchivedMonth,
  LedgerEntry,
  computeTotals,
  formatEntryTimestamp,
  sanitizeText,
} from "./ledger";

/** حافظے/کلاؤڈ کی حد: ایک محفوظ مہینے میں زیادہ سے زیادہ 1000 اندراجات۔ */
// firestore.rules allows up to 1000 entries inside one archive document.
export const MAX_ARCHIVE_ENTRIES = 1000;

/**
 * Firestore rejects a document larger than 1 MiB. One archive embeds the whole
 * month, and Urdu text takes 2 bytes per character in UTF-8, so 1000 entries of
 * maximum-length text can pass the count cap but still fail the write. Keep a
 * margin below the hard limit and block the rollover with a clear message.
 */
export const MAX_ARCHIVE_JSON_BYTES = 900_000;

export function archiveEntriesByteSize(entries: LedgerEntry[]): number {
  const json = JSON.stringify(entries);
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(json).length;
  }
  // UTF-16 fallback: pronounced Urdu text is ~2 bytes per code unit.
  return json.length * 2;
}

export interface MonthlyRolloverInput {
  entries: LedgerEntry[];
  closingMonthKey: string;
  closingMonthLabel: string;
  nextMonthKey: string;
  nextMonthLabel: string;
  /** Opening (carry-forward) entry کا ممبر نام؛ ڈیفالٹ "نبیل"۔ */
  defaultMemberName?: string;
  /** ٹیسٹوں میں وقت مقرر کرنے کے لیے (ڈیفالٹ Date.now())۔ */
  now?: number;
  /**
   * ایک پہلے سے محفوظ شدہ مہینہ (ادھورے رول اوور کی دوبارہ کوشش)۔ موجود ہونے
   * پر وہی آرکائیو استعمال ہوتی ہے اور صرف بچے ہوئے اندراجات حذف ہوتے ہیں۔
   */
  existingArchive?: ArchivedMonth;
}

export interface MonthlyRolloverPlan {
  archiveId: string;
  archiveRecord: ArchivedMonth;
  openingEntry: LedgerEntry | null;
  oldIds: string[];
  carryAmount: number;
  nextMonthKey: string;
  nextMonthLabel: string;
  totals: { totalJama: number; totalKharcha: number; totalBaqi: number };
  blocked: boolean;
  blockedReason?: string;
  /** If true, this plan was already applied for the same closing month in this session. */
  alreadyApplied: boolean;
  /** If true, a write failed and the rollover was not fully applied. */
  failed?: boolean;
  /** Optional Urdu explanation for blocked, failed or already-applied cases. */
  outcomeNote?: string;
}

function buildOpeningEntryFor(
  carryAmount: number,
  openingEntryId: string,
  closingMonthLabel: string,
  nextMonthLabel: string,
  memberName: string,
  now: number
): LedgerEntry | null {
  if (carryAmount === 0) return null;
  return {
    id: openingEntryId,
    type: carryAmount > 0 ? "jama" : "kharcha",
    title: sanitizeText(
      `پچھلے مہینے (${closingMonthLabel}) کا بقایا بیلنس`,
      140
    ),
    amount: Math.abs(carryAmount),
    memberName: sanitizeText(memberName, 48) || "نبیل",
    dateTime: sanitizeText(formatEntryTimestamp(new Date(now)), 64),
    note: sanitizeText(
      `${closingMonthLabel} کے اختتام پر بچنے والی رقم خودکار طور پر ${nextMonthLabel} میں منتقل ہوئی`,
      240
    ),
    createdAtMs: now,
  };
}

/**
 * صرف حساب کتاب: کسی ذخیرے (local یا cloud) کو نہیں چھوتا۔
 * `performMonthlyArchiveAndRollover` اسی پلان کو نافذ کرتا ہے۔
 *
 * محفوظ گنتی کا قاعده:
 * - پرانے ریکارڈ میں محفوظ/total گنتی کے لیے صرف وہی اندراجات لیتے ہیں جو
 *   واقعی اِس آرکائیو میں داخل ہوتے ہیں۔
 * - carryAmount (بقایا) بھی صرف آرکائیو شدہ حصے سے گنا جاتا ہے، تاکہ
 *   ذخیرے میں حد سے زیادہ اندراجات ہونے پر گنتی غلط نہ بنے۔
 * - حد (MAX_ARCHIVE_ENTRIES = 1000) سے زیادہ اندراجات کی صورت میں رول اوور روک دیا جاتا ہے تاکہ کوئی
 *   اندراج ادھورا نہ رہے اور کوئی اندراج دو بار گنا نہ جائے۔
 */
export function buildMonthlyRolloverPlan(
  input: MonthlyRolloverInput
): MonthlyRolloverPlan {
  const now =
    typeof input.now === "number" && Number.isFinite(input.now)
      ? input.now
      : Date.now();

  const safeArchiveIdBase =
    sanitizeText(input.closingMonthKey, 40).replace(/[^a-zA-Z0-9_-]/g, "-") ||
    "month";
  // Deterministic ids: a retried rollover reuses the same archive document and
  // opening balance entry instead of creating duplicates.
  const archiveId = safeArchiveIdBase;
  const openingEntryId = `${safeArchiveIdBase}-open`;
  const safeNextMonthKey = sanitizeText(input.nextMonthKey, 32) || "next";
  const safeNextMonthLabel =
    sanitizeText(input.nextMonthLabel, 64) || "نیا مہینہ";
  const safeClosingMonthKey = sanitizeText(input.closingMonthKey, 32) || "month";
  const safeClosingMonthLabel =
    sanitizeText(input.closingMonthLabel, 64) || "ماہانہ ریکارڈ";
  const defaultMemberName =
    sanitizeText(input.defaultMemberName, 48) || "نبیل";

  // A stale opening entry from an interrupted rollover belongs to the next
  // month, so never archive it or count it in this month's totals.
  const currentEntries = input.entries.filter((e) => e.id !== openingEntryId);

  // Retry of an interrupted rollover: the archive document is immutable and
  // already carries the month's totals, so reuse it as-is rather than
  // recomputing totals from the leftover entries. Delete only the entries that
  // archive actually contains; entries created afterwards are kept.
  const existing = input.existingArchive;
  if (existing && Array.isArray(existing.entries) && existing.entries.length > 0) {
    const archivedIds = new Set(existing.entries.map((entry) => entry.id));
    const leftoverIds = currentEntries
      .filter((entry) => archivedIds.has(entry.id))
      .map((entry) => entry.id);
    const carryAmount = Number(existing.closingBaqi) || 0;
    return {
      archiveId: sanitizeText(existing.id, 128) || archiveId,
      archiveRecord: existing,
      openingEntry: buildOpeningEntryFor(
        carryAmount,
        openingEntryId,
        sanitizeText(existing.monthLabel, 64) || safeClosingMonthLabel,
        safeNextMonthLabel,
        defaultMemberName,
        now
      ),
      oldIds: leftoverIds,
      carryAmount,
      nextMonthKey: safeNextMonthKey,
      nextMonthLabel: safeNextMonthLabel,
      totals: {
        totalJama: Number(existing.totalJama) || 0,
        totalKharcha: Number(existing.totalKharcha) || 0,
        totalBaqi: carryAmount,
      },
      blocked: false,
      alreadyApplied: false,
      outcomeNote:
        "پچھلی نامکمل رول اوور مکمل کی جا رہی ہے — محفوظ شدہ مہینہ برقرار ہے۔",
    };
  }

  const totalInput = currentEntries.length;
  const overCap = totalInput > MAX_ARCHIVE_ENTRIES;
  const archiveBytes = archiveEntriesByteSize(currentEntries);
  const overBytes = archiveBytes > MAX_ARCHIVE_JSON_BYTES;

  // Archive is built from the whole month when allowed. This keeps totals,
  // oldIds, and carryAmount exactly in sync with what actually gets archived.
  const archiveEntries = currentEntries.map((e) => ({
    id: e.id,
    type: e.type,
    title: e.title,
    amount: Number(e.amount) || 0,
    memberName: e.memberName,
    dateTime: e.dateTime,
    note: e.note || "",
    createdAtMs: Number(e.createdAtMs) || now,
  }));

  const archivedTotals = computeTotals(archiveEntries);
  const carryAmount = archivedTotals.totalBaqi;

  const archiveRecord: ArchivedMonth = {
    id: archiveId,
    monthKey: safeClosingMonthKey,
    monthLabel: safeClosingMonthLabel,
    totalJama: archivedTotals.totalJama,
    totalKharcha: archivedTotals.totalKharcha,
    closingBaqi: carryAmount,
    entriesCount: archiveEntries.length,
    entries: archiveEntries,
    archivedAtMs: now,
    archivedDateText: sanitizeText(formatEntryTimestamp(new Date(now)), 64),
  };

  const oldIds = archiveEntries.map((item) => item.id);

  const openingEntry: LedgerEntry | null = buildOpeningEntryFor(
    carryAmount,
    openingEntryId,
    safeClosingMonthLabel,
    safeNextMonthLabel,
    defaultMemberName,
    now
  );

  if (overCap || overBytes) {
    const blockedReason = overCap
      ? `ماہانہ ریکارڈ میں اندراجات زیادہ ہیں (${totalInput}/${MAX_ARCHIVE_ENTRIES})۔ ` +
        `پہلے ریکارڈ صاف کریں یا پُرانا مہینہ مشق/بیک اپ کے بعد حذف کریں۔`
      : `ماہانہ ریکارڈ کا حجم زیادہ ہے (${Math.round(archiveBytes / 1024)} KB)۔ ` +
        `کچھ طویل نوٹ مختصر کریں یا پُرانا مہینہ الگ بیک اپ کر کے اندراجات حذف کریں، پھر دوبارہ کوشش کریں۔`;
    return {
      archiveId,
      archiveRecord,
      openingEntry: null,
      oldIds: [],
      carryAmount: 0,
      nextMonthKey: safeNextMonthKey,
      nextMonthLabel: safeNextMonthLabel,
      totals: archivedTotals,
      blocked: true,
      blockedReason,
      alreadyApplied: false,
      outcomeNote: blockedReason,
    };
  }

  return {
    archiveId,
    archiveRecord,
    openingEntry,
    oldIds,
    carryAmount,
    nextMonthKey: safeNextMonthKey,
    nextMonthLabel: safeNextMonthLabel,
    totals: archivedTotals,
    blocked: false,
    alreadyApplied: false,
  };
}

/** ذخیرے کے وہ کام جو rollover کے دوران درکار ہوتے ہیں (cloud یا local)۔ */
export interface MonthlyRolloverAtomicOps {
  archive: ArchivedMonth;
  month: { monthKey: string; label: string };
  previousMonth: { monthKey: string; label: string };
  openingEntry: LedgerEntry | null;
  deleteIds: string[];
}

export interface MonthlyRolloverIO {
  saveArchive(record: ArchivedMonth): Promise<void>;
  updateFamilyMonth(next: { monthKey: string; label: string }): Promise<void>;
  deleteEntry(entryId: string): Promise<void>;
  saveEntry(entry: LedgerEntry): Promise<void>;
  /**
   * Optional atomic commit (e.g. a Firestore write batch). When present and
   * the plan fits within the backend write limit, the whole rollover is
   * committed in one unit so a partial failure cannot lose data.
   */
  commitAtomic?(ops: MonthlyRolloverAtomicOps): Promise<void>;
}

/** Firestore allows at most 500 writes in one batch. */
export const MAX_ATOMIC_ROLLOVER_WRITES = 500;

/**
 * رول اوور کے لیے ایک یقینی شناخت (idempotency key)۔
 * اِس کی مدد سے ایک ہی مہینے کا رول اوور دوبارہ نہیں چلتا۔
 */
export function rolloverIdempotencyKey(
  closingMonthKey: string,
  nextMonthKey: string
): string {
  return `rollover:${sanitizeText(closingMonthKey, 32) || "month"}:${sanitizeText(nextMonthKey, 32) || "next"}`;
}


/**
 * ماہانہ آرکائیو + رول اوور کا بچا ہوا بہاؤ۔
 * - سب سے پہلے پلان بنتا ہے (کسی بھی نوشتاری پر اثر نہیں)۔
 * - اگر پلان روکا گیا ہو تو کوئی نوشتاری نہیں ہوتی۔
 * - اگر `io` موجود ہو تو تمام تبدیلیاں ایک ترتیب میں ہوتی ہیں، اور اگر کسی
 *   مرحلے میں خرابی آ جائے تو بہترین کوشش (best-effort) کی جاتی ہے: پرانا
 *   مہینہ دوبارہ سیٹ کرنا اور ایک غیر یقینی واپسی کا لے جانا۔
 * - ایک ہی مہینے کی رول اوور کی تکرار روکنے کے لیے `idempotencyKey`
 *   ہر بار استعمال ہوتا ہے۔
 */

/**
 * اس session کے دوران پہلے سے لاگو کردہ رول اوور کی کلیدیں۔
 * یکساں درخواستیں (دوبارہ کلک یا اثر) لکھنے کی دوبارہ تکرار روکتی ہیں۔
 */
const appliedIdempotencyKeys = new Set<string>();

/**
 * ٹیسٹنگ کے لیے استعمال ہونے والی کلیدیں صاف کر دے۔
 * سرور/یونٹ ٹیسٹ میں درمیانی سیٹ صاف کرنے کے لیے۔
 */
export function resetAppliedIdempotencyKeys(): void {
  appliedIdempotencyKeys.clear();
}

export async function performMonthlyArchiveAndRollover(
  input: MonthlyRolloverInput,
  io?: MonthlyRolloverIO | null,
  idempotencyKey?: string
): Promise<MonthlyRolloverPlan> {
  const plan = buildMonthlyRolloverPlan(input);
  if (!io) return plan;

  if (plan.blocked) {
    return {
      ...plan,
      alreadyApplied: false,
    };
  }

  const key = idempotencyKey ?? rolloverIdempotencyKey(
    input.closingMonthKey,
    input.nextMonthKey
  );

  if (appliedIdempotencyKeys.has(key)) {
    return {
      ...plan,
      alreadyApplied: true,
      outcomeNote: "یہ رول اوور پہلے سے لاگو کردہ ہے۔",
    };
  }

  const previousMonth = {
    monthKey: input.closingMonthKey,
    label: input.closingMonthLabel,
  };
  const nextMonth = {
    monthKey: plan.nextMonthKey,
    label: plan.nextMonthLabel,
  };

  // Preferred path: one atomic commit (Firestore write batch). Nothing changes
  // when any single write in the batch fails.
  const writeCount = 2 + plan.oldIds.length + (plan.openingEntry ? 1 : 0);
  if (io.commitAtomic && writeCount <= MAX_ATOMIC_ROLLOVER_WRITES) {
    try {
      await io.commitAtomic({
        archive: plan.archiveRecord,
        month: nextMonth,
        previousMonth,
        openingEntry: plan.openingEntry,
        deleteIds: plan.oldIds,
      });
    } catch (error) {
      return {
        ...plan,
        alreadyApplied: false,
        failed: true,
        blocked: false,
        outcomeNote:
          "ماہانہ رول اوور ایک ہی بار میں محفوظ نہیں ہو سکا — مہینہ تبدیل نہیں ہوا اور کوئی اندراج حذف نہیں ہوا۔ دوبارہ کوشش کریں۔",
      };
    }
    appliedIdempotencyKeys.add(key);
    return {
      ...plan,
      alreadyApplied: true,
      failed: false,
      blocked: false,
    };
  }

  // Fallback for plans larger than one batch: safe ordered writes.
  // 1) Archive the whole month first, so old entries are always recoverable.
  try {
    await io.saveArchive(plan.archiveRecord);
  } catch (error) {
    return {
      ...plan,
      alreadyApplied: false,
      failed: true,
      outcomeNote:
        "پرانا مہینہ محفوظ کرنے میں مسئلہ آیا — مہینہ تبدیل نہیں ہوا اور کوئی اندراج حذف نہیں ہوئے۔",
    };
  }

  // 2) Save the carry-forward entry before touching the month or old entries,
  // so a later failure can never lose the opening balance.
  if (plan.openingEntry) {
    try {
      await io.saveEntry(plan.openingEntry);
    } catch (error) {
      return {
        ...plan,
        alreadyApplied: false,
        failed: true,
        outcomeNote:
          "نئے مہینے کا افتتاحی بیلنس محفوظ نہیں ہو سکا — مہینہ تبدیل نہیں کیا گیا اور کوئی اندراج حذف نہیں ہوا۔",
        blocked: false,
      };
    }
  }

  // 3) Advance the month only after the archive and opening balance exist.
  try {
    await io.updateFamilyMonth(nextMonth);
  } catch (error) {
    // Best-effort revert: try to set the old month back.
    try {
      await io.updateFamilyMonth(previousMonth);
    } catch {
      // revert ignored
    }
    return {
      ...plan,
      alreadyApplied: false,
      failed: true,
      outcomeNote:
        "مہینہ آگے بڑھانے میں مسئلہ آیا — بچنے کی کوشش کی گئی، لیکن کوئی اندراج حذف نہیں ہوئے۔",
      blocked: false,
    };
  }

  // 4) Delete old entries last; the archive is already durable.
  for (const oldId of plan.oldIds) {
    try {
      await io.deleteEntry(oldId);
    } catch (error) {
      // Best-effort: if deletion fails mid-batch, stop deleting further entries
      // and revert the month so the month change does not stay half-done.
      try {
        await io.updateFamilyMonth(previousMonth);
      } catch {
        // revert ignored
      }
      return {
        ...plan,
        alreadyApplied: false,
        failed: true,
        outcomeNote:
          "کچھ پرانے اندراجات حذف نہیں ہوئے — بچنے کی کوشش کی گئی، مہینہ پچھلا کر دیا گیا۔",
        blocked: false,
      };
    }
  }

  appliedIdempotencyKeys.add(key);

  return {
    ...plan,
    alreadyApplied: true,
    failed: false,
    blocked: false,
  };
}
