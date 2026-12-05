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
    next[existingIndex] = {
      ...next[existingIndex],
      payload: item.payload,
      status: "pending",
      lastError: undefined,
    };
    return next;
  }
  return [...queue, item];
}

export function getNextPendingItem<TPayload>(
  queue: SyncQueueItem<TPayload>[]
): SyncQueueItem<TPayload> | undefined {
  return queue
    .filter((q) => q.status === "pending" || q.status === "failed")
    .sort((a, b) => a.createdAt - b.createdAt)[0];
}

export function markSyncItemStatus<TPayload>(
  queue: SyncQueueItem<TPayload>[],
  id: string,
  status: SyncQueueItem<TPayload>["status"],
  error?: string
): SyncQueueItem<TPayload>[] {
  return queue.map((q) =>
    q.id === id
      ? {
          ...q,
          status,
          attempts: status === "syncing" ? q.attempts + 1 : q.attempts,
          lastError: error,
        }
      : q
  );
}

export function removeSyncedItem<TPayload>(
  queue: SyncQueueItem<TPayload>[],
  id: string
): SyncQueueItem<TPayload>[] {
  return queue.filter((q) => !(q.id === id && q.status === "done"));
}

export function pruneCompleted<TPayload>(
  queue: SyncQueueItem<TPayload>[]
): SyncQueueItem<TPayload>[] {
  return queue.filter((q) => q.status !== "done");
}

export function hasPendingWork<TPayload>(
  queue: SyncQueueItem<TPayload>[]
): boolean {
  return queue.some((q) => q.status === "pending" || q.status === "failed" || q.status === "syncing");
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
): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, JSON.stringify(queue));
    }
  } catch {
    // ignore storage errors
  }
}
