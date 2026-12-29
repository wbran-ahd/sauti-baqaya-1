import {
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  normalizePermissions,
  type ArchivedMonth,
  type FamilyMember,
  type LedgerEntry,
  type MemberPermissions,
} from "./ledger";

/**
 * Firestore se aane wala data runtime par kuch bhi ho sakta hai (rules writes
 * ko roktein hain, par purane/partial documents bhi mil sakte hain). Har
 * document yahan se guzarta hai taake `any` cast ke baghair typed value mile.
 */
export type RawDoc = Record<string, unknown>;

const asRecord = (value: unknown): RawDoc =>
  typeof value === "object" && value !== null ? (value as RawDoc) : {};

const asString = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const asOptionalString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

export function toLedgerEntry(id: string, raw: unknown): LedgerEntry {
  const data = asRecord(raw);
  const entry: LedgerEntry = {
    id,
    type: data.type === "jama" ? "jama" : "kharcha",
    title: asString(data.title),
    amount: asNumber(data.amount),
    memberName: asString(data.memberName),
    dateTime: asString(data.dateTime),
  };
  if (typeof data.note === "string") entry.note = data.note;
  if (typeof data.createdAtMs === "number" && Number.isFinite(data.createdAtMs)) {
    entry.createdAtMs = data.createdAtMs;
  }
  const ownerUid = asOptionalString(data.ownerUid);
  if (ownerUid) entry.ownerUid = ownerUid;
  return entry;
}

export function toFamilyMember(id: string, raw: unknown): FamilyMember {
  const data = asRecord(raw);
  const role = data.role === "ایڈمن" ? "ایڈمن" : "رکن";
  const rawPermissions =
    typeof data.permissions === "object" && data.permissions !== null
      ? (data.permissions as Partial<MemberPermissions>)
      : undefined;
  const member: FamilyMember = {
    id,
    name: asString(data.name),
    role,
    joinedAt: asString(data.joinedAt),
    inviteCode: asString(data.inviteCode),
    active: data.active === true,
    permissions: normalizePermissions(
      rawPermissions,
      role === "ایڈمن" ? ADMIN_PERMISSIONS : DEFAULT_MEMBER_PERMISSIONS
    ),
  };
  const memberUid = asOptionalString(data.memberUid);
  if (memberUid) member.memberUid = memberUid;
  const ownerUid = asOptionalString(data.ownerUid);
  if (ownerUid) member.ownerUid = ownerUid;
  return member;
}

export function toArchivedMonth(id: string, raw: unknown): ArchivedMonth {
  const data = asRecord(raw);
  const archive: ArchivedMonth = {
    id,
    monthKey: asString(data.monthKey),
    monthLabel: asString(data.monthLabel),
    totalJama: asNumber(data.totalJama),
    totalKharcha: asNumber(data.totalKharcha),
    closingBaqi: asNumber(data.closingBaqi),
    entriesCount: asNumber(data.entriesCount),
    archivedAtMs: asNumber(data.archivedAtMs),
    archivedDateText: asString(data.archivedDateText),
  };
  if (Array.isArray(data.entries)) {
    archive.entries = data.entries.map((entry, index) =>
      toLedgerEntry(
        asString(asRecord(entry).id, `${id}-entry-${index}`),
        entry
      )
    );
  }
  if (typeof data.entriesSnapshot === "string") {
    archive.entriesSnapshot = data.entriesSnapshot;
  }
  const ownerUid = asOptionalString(data.ownerUid);
  if (ownerUid) archive.ownerUid = ownerUid;
  return archive;
}

export interface InviteRecord {
  inviteCode: string;
  familyId?: string;
  ownerUid?: string;
  memberId?: string;
  memberName?: string;
  permissions: MemberPermissions;
  active: boolean;
}

export function toInviteRecord(raw: unknown): InviteRecord {
  const data = asRecord(raw);
  const rawPermissions =
    typeof data.permissions === "object" && data.permissions !== null
      ? (data.permissions as Partial<MemberPermissions>)
      : undefined;
  return {
    inviteCode: asString(data.inviteCode),
    familyId: asOptionalString(data.familyId),
    ownerUid: asOptionalString(data.ownerUid),
    memberId: asOptionalString(data.memberId),
    memberName: asOptionalString(data.memberName),
    permissions: normalizePermissions(rawPermissions),
    active: data.active === true,
  };
}
