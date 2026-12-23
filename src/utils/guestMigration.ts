// مہمان (سائن اِن سے پہلے) کے کھاتے کو کلاؤڈ اکاؤنٹ میں منتقل کرنا۔
//
// مقصد: کوئی صارف بغیر Google سائن اِن کے کھاتہ چلاتا ہے، بعد میں سائن اِن
// کرتا ہے، تو اُس کا ڈیٹا خاموشی سے غائب نہ ہو بلکہ ایک ہی بار کلاؤڈ میں
// منتقل ہو جائے۔ payloads خالص (pure) ہیں — Firestore کا کوئی حوالہ نہیں؛
// لکھنے کا کام useFamilyCloudSync کرتا ہے جو createdAt/updatedAt لگاتا ہے۔

import {
  STORAGE_KEYS,
  readLocalArray,
  readLocalBudget,
  readLocalMonthMeta,
} from "./localStore";
import type {
  ArchivedMonth,
  FamilyMember,
  LedgerEntry,
  MemberPermissions,
} from "./ledger";
import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  createInviteCode,
  getSystemCurrentMonthInfo,
  normalizePermissions,
  sanitizeText,
} from "./ledger";

// Same limits firestore.rules enforces, applied locally first: one invalid row
// would otherwise reject the whole batch and block the migration.
const SAFE_DOC_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_INVITE_CODE = /^[A-Z0-9-]{4,32}$/;
const MAX_AMOUNT = 100_000_000;
const MAX_ARCHIVE_ENTRIES = 1000;

export interface GuestLedgerSnapshot {
  entries: LedgerEntry[];
  members: FamilyMember[];
  archives: ArchivedMonth[];
  monthlyBudget: number;
  monthMeta: { monthKey: string; label: string };
}

export interface GuestMigrationPayloads {
  family: {
    activeMonthKey: string;
    activeMonthLabel: string;
    monthlyBudget: number;
  };
  entries: Array<{ id: string; data: Record<string, unknown> }>;
  members: Array<{ id: string; data: Record<string, unknown> }>;
  invites: Array<{ id: string; data: Record<string, unknown> }>;
  archives: Array<{ id: string; data: Record<string, unknown> }>;
}

export function readGuestLedgerSnapshot(): GuestLedgerSnapshot {
  const systemMonth = getSystemCurrentMonthInfo();
  return {
    entries: readLocalArray<LedgerEntry>(STORAGE_KEYS.entries, []),
    members: readLocalArray<FamilyMember>(STORAGE_KEYS.members, []),
    archives: readLocalArray<ArchivedMonth>(STORAGE_KEYS.archives, []),
    monthlyBudget: readLocalBudget(),
    monthMeta: readLocalMonthMeta(STORAGE_KEYS.monthMeta, {
      monthKey: systemMonth.monthKey,
      label: systemMonth.label,
    }),
  };
}

/** کیا منتقل کرنے کے قابل مقامی ڈیٹا موجود ہے؟ */
export function hasGuestLedgerData(snapshot: GuestLedgerSnapshot): boolean {
  return (
    snapshot.entries.length > 0 ||
    snapshot.members.length > 0 ||
    snapshot.archives.length > 0 ||
    snapshot.monthlyBudget > 0
  );
}

function memberPermissions(member: FamilyMember): MemberPermissions {
  return normalizePermissions(
    member.permissions,
    member.role === "ایڈمن" ? ADMIN_PERMISSIONS : DEFAULT_MEMBER_PERMISSIONS
  );
}

function cleanEntry(
  entry: LedgerEntry,
  familyId: string
): { id: string; data: Record<string, unknown> } | null {
  const id = String(entry?.id || "");
  const amount = Math.round(Number(entry?.amount));
  const title = sanitizeText(entry?.title, 140);
  const memberName = sanitizeText(entry?.memberName, 64);
  const dateTime = sanitizeText(entry?.dateTime, 64);
  if (!SAFE_DOC_ID.test(id)) return null;
  if (entry.type !== "jama" && entry.type !== "kharcha") return null;
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) return null;
  if (!title || !memberName || !dateTime) return null;
  const note = sanitizeText(entry.note, 240);
  return {
    id,
    data: {
      id,
      ownerUid: familyId,
      type: entry.type,
      title,
      amount,
      memberName,
      dateTime,
      ...(note ? { note } : {}),
      createdAtMs: Math.round(Number(entry.createdAtMs)) || Date.now(),
    },
  };
}

function cleanMember(
  member: FamilyMember,
  familyId: string,
  usedCodes: Set<string>
): { member: { id: string; data: Record<string, unknown> }; invite: { id: string; data: Record<string, unknown> } } | null {
  const id = String(member?.id || "");
  const name = sanitizeText(member?.name, 64);
  if (!SAFE_DOC_ID.test(id) || !name) return null;

  let inviteCode = sanitizeText(member?.inviteCode, 32).toUpperCase();
  if (!SAFE_INVITE_CODE.test(inviteCode) || usedCodes.has(inviteCode)) {
    inviteCode = createInviteCode();
  }
  usedCodes.add(inviteCode);

  const role = member.role === "ایڈمن" ? "ایڈمن" : "رکن";
  const joinedAt = sanitizeText(member?.joinedAt, 64) || "شروع سے فعال";
  const active = member.active !== false;
  const permissions = memberPermissions(member);

  return {
    member: {
      id,
      data: {
        id,
        ownerUid: familyId,
        name,
        role,
        joinedAt,
        inviteCode,
        active,
        permissions,
      },
    },
    invite: {
      id: inviteCode,
      data: {
        inviteCode,
        familyId,
        ownerUid: familyId,
        memberId: id,
        memberName: name,
        permissions,
        active,
      },
    },
  };
}

function cleanArchive(
  archive: ArchivedMonth,
  familyId: string
): { id: string; data: Record<string, unknown> } | null {
  const id = String(archive?.id || "");
  if (!SAFE_DOC_ID.test(id)) return null;
  const monthKey = sanitizeText(archive?.monthKey, 32);
  const monthLabel = sanitizeText(archive?.monthLabel, 64);
  if (!monthKey || !monthLabel) return null;

  const entries = (Array.isArray(archive.entries) ? archive.entries : [])
    .slice(0, MAX_ARCHIVE_ENTRIES)
    .map((item) => ({
      id: String(item?.id || ""),
      type: item?.type === "kharcha" ? "kharcha" : "jama",
      title: sanitizeText(item?.title, 140),
      amount: Math.round(Number(item?.amount)) || 0,
      memberName: sanitizeText(item?.memberName, 64) || "دیگر",
      dateTime: sanitizeText(item?.dateTime, 64) || "",
      note: sanitizeText(item?.note, 240),
      createdAtMs: Math.round(Number(item?.createdAtMs)) || 0,
    }))
    .filter((item) => item.id && item.title && item.amount > 0);

  return {
    id,
    data: {
      id,
      ownerUid: familyId,
      monthKey,
      monthLabel,
      totalJama: Math.round(Number(archive.totalJama)) || 0,
      totalKharcha: Math.round(Number(archive.totalKharcha)) || 0,
      closingBaqi: Math.round(Number(archive.closingBaqi)) || 0,
      entriesCount: entries.length,
      entries,
      archivedAtMs: Math.round(Number(archive.archivedAtMs)) || Date.now(),
      archivedDateText:
        sanitizeText(archive.archivedDateText, 64) || monthLabel,
    },
  };
}

export function buildGuestMigrationPayloads(
  familyId: string,
  snapshot: GuestLedgerSnapshot
): GuestMigrationPayloads {
  const entries = new Map<string, Record<string, unknown>>();
  for (const entry of snapshot.entries) {
    const cleaned = cleanEntry(entry, familyId);
    if (cleaned) entries.set(cleaned.id, cleaned.data);
  }

  const members: Array<{ id: string; data: Record<string, unknown> }> = [];
  const invites: Array<{ id: string; data: Record<string, unknown> }> = [];
  const usedCodes = new Set<string>();
  for (const member of snapshot.members) {
    const cleaned = cleanMember(member, familyId, usedCodes);
    if (!cleaned) continue;
    members.push(cleaned.member);
    invites.push(cleaned.invite);
  }

  const archives = new Map<string, Record<string, unknown>>();
  for (const archive of snapshot.archives) {
    const cleaned = cleanArchive(archive, familyId);
    if (cleaned) archives.set(cleaned.id, cleaned.data);
  }

  const systemMonth = getSystemCurrentMonthInfo();
  return {
    family: {
      activeMonthKey:
        sanitizeText(snapshot.monthMeta?.monthKey, 32) || systemMonth.monthKey,
      activeMonthLabel:
        sanitizeText(snapshot.monthMeta?.label, 64) || systemMonth.label,
      monthlyBudget: Math.min(
        MAX_AMOUNT,
        Math.round(Math.max(0, snapshot.monthlyBudget))
      ),
    },
    entries: Array.from(entries, ([id, data]) => ({ id, data })),
    members,
    invites,
    archives: Array.from(archives, ([id, data]) => ({ id, data })),
  };
}
