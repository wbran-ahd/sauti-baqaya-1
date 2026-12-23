import {
  ArchivedMonth,
  FamilyMember,
  LedgerEntry,
  computeTotals,
  createEntryId,
  createInviteCode,
  extractSafeAmount,
  getSystemCurrentMonthInfo,
  normalizePermissions,
  sanitizeText,
} from "./ledger";

export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;

export interface LedgerBackupPreview {
  ok: boolean;
  error?: string;
  version?: string;
  counts?: {
    entries: number;
    members: number;
    archives: number;
    skippedEntries: number;
  };
  monthKey?: string;
  monthLabel?: string;
  monthlyBudget?: number;
  totals?: { totalJama: number; totalKharcha: number; totalBaqi: number };
  conflicts?: string[];
}
export const BACKUP_SCHEMA_VERSION = "1.0.0";
export const SUPPORTED_BACKUP_SCHEMA_MAJOR = 1;
export const MAX_BACKUP_ENTRIES = 1000;
export const MAX_BACKUP_MEMBERS = 100;
export const MAX_BACKUP_ARCHIVES = 24;
export const MAX_ARCHIVE_RESTORE_ENTRIES = 1000;

const MAX_AMOUNT = 100000000;
const SAFE_DOC_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_INVITE_CODE = /^[A-Z0-9-]{4,32}$/;

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  // Fallback: count multi-byte code units conservatively.
  return unescape(encodeURIComponent(text)).length;
}

export interface RestoredLedgerBackup {
  schemaVersion: string;
  monthKey: string;
  monthLabel: string;
  monthlyBudget: number;
  entries: LedgerEntry[];
  members: FamilyMember[];
  archivedMonths: ArchivedMonth[];
  totals: { totalJama: number; totalKharcha: number; totalBaqi: number };
  skippedEntries: number;
}

export type BackupParseResult =
  | { ok: true; data: RestoredLedgerBackup }
  | { ok: false; error: string };

function toSafeAmount(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    const rounded = Math.round(value);
    if (rounded <= 0 || rounded > MAX_AMOUNT) return null;
    return rounded;
  }
  const parsed = extractSafeAmount(String(value ?? ""), 0);
  return parsed > 0 && parsed <= MAX_AMOUNT ? Math.round(parsed) : null;
}

function toSafeSignedAmount(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num);
  if (Math.abs(rounded) > MAX_AMOUNT) return 0;
  return rounded;
}

function toSafeTimestamp(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return Date.now();
  return Math.round(num);
}

function restoreEntry(raw: unknown): LedgerEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  if (src.type !== "jama" && src.type !== "kharcha") return null;
  const amount = toSafeAmount(src.amount);
  if (amount === null) return null;
  const title = sanitizeText(src.title, 140);
  if (!title) return null;

  const rawId = sanitizeText(src.id, 64);
  return {
    id: SAFE_DOC_ID.test(rawId) ? rawId : createEntryId(),
    type: src.type,
    title,
    amount,
    memberName: sanitizeText(src.memberName, 64) || "دیگر",
    dateTime: sanitizeText(src.dateTime, 64),
    note: sanitizeText(src.note, 240),
    createdAtMs: toSafeTimestamp(src.createdAtMs),
  };
}

function restoreMember(raw: unknown): FamilyMember | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const name = sanitizeText(src.name, 40);
  if (!name) return null;
  const rawId = sanitizeText(src.id, 64);
  const rawInviteCode = sanitizeText(src.inviteCode, 32).toUpperCase();
  return {
    id: SAFE_DOC_ID.test(rawId) ? rawId : createEntryId(),
    name,
    role: src.role === "ایڈمن" ? "ایڈمن" : "رکن",
    joinedAt: sanitizeText(src.joinedAt, 64),
    inviteCode: SAFE_INVITE_CODE.test(rawInviteCode)
      ? rawInviteCode
      : createInviteCode(),
    active: src.active !== false,
    permissions: normalizePermissions(
      (src.permissions ?? null) as Parameters<typeof normalizePermissions>[0]
    ),
  };
}

function restoreArchive(raw: unknown): ArchivedMonth | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const monthLabel = sanitizeText(src.monthLabel, 64);
  if (!monthLabel) return null;

  const entries = Array.isArray(src.entries)
    ? src.entries
        .map(restoreEntry)
        .filter((entry): entry is LedgerEntry => entry !== null)
        .slice(0, MAX_ARCHIVE_RESTORE_ENTRIES)
    : [];

  const rawArchiveId = sanitizeText(src.id, 64);
  return {
    id: SAFE_DOC_ID.test(rawArchiveId) ? rawArchiveId : createEntryId(),
    monthKey: sanitizeText(src.monthKey, 32) || "month",
    monthLabel,
    totalJama: toSafeSignedAmount(src.totalJama),
    totalKharcha: toSafeSignedAmount(src.totalKharcha),
    closingBaqi: toSafeSignedAmount(src.closingBaqi),
    entriesCount: entries.length,
    entries,
    archivedAtMs: toSafeTimestamp(src.archivedAtMs),
    archivedDateText: sanitizeText(src.archivedDateText, 64),
  };
}

/**
 * JSON بیک اپ کو محفوظ طریقے سے پڑھتا، جانچتا اور صاف کرتا ہے۔
 * خراب/غیر متعلقہ فائل مکمل مسترد ہوتی ہے؛ ناقص اندراج الگ رہ جاتے ہیں۔
 */
export function parseLedgerBackup(rawText: string): BackupParseResult {
  const raw = String(rawText ?? "");
  if (!raw.trim()) {
    return { ok: false, error: "JSON فائل خالی ہے۔" };
  }
  if (utf8ByteLength(raw) > MAX_BACKUP_FILE_BYTES) {
    return { ok: false, error: "بیک اپ فائل بہت بڑی ہے (حد 5 MB)۔" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "JSON فائل درست نہیں — بیک اپ پڑھا نہیں جا سکا۔" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "یہ فائل صوتی بقیہ کے JSON بیک اپ کی طرح نہیں ہے۔" };
  }

  const root = parsed as Record<string, unknown>;
  const version = typeof root.version === "string" ? root.version : "";
  // Schema versioning: major version must match; missing version is tolerated
  // for backwards compatibility but flagged.
  const versionMajor = version ? Number(version.split(".")[0]) : 1;
  const versionCompatible =
    Number.isFinite(versionMajor) && versionMajor === SUPPORTED_BACKUP_SCHEMA_MAJOR;

  if (!Array.isArray(root.entries)) {
    return {
      ok: false,
      error: "بیک اپ میں اندراجات (entries) کی فہرست نہیں ملی۔",
    };
  }

  if (version && !versionCompatible) {
    return {
      ok: false,
      error: `بیک اپ کا schema version (${version}) معاون نہیں — مطلوبہ major version ${SUPPORTED_BACKUP_SCHEMA_MAJOR}۔`,
    };
  }

  const restoredEntries = root.entries
    .slice(0, MAX_BACKUP_ENTRIES)
    .map(restoreEntry)
    .filter((entry): entry is LedgerEntry => entry !== null);

  if (restoredEntries.length === 0) {
    return { ok: false, error: "بیک اپ میں کوئی درست اندراج نہیں ملا۔" };
  }

  // Both dropped-by-cap and invalid rows are reported, so a user never silently
  // loses the tail of a large backup.
  const droppedByCap = Math.max(0, root.entries.length - MAX_BACKUP_ENTRIES);
  const skippedEntries =
    Math.min(root.entries.length, MAX_BACKUP_ENTRIES) -
    restoredEntries.length +
    droppedByCap;

  const restoredMembers = Array.isArray(root.members)
    ? root.members
        .slice(0, MAX_BACKUP_MEMBERS)
        .map(restoreMember)
        .filter((member): member is FamilyMember => member !== null)
    : [];

  const restoredArchives = Array.isArray(root.archivedMonths)
    ? root.archivedMonths
        .slice(0, MAX_BACKUP_ARCHIVES)
        .map(restoreArchive)
        .filter((archive): archive is ArchivedMonth => archive !== null)
    : [];

  const systemMonth = getSystemCurrentMonthInfo();
  const monthKey =
    typeof root.monthKey === "string" && /^\d{4}-\d{2}$/.test(root.monthKey)
      ? root.monthKey
      : systemMonth.monthKey;
  const monthLabel = sanitizeText(root.monthLabel, 64) || systemMonth.label;

  const budgetNum = Number(root.monthlyBudget);
  const monthlyBudget =
    Number.isFinite(budgetNum) && budgetNum >= 0 && budgetNum <= MAX_AMOUNT
      ? Math.round(budgetNum)
      : 0;

  return {
    ok: true,
    data: {
      schemaVersion: version || "unversioned",
      monthKey,
      monthLabel,
      monthlyBudget,
      entries: restoredEntries,
      members: restoredMembers,
      archivedMonths: restoredArchives,
      totals: computeTotals(restoredEntries),
      skippedEntries,
    },
  };
}

/**
 * بیک اپ درآمد سے پہلے non-destructive dry-run validation + preview۔
 * کوئی state تبدیل نہیں ہوتی؛ صرف خلاصہ اور ممکنہ conflicts واپس آتے ہیں۔
 */
export function previewLedgerBackup(
  rawText: string,
  existingEntryIds: string[] = [],
  existingMemberIds: string[] = []
): LedgerBackupPreview {
  const parsed = parseLedgerBackup(rawText);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  const data = parsed.data;

  const conflicts: string[] = [];
  const existingEntrySet = new Set(existingEntryIds);
  const existingMemberSet = new Set(existingMemberIds);

  const overlappingEntries = data.entries.filter((e) => existingEntrySet.has(e.id));
  if (overlappingEntries.length > 0) {
    conflicts.push(`${overlappingEntries.length} اندراجات موجودہ ریکارڈ سے overlap کرتے ہیں (overwrite ہوں گے)`);
  }
  const overlappingMembers = data.members.filter((m) => existingMemberSet.has(m.id));
  if (overlappingMembers.length > 0) {
    conflicts.push(`${overlappingMembers.length} ممبران موجودہ ریکارڈ سے overlap کرتے ہیں`);
  }
  if (data.skippedEntries > 0) {
    conflicts.push(`${data.skippedEntries} اندراجات ناقص ہونے کی وجہ سے چھوڑ دیے گئے`);
  }

  return {
    ok: true,
    version: data.schemaVersion || BACKUP_SCHEMA_VERSION,
    counts: {
      entries: data.entries.length,
      members: data.members.length,
      archives: data.archivedMonths.length,
      skippedEntries: data.skippedEntries,
    },
    monthKey: data.monthKey,
    monthLabel: data.monthLabel,
    monthlyBudget: data.monthlyBudget,
    totals: data.totals,
    conflicts,
  };
}
