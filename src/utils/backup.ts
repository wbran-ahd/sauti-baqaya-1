import {
  ArchivedMonth,
  FamilyMember,
  LedgerEntry,
  computeTotals,
  createEntryId,
  createInviteCode,
  extractSafeAmount,
  formatEntryTimestamp,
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
  /** Cloud documents that the backup does not contain. Never deleted by
   *  default; only removed when the user explicitly opts in. */
  extras?: { entries: number; members: number; archives: number };
  conflicts?: string[];
}
export const BACKUP_SCHEMA_VERSION = "1.0.0";
export const SUPPORTED_BACKUP_SCHEMA_MAJOR = 1;
// The ledger itself has no entry cap, so a restore limit must never truncate a
// real backup. Anything above this is rejected loudly instead (silent slicing
// used to delete the rows the cap dropped).
export const MAX_BACKUP_ENTRIES = 10_000;
export const MAX_BACKUP_MEMBERS = 100;
// Backup/restore data cap — deliberately independent of the UI retention
// (ledger.ts MAX_ARCHIVED_MONTHS = 60, which only limits what the UI renders).
// A backup must never be truncated to the months the UI happens to keep, so the
// export paginates every archived month and this cap is only a loud safety bound
// (the 5 MB file limit is the real constraint). Above it we reject loudly rather
// than slice.
export const MAX_BACKUP_ARCHIVES = 600;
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
    // Rules require a non-empty dateTime; a row without it would fail the whole
    // restore batch, so stamp it instead of losing a valid entry.
    dateTime: sanitizeText(src.dateTime, 64) || formatEntryTimestamp(new Date()),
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
    joinedAt: sanitizeText(src.joinedAt, 64) || "شروع سے فعال",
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

  const rawEntryRows = root.entries as unknown[];
  const rawMemberRows = Array.isArray(root.members) ? (root.members as unknown[]) : [];
  const rawArchiveRows = Array.isArray(root.archivedMonths)
    ? (root.archivedMonths as unknown[])
    : [];

  // Loud failures instead of a silent slice: a truncated restore is not a
  // restore, and the old behaviour then deleted the rows it had dropped.
  if (rawEntryRows.length > MAX_BACKUP_ENTRIES) {
    return {
      ok: false,
      error: `بیک اپ میں ${rawEntryRows.length} اندراجات ہیں — حد ${MAX_BACKUP_ENTRIES} ہے۔ فائل کو حصوں میں تقسیم کریں؛ کچھ بھی بحال نہیں کیا گیا۔`,
    };
  }
  if (rawMemberRows.length > MAX_BACKUP_MEMBERS) {
    return {
      ok: false,
      error: `بیک اپ میں ${rawMemberRows.length} ممبران ہیں — حد ${MAX_BACKUP_MEMBERS} ہے؛ کچھ بھی بحال نہیں کیا گیا۔`,
    };
  }
  if (rawArchiveRows.length > MAX_BACKUP_ARCHIVES) {
    return {
      ok: false,
      error: `بیک اپ میں ${rawArchiveRows.length} محفوظ مہینے ہیں — حد ${MAX_BACKUP_ARCHIVES} ہے (ایپ کی رکھی گئی حد)۔ پہلے پرانے مہینے الگ کریں؛ کچھ بھی بحال نہیں کیا گیا۔`,
    };
  }
  for (const row of rawArchiveRows) {
    const inner = (row as { entries?: unknown } | null)?.entries;
    if (Array.isArray(inner) && inner.length > MAX_ARCHIVE_RESTORE_ENTRIES) {
      return {
        ok: false,
        error: `ایک محفوظ مہینے میں ${inner.length} اندراجات ہیں — حد ${MAX_ARCHIVE_RESTORE_ENTRIES} ہے؛ کچھ بھی بحال نہیں کیا گیا۔`,
      };
    }
  }

  const restoredEntries = rawEntryRows
    .map(restoreEntry)
    .filter((entry): entry is LedgerEntry => entry !== null);

  if (restoredEntries.length === 0) {
    return { ok: false, error: "بیک اپ میں کوئی درست اندراج نہیں ملا۔" };
  }

  // Only rows dropped by validation, never by a cap (caps fail above).
  const skippedEntries = rawEntryRows.length - restoredEntries.length;

  const restoredMembers = rawMemberRows
    .map(restoreMember)
    .filter((member): member is FamilyMember => member !== null);

  const restoredArchives = rawArchiveRows
    .map(restoreArchive)
    .filter((archive): archive is ArchivedMonth => archive !== null);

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
  existingMemberIds: string[] = [],
  existingArchiveIds: string[] = []
): LedgerBackupPreview {
  const parsed = parseLedgerBackup(rawText);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }
  const data = parsed.data;
  const plan = planLedgerRestore(data, {
    entryIds: existingEntryIds,
    memberIds: existingMemberIds,
    archiveIds: existingArchiveIds,
  });

  const conflicts: string[] = [];
  if (plan.entryUpdates.length > 0) {
    conflicts.push(
      `${plan.entryUpdates.length} اندراجات موجودہ ریکارڈ سے overlap کرتے ہیں — اپ ڈیٹ (upsert) ہوں گے، حذف نہیں`
    );
  }
  if (plan.memberUpdates.length > 0) {
    conflicts.push(
      `${plan.memberUpdates.length} ممبران موجودہ ریکارڈ سے overlap کرتے ہیں — اپ ڈیٹ ہوں گے، حذف نہیں`
    );
  }
  if (plan.archiveSkips.length > 0) {
    conflicts.push(
      `${plan.archiveSkips.length} محفوظ مہینے پہلے سے موجود ہیں — وہ تبدیل نہیں ہوں گے (آرکائیو ناقابلِ تبدیل)`
    );
  }
  if (data.skippedEntries > 0) {
    conflicts.push(`${data.skippedEntries} اندراجات ناقص ہونے کی وجہ سے چھوڑ دیے گئے`);
  }
  const membersWithInviteCodes = data.members.filter(
    (member) => member.inviteCode
  ).length;
  if (membersWithInviteCodes > 0) {
    conflicts.push(
      `${membersWithInviteCodes} ممبران کے انوائٹ کوڈ اس فائل میں شامل ہیں — بیک اپ محفوظ جگہ رکھیں کیونکہ کوڈ رکھنے والا ممبر بن سکتا ہے`
    );
  }
  const extrasTotal =
    plan.extras.entries.length + plan.extras.members.length + plan.extras.archives.length;
  if (extrasTotal > 0) {
    conflicts.push(
      `${plan.extras.entries.length} اندراجات، ${plan.extras.members.length} ممبران اور ${plan.extras.archives.length} آرکائیوز بیک اپ میں شامل نہیں — بطور ڈیفالٹ محفوظ رہیں گے (حذف صرف واضح اجازت پر)`
    );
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
    extras: {
      entries: plan.extras.entries.length,
      members: plan.extras.members.length,
      archives: plan.extras.archives.length,
    },
    monthKey: data.monthKey,
    monthLabel: data.monthLabel,
    monthlyBudget: data.monthlyBudget,
    totals: data.totals,
    conflicts,
  };
}

/**
 * Which cloud documents already exist. Restoring is an upsert: the plan splits
 * the backup into creates (safe `set`) and updates (only the fields the rules
 * allow to change), and never schedules a deletion on its own.
 */
export interface RestoreExistingIds {
  entryIds: string[];
  memberIds: string[];
  archiveIds: string[];
}

export interface LedgerRestorePlan {
  entryCreates: LedgerEntry[];
  entryUpdates: LedgerEntry[];
  memberCreates: FamilyMember[];
  memberUpdates: FamilyMember[];
  archiveCreates: ArchivedMonth[];
  /** Archives are immutable, so an existing one is left untouched. */
  archiveSkips: ArchivedMonth[];
  /** Documents present today but absent from the backup (deleted only on opt-in). */
  extras: { entries: string[]; members: string[]; archives: string[] };
}

/** Entry fields firestore.rules accept on an update (createdAt et al. are immutable). */
export function entryUpdateFields(entry: LedgerEntry): Record<string, unknown> {
  return {
    type: entry.type,
    title: entry.title,
    amount: entry.amount,
    memberName: entry.memberName,
    note: entry.note ?? "",
  };
}

/** Member fields firestore.rules accept on an update. */
export function memberUpdateFields(member: FamilyMember): Record<string, unknown> {
  return {
    name: member.name,
    active: member.active,
    permissions: member.permissions,
    inviteCode: member.inviteCode,
  };
}

/**
 * Pure restore plan: repeating a restore over the same data yields zero creates
 * and zero deletions, so a retried or doubled import is idempotent.
 */
export function planLedgerRestore(
  data: RestoredLedgerBackup,
  existing: RestoreExistingIds
): LedgerRestorePlan {
  const entryIds = new Set(existing.entryIds);
  const memberIds = new Set(existing.memberIds);
  const archiveIds = new Set(existing.archiveIds);
  const backupEntryIds = new Set(data.entries.map((entry) => entry.id));
  const backupMemberIds = new Set(data.members.map((member) => member.id));
  const backupArchiveIds = new Set(data.archivedMonths.map((archive) => archive.id));

  return {
    entryCreates: data.entries.filter((entry) => !entryIds.has(entry.id)),
    entryUpdates: data.entries.filter((entry) => entryIds.has(entry.id)),
    memberCreates: data.members.filter((member) => !memberIds.has(member.id)),
    memberUpdates: data.members.filter((member) => memberIds.has(member.id)),
    archiveCreates: data.archivedMonths.filter((archive) => !archiveIds.has(archive.id)),
    archiveSkips: data.archivedMonths.filter((archive) => archiveIds.has(archive.id)),
    extras: {
      entries: existing.entryIds.filter((id) => !backupEntryIds.has(id)),
      members: existing.memberIds.filter((id) => !backupMemberIds.has(id)),
      archives: existing.archiveIds.filter((id) => !backupArchiveIds.has(id)),
    },
  };
}

/** Local-state upsert: keep what is already there unless a replace was requested. */
export function upsertById<T extends { id: string }>(
  existing: T[],
  incoming: T[],
  replace: boolean
): T[] {
  if (replace) return [...incoming];
  const byId = new Map<string, T>(existing.map((item) => [item.id, item]));
  for (const item of incoming) {
    const previous = byId.get(item.id);
    byId.set(item.id, previous ? { ...previous, ...item } : item);
  }
  return Array.from(byId.values());
}

/** Firestore rejects any commit above 500 writes. */
export const MAX_BATCH_WRITES = 500;
/** Default chunk size: 400 keeps headroom under the hard limit. */
export const DEFAULT_BATCH_WRITES = 400;

/**
 * Splits writes into commit-sized chunks so no single `writeBatch().commit()`
 * can exceed Firestore's 500-write limit. `size` is clamped to that limit.
 */
export function chunkWrites<T>(
  ops: T[],
  size: number = DEFAULT_BATCH_WRITES
): T[][] {
  const chunkSize = Math.min(Math.max(1, Math.floor(size)), MAX_BATCH_WRITES);
  const chunks: T[][] = [];
  for (let index = 0; index < ops.length; index += chunkSize) {
    chunks.push(ops.slice(index, index + chunkSize));
  }
  return chunks;
}
