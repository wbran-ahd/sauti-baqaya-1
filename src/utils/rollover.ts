import {
  ArchivedMonth,
  LedgerEntry,
  computeTotals,
  createEntryId,
  formatEntryTimestamp,
  sanitizeText,
} from "./ledger";

/** حافظے/کلاؤڈ کی حد: ایک محفوظ مہینے میں زیادہ سے زیادہ 500 اندراجات۔ */
export const MAX_ARCHIVE_ENTRIES = 500;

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
  /** Optional Urdu explanation for blocked or already-applied cases. */
  outcomeNote?: string;
}

/**
 * صرف حساب کتاب: کسی ذخیرے (local یا cloud) کو نہیں چھوتا۔
 * `performMonthlyArchiveAndRollover` اسی پلان کو نافذ کرتا ہے۔
 *
 * محفوظ گنتی کا قاعده:
 * - پرانے ریکارڈ میں محفوظ/total کو صرف وہی اندراجات لیتے ہیں جو 실제로
 *   اس آرکائیو میں داخل ہوتے ہیں۔
 * - carryAmount (بقایا) بھی صرف آرکائیو شدہ حصے سے گنا جاتا ہے، تاکہ
 *   ذخیرے میں 500 سے زیادہ اندراجات ہونے پر باقی گنتی سر学的 نہ بنے۔
 * - 500 سے زیادہ اندراجات کی صورت میں رول اوور روک دیا جاتا ہے تاکہ کوئی
 *   اندراج ادھورا نہ رہے aur کوئی اندراج دو بار گنا نہ جائے۔
 */
export function buildMonthlyRolloverPlan(
  input: MonthlyRolloverInput
): MonthlyRolloverPlan {
  const now =
    typeof input.now === "number" && Number.isFinite(input.now)
      ? input.now
      : Date.now();

  const totalInput = input.entries.length;
  const overCap = totalInput > MAX_ARCHIVE_ENTRIES;

  // Archive is built from the whole month when allowed. This keeps totals,
  // oldIds, and carryAmount exactly in sync with what actually gets archived.
  const archiveEntries = input.entries.map((e) => ({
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

  const safeClosingMonthKey = sanitizeText(input.closingMonthKey, 32) || "month";
  const safeClosingMonthLabel =
    sanitizeText(input.closingMonthLabel, 64) || "ماہانہ ریکارڈ";
  const safeNextMonthKey = sanitizeText(input.nextMonthKey, 32) || "next";
  const safeNextMonthLabel =
    sanitizeText(input.nextMonthLabel, 64) || "نیا مہینہ";

  const archiveId = `${
    sanitizeText(input.closingMonthKey, 40).replace(/[^a-zA-Z0-9_-]/g, "-") ||
    createEntryId()
  }-${now}`;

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

  const openingEntry: LedgerEntry | null =
    carryAmount !== 0
      ? {
          id: createEntryId(),
          type: carryAmount > 0 ? "jama" : "kharcha",
          title: sanitizeText(
            `پچھلے مہینے (${safeClosingMonthLabel}) کا بقایا بیلنس`,
            140
          ),
          amount: Math.abs(carryAmount),
          memberName:
            sanitizeText(input.defaultMemberName, 48) || "نبیل",
          dateTime: sanitizeText(formatEntryTimestamp(new Date(now)), 64),
          note: sanitizeText(
            `${safeClosingMonthLabel} کے اختتام پر بچنے والی رقم خودکار طور پر ${safeNextMonthLabel} میں منتقل ہوئی`,
            240
          ),
          createdAtMs: now,
        }
      : null;

  if (overCap) {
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
      blockedReason:
        `ماہانہ ریکارڈ میں اندراجات زیادہ ہیں (${totalInput}/${MAX_ARCHIVE_ENTRIES})۔ ` +
        `پہلے ریکارڈ صاف کریں یا پُرانا مہینہ مشق/بیک اپ کے بعد حذف کریں۔`,
      alreadyApplied: false,
      outcomeNote:
        `ماہانہ ریکارڈ میں اندراجات زیادہ ہیں (${totalInput}/${MAX_ARCHIVE_ENTRIES})۔ ` +
        `پہلے ریکارڈ صاف کریں یا پُرانا مہینہ مشق/بیک اپ کے بعد حذف کریں۔`,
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
export interface MonthlyRolloverIO {
  saveArchive(record: ArchivedMonth): Promise<void>;
  updateFamilyMonth(next: { monthKey: string; label: string }): Promise<void>;
  deleteEntry(entryId: string): Promise<void>;
  saveEntry(entry: LedgerEntry): Promise<void>;
}

/**
 *ロールوVeer کے لیے ایک یقینی شناخت (idempotency key)。
 * اِس کی مدد سے ایک ہی مہینے کا رول اوور دوبارہ نہ چلا ہو۔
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
 * - اگر `io` موجود ہو تو تمام교환ات ایک ترتیب میں ہوتے ہیں، اور اگر کسی
 *   مرحلے میں خرابی آ جائے تو跡本を 최선 کی کوشش کی جاتی ہے: پرانا مہینہ
 *   دوبارہ سیٹ کرنے کی پیداوار (best-effort) اور ایک غیر یقینی واپسی کا لے جانا۔
 * - ایک ہی مہینے کی رول اوور کی تکرار 상태와ید کرنے کے لیے `idempotencyKey`
 *   کوہرscheinlich استعمال ہوتا ہے۔
 */

/**
 * اس session کے دوران پہلے سے لاگو کردہ رول اوور کی کلیدیں۔
 * یکساں درخواستیں (دوبارہ کلک یا اثر) writings کی دوبارہ 실행 روکتی ہیں۔
 */
const appliedIdempotencyKeys = new Set<string>();

/**
 * ٹیسٹنگ کے لیے استعمال ہونے والی کلیدیں صاف کر دے۔
 * سرور/یونٹ ٹیسٹ میں ladder درمیانہ سیٹ صاف کرنے کے لیے۔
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

  try {
    await io.saveArchive(plan.archiveRecord);
  } catch (error) {
    return {
      ...plan,
      alreadyApplied: false,
      outcomeNote:
        "پرانا مہینہ محفوظ کرنے میں مسئلہ آیا — مہینہ تبدیل نہیں ہوا اور کوئی اندراج حذف نہیں ہوئے۔",
    };
  }

  try {
    await io.updateFamilyMonth({
      monthKey: plan.nextMonthKey,
      label: plan.nextMonthLabel,
    });
  } catch (error) {
    // Best-effort revert: try to set the old month back.
    try {
      await io.updateFamilyMonth({
        monthKey: input.closingMonthKey,
        label: input.closingMonthLabel,
      });
    } catch {
      // revert anything
    }
    return {
      ...plan,
      alreadyApplied: false,
      outcomeNote:
        "مہینہ آگے بڑھانے میں مسئلہ آیا — بچنے کی کوشش کی گئی، لیکن کوئی اندراج حذف نہیں ہوئے۔",
      blocked: false,
    };
  }

  for (const oldId of plan.oldIds) {
    try {
      await io.deleteEntry(oldId);
    } catch (error) {
      // Best-effort: if deletion fails mid-batch, stop deleting further entries
      // and revert the month so the month change does not stay half-done.
      try {
        await io.updateFamilyMonth({
          monthKey: input.closingMonthKey,
          label: input.closingMonthLabel,
        });
      } catch {
        // revert ignored
      }
      return {
        ...plan,
        alreadyApplied: false,
        outcomeNote:
          "کچھ پرانے اندراجات حذف نہیں ہوئے — بچنے کی کوشش کی گئی، مہینہ پچھلا کر دیا گیا۔",
        blocked: false,
      };
    }
  }

  if (plan.openingEntry) {
    try {
      await io.saveEntry(plan.openingEntry);
    } catch (error) {
      // Opening entry failed; month is already advanced and old entries deleted.
      // Best-effort: we cannot undo the deletion here safely. Return outcome note.
      return {
        ...plan,
        alreadyApplied: true,
        outcomeNote:
          "نئے مہینے کے آغاز کے بیلنس ڈالنے میں مسئلہ آیا — مہینہ بدل گیا لیکن بیلنس ڈالنے میں اختلاف رہا۔",
        blocked: false,
      };
    }
  }

  appliedIdempotencyKeys.add(key);

  return {
    ...plan,
    alreadyApplied: true,
    blocked: false,
  };
}
