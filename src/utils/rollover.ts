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
}

/**
 * صرف حساب کتاب: کسی ذخیرے (local یا cloud) کو نہیں چھوتا۔
 * `performMonthlyArchiveAndRollover` اسی پلان کو نافذ کرتا ہے۔
 */
export function buildMonthlyRolloverPlan(
  input: MonthlyRolloverInput
): MonthlyRolloverPlan {
  const now =
    typeof input.now === "number" && Number.isFinite(input.now)
      ? input.now
      : Date.now();

  const totals = computeTotals(input.entries);
  const carryAmount = totals.totalBaqi;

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

  const archiveEntries = input.entries.slice(0, MAX_ARCHIVE_ENTRIES).map((e) => ({
    id: e.id,
    type: e.type,
    title: e.title,
    amount: Number(e.amount) || 0,
    memberName: e.memberName,
    dateTime: e.dateTime,
    note: e.note || "",
    createdAtMs: Number(e.createdAtMs) || now,
  }));

  const archiveRecord: ArchivedMonth = {
    id: archiveId,
    monthKey: safeClosingMonthKey,
    monthLabel: safeClosingMonthLabel,
    totalJama: totals.totalJama,
    totalKharcha: totals.totalKharcha,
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

  return {
    archiveId,
    archiveRecord,
    openingEntry,
    oldIds,
    carryAmount,
    nextMonthKey: safeNextMonthKey,
    nextMonthLabel: safeNextMonthLabel,
    totals,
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
 * ماہانہ آرکائیو + رول اوور کا اصل بہاؤ۔ `io` نہ ہو تو صرف پلان بنتا ہے
 * (local موڈ میں App.tsx خود state اپڈیٹ کرتا ہے)۔
 */
export async function performMonthlyArchiveAndRollover(
  input: MonthlyRolloverInput,
  io?: MonthlyRolloverIO | null
): Promise<MonthlyRolloverPlan> {
  const plan = buildMonthlyRolloverPlan(input);
  if (!io) return plan;

  await io.saveArchive(plan.archiveRecord);
  await io.updateFamilyMonth({
    monthKey: plan.nextMonthKey,
    label: plan.nextMonthLabel,
  });
  for (const oldId of plan.oldIds) {
    await io.deleteEntry(oldId);
  }
  if (plan.openingEntry) {
    await io.saveEntry(plan.openingEntry);
  }
  return plan;
}
