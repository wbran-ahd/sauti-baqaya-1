// صوتی بقیہ — آڈٹ لاگ اور تبدیلی کی تاریخ
//
// اندراجات کی ترمیم/حذف اور ممبر/QR رسائی تبدیلیوں کا ٹائم اسٹیمپ شدہ
// ریکارڈ تاکہ مشترکہ فیملی/دکان کھاتے شفاف اور قابلِ ٹریس رہیں۔

import { hashPayload } from "./syncQueue";

export type AuditAction =
  | "entry.create"
  | "entry.update"
  | "entry.delete"
  | "member.add"
  | "member.update-permissions"
  | "member.toggle-active"
  | "member.delete"
  | "archive.rollover"
  | "archive.rollover.blocked"
  | "backup.import"
  | "budget.update"
  | "agent.preview"
  | "agent.confirm";

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  action: AuditAction;
  actor: string;
  target?: string;
  details?: string;
}

export interface AuditLogOptions {
  maxEntries?: number;
}

const DEFAULT_MAX = 500;

/** Firestore میں آڈٹ کلیکشن کا نام (families/{familyId}/audit)۔ */
export const AUDIT_COLLECTION = "audit";

/**
 * Firestore میں لکھا جانے والا آڈٹ ریکارڈ۔
 * یہ append-only ہے: صرف create ہوتا ہے، update یا delete نہیں۔
 * `createdAt` سرور ٹائم اسٹیمپ ہوتا ہے (rules میں `request.time` سے جانچا جاتا ہے)۔
 */
export interface AuditRemotePayload {
  action: AuditAction;
  /** لکھنے والے کی uid (rules میں request.auth.uid سے میچ ہوتی ہے)۔ */
  actor: string;
  target?: string;
  details?: string;
  /** آلے کا وقت — سرور ٹائم سے الگ، صرف حوالے کے لیے۔ */
  clientTimestamp: number;
}

/**
 * آڈٹ دستاویز کی مقررہ ID۔ ایک ہی payload پر ہمیشہ ایک ہی ID بنتی ہے،
 * تاکہ آف لائن دوبارہ کوشش ڈپلیکیٹ نہ بنائے۔
 */
export function buildAuditDocumentId(payload: AuditRemotePayload): string {
  return `audit_${hashPayload(payload)}`;
}

function safeText(raw: string | undefined, max: number): string | undefined {
  if (typeof raw !== "string") return undefined;
  const clean = raw.replace(/\s+/g, " ").trim().slice(0, max);
  // Security: reject strings that are entirely numeric (potential injection)
  if (/^\d+$/.test(clean)) return undefined;
  return clean || undefined;
}

/** مقامی آڈٹ اینٹری سے Firestore کا محفوظ payload بناتا ہے۔ */
export function buildAuditRemotePayload(
  entry: AuditLogEntry,
  actorUid: string
): AuditRemotePayload {
  const actor = safeText(actorUid, 128) || "system";
  const payload: AuditRemotePayload = {
    action: entry.action,
    actor,
    clientTimestamp: entry.timestamp,
  };
  // Firestore خالی (undefined) فیلڈ قبول نہیں کرتا۔
  const target = safeText(entry.target, 120);
  const details = safeText(entry.details, 240);
  if (target) payload.target = target;
  if (details) payload.details = details;
  return payload;
}

export function createAuditEntry(
  action: AuditAction,
  actor: string,
  target?: string,
  details?: string,
  now: number = Date.now()
): AuditLogEntry {
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: now,
    action,
    actor: actor || "system",
    target,
    details,
  };
}

export function appendAuditLog(
  existing: AuditLogEntry[],
  entry: AuditLogEntry,
  options: AuditLogOptions = {}
): AuditLogEntry[] {
  const max = options.maxEntries && options.maxEntries > 0 ? options.maxEntries : DEFAULT_MAX;
  const next = [entry, ...existing];
  return next.slice(0, max);
}

export function filterAuditLog(
  entries: AuditLogEntry[],
  action?: AuditAction
): AuditLogEntry[] {
  if (!action) return entries;
  return entries.filter((e) => e.action === action);
}

export function readAuditLogFromStorage(key: string): AuditLogEntry[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof (item as AuditLogEntry).id === "string" &&
        typeof (item as AuditLogEntry).timestamp === "number" &&
        typeof (item as AuditLogEntry).action === "string"
    ) as AuditLogEntry[];
  } catch {
    return [];
  }
}

export function writeAuditLogToStorage(
  key: string,
  entries: AuditLogEntry[]
): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, JSON.stringify(entries));
    }
  } catch {
    // ignore storage errors
  }
}
