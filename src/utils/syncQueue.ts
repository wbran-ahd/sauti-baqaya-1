// صوتی بقیہ — آف لائن سنک قطار (Ordered Sync Queue) اور idempotent reconciliation
//
// نیٹ ورک ڈراپ پر mutations کو durable لوکل قطار میں رکھا جاتا ہے، دوبارہ
// کوشش/ترتیب کے ساتھ اور reconnect پر idempotent reconciliation۔

export type SyncOperationType = "create" | "update" | "delete";

export interface SyncQueueItem<TPayload = unknown> {
  id: string;
  idempotencyKey: string;
  operation: SyncOperationType;
  collection: string;
  documentId: string;
  payload: TPayload;
  createdAt: number;
  attempts: number;
  status: "pending" | "syncing" | "done" | "failed";
  lastError?: string;
  /** payload کا deterministic ہیش — چھیڑ چھاڑ پکڑنے کے لیے۔ */
  payloadHash?: string;
  /** The family this item belongs to; items never flush to another family. */
  familyId?: string;
  /** Failed items wait until this time before the next automatic attempt. */
  nextAttemptAt?: number;
}

/** Maximum automatic attempts for a failed item before it is parked. */
export const MAX_SYNC_ATTEMPTS = 5;

/** Exponential backoff (1s, 2s, 4s, 8s, capped at 60s). */
export function syncBackoffMs(attempts: number): number {
  const safe = Math.max(1, Math.floor(attempts));
  return Math.min(60_000, 1000 * 2 ** (safe - 1));
}

/** پرانے آئٹم جو ہیش کے بغیر محفوظ ہوئے تھے۔ */
export const PAYLOAD_MISMATCH_ERROR = "payload hash mismatch";

/** کلیدوں کی ترتیب سے قطع نظر ایک ہی JSON۔ */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

/** FNV-1a ہیش (hex)۔ deterministic اور بغیر کسی لائبریری کے۔ */
export function hashPayload(payload: unknown): string {
  const text = canonicalJson(payload);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** payload بدلا نہیں؟ (پرانا آئٹم بغیر ہیش قابلِ قبول ہے۔) */
export function isPayloadIntact<TPayload>(
  item: SyncQueueItem<TPayload>
): boolean {
  if (!item.payloadHash) return true;
  return item.payloadHash === hashPayload(item.payload);
}

export interface EnqueueOptions {
  now?: number;
}

export function createSyncQueueItem<TPayload>(
  input: Omit<SyncQueueItem<TPayload>, "createdAt" | "attempts" | "status">,
  options: EnqueueOptions = {}
): SyncQueueItem<TPayload> {
  return {
    ...input,
    createdAt: typeof options.now === "number" ? options.now : Date.now(),
    attempts: 0,
    status: "pending",
    payloadHash: hashPayload(input.payload),
  };
}

export function enqueueSyncMutation<TPayload>(
  queue: SyncQueueItem<TPayload>[],
  item: SyncQueueItem<TPayload>
): SyncQueueItem<TPayload>[] {
  // Idempotency: اگر اسی key کا آئٹم پہلے سے موجود ہے تو duplicate نہ بنائیں،
  // لیکن تازہ payload اور pending حالت کو اپڈیٹ کریں تاکہ دوبارہ ترمیم سنک ہو۔
  const existingIndex = queue.findIndex(
    (q) => q.idempotencyKey === item.idempotencyKey
  );
  if (existingIndex >= 0) {
    const next = [...queue];
    // ترمیم ہوئی تو تازہ payload اور تازہ ہیش رکھیں (اصل ترتیب برقرار)۔
    next[existingIndex] = {
      ...next[existingIndex],
      payload: item.payload,
      payloadHash: hashPayload(item.payload),
      familyId: item.familyId ?? next[existingIndex].familyId,
      status: "pending",
      attempts: 0,
      lastError: undefined,
    };
    return next;
  }
  return [...queue, item];
}

function belongsToFamily<TPayload>(
  item: SyncQueueItem<TPayload>,
  familyId?: string
): boolean {
  if (!familyId) return true;
  return item.familyId === familyId;
}

export function getNextPendingItem<TPayload>(
  queue: SyncQueueItem<TPayload>[],
  familyId?: string,
  nowMs: number = Date.now()
): SyncQueueItem<TPayload> | undefined {
  // ترتیب وقت سے ہے، اس لیے سب سے پرانا آئٹم پہلے جاتا ہے۔
  // اسی دستاویز کا نیا آئٹم پرانے سے آگے نہیں نکل سکتا۔
  return queue
    .filter(
      (q) =>
        belongsToFamily(q, familyId) &&
        (q.status === "pending" ||
          (q.status === "failed" && q.attempts < MAX_SYNC_ATTEMPTS)) &&
        q.lastError !== PAYLOAD_MISMATCH_ERROR &&
        (typeof q.nextAttemptAt !== "number" || q.nextAttemptAt <= nowMs)
    )
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))[0];
}

/**
 * Recover items left in "syncing" by an interrupted previous session (page
 * reload/crash) so they can be retried instead of being stranded forever.
 */
export function recoverStaleSyncing<TPayload>(
  queue: SyncQueueItem<TPayload>[]
): SyncQueueItem<TPayload>[] {
  let changed = false;
  const next = queue.map((q) => {
    if (q.status !== "syncing") return q;
    changed = true;
    return q.attempts >= MAX_SYNC_ATTEMPTS
      ? { ...q, status: "failed" as const, lastError: q.lastError || "interrupted" }
      : { ...q, status: "pending" as const, lastError: undefined, nextAttemptAt: undefined };
  });
  return changed ? next : queue;
}

/** Allow one fresh retry round after connectivity returns. */
export function resetFailedAttempts<TPayload>(
  queue: SyncQueueItem<TPayload>[]
): SyncQueueItem<TPayload>[] {
  let changed = false;
  const next = queue.map((q) => {
    if (q.status !== "failed" || q.lastError === PAYLOAD_MISMATCH_ERROR) return q;
    changed = true;
    return {
      ...q,
      status: "pending" as const,
      attempts: 0,
      lastError: undefined,
      nextAttemptAt: undefined,
    };
  });
  return changed ? next : queue;
}

export function markSyncItemStatus<TPayload>(
  queue: SyncQueueItem<TPayload>[],
  id: string,
  status: SyncQueueItem<TPayload>["status"],
  error?: string
): SyncQueueItem<TPayload>[] {
  return queue.map((q) => {
    if (q.id !== id) return q;
    const attempts = status === "syncing" ? q.attempts + 1 : q.attempts;
    const retryable = status === "failed" && error !== PAYLOAD_MISMATCH_ERROR;
    return {
      ...q,
      status,
      attempts,
      lastError: error,
      nextAttemptAt: retryable ? Date.now() + syncBackoffMs(attempts) : undefined,
    };
  });
}

export function pruneCompleted<TPayload>(
  queue: SyncQueueItem<TPayload>[]
): SyncQueueItem<TPayload>[] {
  return queue.filter((q) => q.status !== "done");
}

export function hasPendingWork<TPayload>(
  queue: SyncQueueItem<TPayload>[],
  familyId?: string
): boolean {
  return queue.some(
    (q) =>
      belongsToFamily(q, familyId) &&
      (q.status === "pending" || q.status === "failed" || q.status === "syncing")
  );
}


export function reconcileIdempotent<TPayload>(
  queue: SyncQueueItem<TPayload>[],
  serverConfirmedKeys: string[]
): SyncQueueItem<TPayload>[] {
  const confirmed = new Set(serverConfirmedKeys);
  return queue.map((q) =>
    confirmed.has(q.idempotencyKey)
      ? { ...q, status: "done" as const }
      : q
  );
}

const SYNC_QUEUE_STORAGE_KEY_DEFAULT = "sb_sync_queue_v1";

export function readSyncQueueFromStorage(
  key: string = SYNC_QUEUE_STORAGE_KEY_DEFAULT
): SyncQueueItem[] {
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
        typeof (item as SyncQueueItem).id === "string" &&
        typeof (item as SyncQueueItem).idempotencyKey === "string" &&
        typeof (item as SyncQueueItem).status === "string"
    ) as SyncQueueItem[];
  } catch {
    return [];
  }
}

export function writeSyncQueueToStorage(
  queue: SyncQueueItem[],
  key: string = SYNC_QUEUE_STORAGE_KEY_DEFAULT
): boolean {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, JSON.stringify(queue));
    }
    return true;
  } catch {
    return false;
  }
}

/** «آخری سنک» ٹائم لائن کے لیے حالیہ کامیاب سنک کا ریکارڈ۔ */
export interface SyncHistoryEvent {
  id: string;
  collection: string;
  operation: SyncOperationType;
  at: number;
}

/** نیا واقعہ سب سے اوپر، پرانا نیچے؛ فہرست مقررہ حد تک محدود۔ */
export function appendSyncHistory(
  history: SyncHistoryEvent[],
  event: SyncHistoryEvent,
  limit = 20
): SyncHistoryEvent[] {
  return [event, ...history.filter((h) => h.id !== event.id)].slice(0, limit);
}

/** مختصر اردو نسبتاً وقت: «ابھی»، «5 منٹ پہلے»، «2 گھنٹے پہلے»۔ */
export function formatRelativeUrduTime(
  timestamp: number | null | undefined,
  now: number = Date.now()
): string {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) {
    return "کبھی نہیں";
  }
  const minutes = Math.floor(Math.max(0, now - timestamp) / 60000);
  if (minutes < 1) return "ابھی";
  if (minutes < 60) return `${minutes} منٹ پہلے`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} گھنٹے پہلے`;
  return `${Math.floor(hours / 24)} دن پہلے`;
}
