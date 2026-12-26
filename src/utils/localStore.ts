import type { ActiveMemberSession } from "../hooks/useFamilyCloudSync";
import { normalizePermissions } from "./ledger";
import type { EntryType } from "./ledger";

export const STORAGE_KEYS = {
  entries: "sb_local_entries_v1",
  members: "sb_local_members_v1",
  archives: "sb_local_archives_v1",
  monthMeta: "sb_local_month_meta_v1",
  budget: "sb_local_budget_v1",
  memberSession: "sb_active_member_session_v1",
  revoked: "sb_member_revoked_v1",
  entryDraft: "sb_entry_draft_v1",
  pwaVersion: "sb_pwa_version",
  configNoticeDismissed: "sb_config_notice_dismissed_v1",
} as const;

/**
 * Check whether localStorage is available and writable.
 * Returns false in private/incognito modes, when blocked by policy,
 * or when quota is exceeded.
 */
export function localStorageAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = "__sb_localstorage_test__";
    window.localStorage.setItem(key, "1");
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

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
    if (typeof window !== "undefined" && localStorageAvailable()) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // ignore storage errors
  }
}

export function writeLocalString(key: string, value: string): void {
  try {
    if (typeof window !== "undefined" && localStorageAvailable()) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}

export function removeLocalString(key: string): void {
  try {
    if (typeof window !== "undefined" && localStorageAvailable()) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Drops the local guest ledger once it has been uploaded to a cloud family, so
 * it cannot be uploaded twice or resurface after a later sign-out.
 */
export function clearGuestLedgerLocalState(): void {
  removeLocalString(STORAGE_KEYS.entries);
  removeLocalString(STORAGE_KEYS.members);
  removeLocalString(STORAGE_KEYS.archives);
  removeLocalString(STORAGE_KEYS.budget);
  removeLocalString(STORAGE_KEYS.monthMeta);
}

/**
 * Remove every trace of the previous account from localStorage. Called on
 * sign-out so a shared device cannot expose the previous account's ledger,
 * its audit trail, a half-typed entry, the member session or queued writes.
 *
 * `keepSyncQueue` keeps the offline sync queue when the loss of the session was
 * not an explicit sign-out (e.g. an expired/revoked token). Otherwise edits made
 * while offline would be discarded before they could ever be flushed.
 */
export function purgeCloudDerivedLocalState(keepSyncQueue = false): void {
  removeLocalString(STORAGE_KEYS.entries);
  removeLocalString(STORAGE_KEYS.members);
  removeLocalString(STORAGE_KEYS.archives);
  removeLocalString(STORAGE_KEYS.budget);
  removeLocalString(STORAGE_KEYS.monthMeta);
  removeLocalString(STORAGE_KEYS.entryDraft);
  removeLocalString(STORAGE_KEYS.memberSession);
  removeLocalString(STORAGE_KEYS.revoked);
  removeLocalString(AUDIT_LOG_STORAGE_KEY);
  if (!keepSyncQueue) {
    removeLocalString(SYNC_QUEUE_STORAGE_KEY);
  }
}

export interface EntryFormDraft {
  editingEntryId: string | null;
  newType: EntryType;
  newMember: string;
  newTitle: string;
  newAmount: string;
  newNote: string;
}

export function readEntryDraft(): EntryFormDraft | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(STORAGE_KEYS.entryDraft);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EntryFormDraft> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const newType: EntryType =
      parsed.newType === "jama" || parsed.newType === "kharcha"
        ? parsed.newType
        : "kharcha";
    return {
      editingEntryId:
        typeof parsed.editingEntryId === "string" || parsed.editingEntryId === null
          ? parsed.editingEntryId
          : null,
      newType,
      newMember: typeof parsed.newMember === "string" ? parsed.newMember : "",
      newTitle: typeof parsed.newTitle === "string" ? parsed.newTitle : "",
      newAmount: typeof parsed.newAmount === "string" ? parsed.newAmount : "",
      newNote: typeof parsed.newNote === "string" ? parsed.newNote : "",
    };
  } catch {
    return null;
  }
}

export function writeEntryDraft(draft: EntryFormDraft): void {
  try {
    if (typeof window !== "undefined" && localStorageAvailable()) {
      window.localStorage.setItem(STORAGE_KEYS.entryDraft, JSON.stringify(draft));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearEntryDraft(): void {
  try {
    if (typeof window !== "undefined" && localStorageAvailable()) {
      window.localStorage.removeItem(STORAGE_KEYS.entryDraft);
    }
  } catch {
    // ignore storage errors
  }
}

export const CURRENT_PWA_VERSION = "v1";

export function readLocalPwaVersion(): string {
  try {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(STORAGE_KEYS.pwaVersion) || "";
  } catch {
    return "";
  }
}

export function writeLocalPwaVersion(version: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEYS.pwaVersion, version);
    }
  } catch {
    // ignore storage errors
  }
}

/** Firebase-config notice: shown once, then stays dismissed on this device. */
export function readConfigNoticeDismissed(): boolean {
  try {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(STORAGE_KEYS.configNoticeDismissed) === "1";
  } catch {
    return false;
  }
}

export function writeConfigNoticeDismissed(): void {
  try {
    if (typeof window !== "undefined" && localStorageAvailable()) {
      window.localStorage.setItem(STORAGE_KEYS.configNoticeDismissed, "1");
    }
  } catch {
    // ignore storage errors
  }
}
