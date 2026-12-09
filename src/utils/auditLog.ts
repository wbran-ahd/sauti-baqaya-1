// صوتی بقیہ — آڈٹ لاگ اور تبدیلی کی تاریخ
//
// اندراجات کی ترمیم/حذف اور ممبر/QR رسائی تبدیلیوں کا ٹائم اسٹیمپ شدہ
// ریکارڈ تاکہ مشترکہ فیملی/دکان کھاتے شفاف اور قابلِ ٹریس رہیں۔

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
  | "agent.preview";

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
