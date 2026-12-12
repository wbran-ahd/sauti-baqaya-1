import { useCallback, useEffect, useRef, useState } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase";
import { createEntryId } from "../utils/ledger";
import {
  SYNC_QUEUE_STORAGE_KEY,
  readLocalArray,
  writeLocalJson,
} from "../utils/localStore";
import {
  SyncQueueItem,
  createSyncQueueItem,
  enqueueSyncMutation,
  getNextPendingItem,
  hasPendingWork,
  isPayloadIntact,
  markSyncItemStatus,
  PAYLOAD_MISMATCH_ERROR,
  pruneCompleted,
  readSyncQueueFromStorage,
  writeSyncQueueToStorage,
} from "../utils/syncQueue";
import { isFeatureEnabled } from "../utils/featureFlags";

export interface UseOfflineSyncQueueArgs {
  isOnline: boolean;
  user: FirebaseUser | null;
  targetFamilyId: string;
}

/**
 * Offline mutation queue: keeps pending writes locally and flushes them to
 * Firestore once the user is online and signed in.
 */
export function useOfflineSyncQueue({
  isOnline,
  user,
  targetFamilyId,
}: UseOfflineSyncQueueArgs) {
  const [syncQueue, setSyncQueue] = useState<SyncQueueItem[]>(() =>
    readSyncQueueFromStorage(SYNC_QUEUE_STORAGE_KEY)
  );
  const syncProcessingRef = useRef(false);

  const enqueueSync = useCallback(
    (
      operation: "create" | "update" | "delete",
      collection: string,
      documentId: string,
      payload: unknown
    ) => {
      if (!isFeatureEnabled("offlineSyncQueue")) return;
      const item = createSyncQueueItem({
        id: createEntryId(),
        idempotencyKey: `${collection}:${documentId}:${operation}`,
        operation,
        collection,
        documentId,
        payload,
      });
      setSyncQueue((prev) => enqueueSyncMutation(prev, item));
    },
    []
  );

  useEffect(() => {
    writeSyncQueueToStorage(syncQueue, SYNC_QUEUE_STORAGE_KEY);
  }, [syncQueue]);

  // آف لائن سنک قطار: reconnect پر pending mutations flush کریں
  useEffect(() => {
    if (!isOnline || !user?.emailVerified || !targetFamilyId) return;
    if (!hasPendingWork(syncQueue)) return;
    if (syncProcessingRef.current) return;
    const item = getNextPendingItem(syncQueue);
    if (!item) return;
    // payload چھیڑا گیا تو بھیجنے سے پہلے روکیں۔
    if (!isPayloadIntact(item)) {
      setSyncQueue((prev) =>
        markSyncItemStatus(prev, item.id, "failed", PAYLOAD_MISMATCH_ERROR)
      );
      return;
    }

    let cancelled = false;
    syncProcessingRef.current = true;
    (async () => {
      try {
        setSyncQueue((prev) =>
          markSyncItemStatus(prev, item.id, "syncing")
        );
        if (item.collection === "entries") {
          if (item.operation === "delete") {
            await deleteDoc(
              doc(db, "families", targetFamilyId, "entries", item.documentId)
            );
          } else {
            await setDoc(
              doc(db, "families", targetFamilyId, "entries", item.documentId),
              { ...(item.payload as Record<string, unknown>), ownerUid: targetFamilyId, createdAt: serverTimestamp() },
              { merge: true }
            );
          }
        } else if (item.collection === "members") {
          if (item.operation === "delete") {
            await deleteDoc(
              doc(db, "families", targetFamilyId, "members", item.documentId)
            );
          } else {
            await setDoc(
              doc(db, "families", targetFamilyId, "members", item.documentId),
              { ...(item.payload as Record<string, unknown>), ownerUid: targetFamilyId, createdAt: serverTimestamp() },
              { merge: true }
            );
          }
        } else if (item.collection === "budget") {
          const payload = item.payload as Record<string, unknown>;
          await updateDoc(doc(db, "families", targetFamilyId), {
            monthlyBudget: payload.monthlyBudget,
            updatedAt: serverTimestamp(),
          });
        } else if (item.collection === "archives") {
          const payload = item.payload as Record<string, unknown>;
          await setDoc(
            doc(db, "families", targetFamilyId, "archives", item.documentId),
            { ...payload, ownerUid: targetFamilyId, createdAt: serverTimestamp() },
            { merge: true }
          );
        }
        if (!cancelled) {
          setSyncQueue((prev) =>
            markSyncItemStatus(prev, item.id, "done")
          );
          setSyncQueue((prev) => pruneCompleted(prev));
        }
      } catch (error) {
        if (!cancelled) {
          setSyncQueue((prev) =>
            markSyncItemStatus(prev, item.id, "failed", String(error))
          );
        }
      } finally {
        syncProcessingRef.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOnline, user, targetFamilyId, syncQueue]);

  return { syncQueue, enqueueSync };
}
