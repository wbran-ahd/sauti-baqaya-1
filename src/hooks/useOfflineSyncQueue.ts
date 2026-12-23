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
import { SYNC_QUEUE_STORAGE_KEY } from "../utils/localStore";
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
  recoverStaleSyncing,
  resetFailedAttempts,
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
  const mountedRef = useRef(true);
  const wasOnlineRef = useRef(isOnline);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const enqueueSync = useCallback(
    (
      operation: "create" | "update" | "delete",
      collection: string,
      documentId: string,
      payload: unknown
    ) => {
      if (!isFeatureEnabled("offlineSyncQueue")) return;
      // Only cloud writes can be replayed. Guest (signed-out) work lives in
      // localStorage and is uploaded once by the guest-ledger migration, so it
      // must not sit in the queue forever.
      if (!targetFamilyId) return;
      const item = createSyncQueueItem({
        id: createEntryId(),
        idempotencyKey: `${collection}:${documentId}:${operation}`,
        operation,
        collection,
        documentId,
        payload,
        familyId: targetFamilyId,
      });
      setSyncQueue((prev) => enqueueSyncMutation(prev, item));
    },
    [targetFamilyId]
  );

  useEffect(() => {
    writeSyncQueueToStorage(syncQueue, SYNC_QUEUE_STORAGE_KEY);
  }, [syncQueue]);

  // Recover items stranded in "syncing" by a previous interrupted session.
  useEffect(() => {
    if (syncProcessingRef.current) return;
    setSyncQueue((prev) => recoverStaleSyncing(prev));
  }, [isOnline, targetFamilyId]);

  // A fresh online transition gives failed items a new retry round.
  useEffect(() => {
    const wasOnline = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (isOnline && !wasOnline) {
      setSyncQueue((prev) => resetFailedAttempts(prev));
    }
  }, [isOnline]);

  // آف لائن سنک قطار: reconnect پر pending mutations flush کریں
  useEffect(() => {
    if (!isOnline || !user?.emailVerified || !targetFamilyId) return;
    if (!hasPendingWork(syncQueue, targetFamilyId)) return;
    if (syncProcessingRef.current) return;
    const item = getNextPendingItem(syncQueue, targetFamilyId);
    if (!item) return;
    // payload چھیڑا گیا تو بھیجنے سے پہلے روکیں۔
    if (!isPayloadIntact(item)) {
      setSyncQueue((prev) =>
        markSyncItemStatus(prev, item.id, "failed", PAYLOAD_MISMATCH_ERROR)
      );
      return;
    }

    syncProcessingRef.current = true;
    void (async () => {
      const familyId = targetFamilyId;
      try {
        if (mountedRef.current) {
          setSyncQueue((prev) =>
            markSyncItemStatus(prev, item.id, "syncing")
          );
        }
        const payload = (item.payload ?? {}) as Record<string, unknown>;

        const pick = (keys: string[]) => {
          const out: Record<string, unknown> = {};
          for (const key of keys) {
            if (payload[key] !== undefined) out[key] = payload[key];
          }
          return out;
        };

        if (item.collection === "entries") {
          if (item.operation === "delete") {
            await deleteDoc(
              doc(db, "families", familyId, "entries", item.documentId)
            );
          } else if (item.operation === "update") {
            // Rules only allow these editable keys on update; createdAt,
            // ownerUid, id and createdAtMs must not be resent.
            await updateDoc(
              doc(db, "families", familyId, "entries", item.documentId),
              pick(["type", "title", "amount", "memberName", "note"])
            );
          } else {
            const createFields = pick([
              "id",
              "type",
              "title",
              "amount",
              "memberName",
              "dateTime",
              "note",
              "createdAtMs",
            ]);
            await setDoc(
              doc(db, "families", familyId, "entries", item.documentId),
              {
                ...createFields,
                id: item.documentId,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
        } else if (item.collection === "members") {
          if (item.operation === "delete") {
            await deleteDoc(
              doc(db, "families", familyId, "members", item.documentId)
            );
          } else if (item.operation === "update") {
            await updateDoc(
              doc(db, "families", familyId, "members", item.documentId),
              pick(["name", "active", "permissions", "inviteCode"])
            );
          } else {
            const createFields = pick([
              "id",
              "name",
              "role",
              "joinedAt",
              "inviteCode",
              "active",
              "permissions",
            ]);
            await setDoc(
              doc(db, "families", familyId, "members", item.documentId),
              {
                ...createFields,
                id: item.documentId,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
        } else if (item.collection === "budget") {
          await updateDoc(doc(db, "families", familyId), {
            monthlyBudget: payload.monthlyBudget,
            updatedAt: serverTimestamp(),
          });
        } else if (item.collection === "archives") {
          if (item.operation === "delete") {
            await deleteDoc(
              doc(db, "families", familyId, "archives", item.documentId)
            );
          } else {
            const createFields = pick([
              "id",
              "monthKey",
              "monthLabel",
              "totalJama",
              "totalKharcha",
              "closingBaqi",
              "entriesCount",
              "entries",
              "archivedAtMs",
              "archivedDateText",
            ]);
            await setDoc(
              doc(db, "families", familyId, "archives", item.documentId),
              {
                ...createFields,
                id: item.documentId,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
        }
        if (mountedRef.current) {
          setSyncQueue((prev) =>
            pruneCompleted(markSyncItemStatus(prev, item.id, "done"))
          );
        }
      } catch (error) {
        if (mountedRef.current) {
          setSyncQueue((prev) =>
            markSyncItemStatus(prev, item.id, "failed", String(error))
          );
        }
      } finally {
        syncProcessingRef.current = false;
      }
    })();
  }, [isOnline, user, targetFamilyId, syncQueue]);

  return { syncQueue, enqueueSync };
}
