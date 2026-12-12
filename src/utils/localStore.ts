import type { ActiveMemberSession } from "../hooks/useFamilyCloudSync";
import { normalizePermissions } from "./ledger";

export const STORAGE_KEYS = {
  entries: "sb_local_entries_v1",
  members: "sb_local_members_v1",
  archives: "sb_local_archives_v1",
  monthMeta: "sb_local_month_meta_v1",
  budget: "sb_local_budget_v1",
  memberSession: "sb_active_member_session_v1",
  revoked: "sb_member_revoked_v1",
} as const;

export const AUDIT_LOG_STORAGE_KEY = "sb_audit_log_v1";
export const SYNC_QUEUE_STORAGE_KEY = "sb_sync_queue_v1";

export function readLocalArray<T>(key: string, fallback: T[]): T[] {
  try {
    if (typeof window === "undefined") return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function readLocalMonthMeta(
  key: string,
  fallback: { monthKey: string; label: string }
): { monthKey: string; label: string } {
  try {
    if (typeof window === "undefined") return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<{
      monthKey: string;
      label: string;
    }> | null;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.monthKey === "string" &&
      parsed.monthKey.trim() &&
      typeof parsed.label === "string" &&
      parsed.label.trim()
    ) {
      return { monthKey: parsed.monthKey, label: parsed.label };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function readLocalMemberSession(): ActiveMemberSession | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(STORAGE_KEYS.memberSession);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveMemberSession> | null;
    if (
      parsed &&
      typeof parsed.memberId === "string" &&
      typeof parsed.memberName === "string" &&
      typeof parsed.inviteCode === "string"
    ) {
      return {
        memberId: parsed.memberId,
        memberName: parsed.memberName,
        inviteCode: parsed.inviteCode,
        familyId: typeof parsed.familyId === "string" ? parsed.familyId : undefined,
        permissions: normalizePermissions(parsed.permissions),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function readLocalBudget(): number {
  try {
    if (typeof window === "undefined") return 0;
    const raw = window.localStorage.getItem(STORAGE_KEYS.budget);
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
  } catch {
    return 0;
  }
}

export function readLocalRevoked(): boolean {
  try {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(STORAGE_KEYS.revoked) === "1";
  } catch {
    return false;
  }
}

export function writeLocalJson(key: string, value: unknown): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore storage errors
  }
}

export function writeLocalString(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}

export function removeLocalString(key: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}
