import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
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
  onStorageError?: (message: string) => void;
}

/**
 * Offline mutation queue: keeps pending writes locally and flushes them to
 * Firestore once the user is online and signed in.
 */
export function useOfflineSyncQueue({
  isOnline,
  user,
  targetFamilyId,
  onStorageError,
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
    const stored = writeSyncQueueToStorage(syncQueue, SYNC_QUEUE_STORAGE_KEY);
    if (!stored && onStorageError) {
      onStorageError(
        "آف لائن قطار محفوظ نہیں ہو سکی (ڈیوائس اسٹوریج بھری ہوئی ہے) — انٹرنیٹ آن رکھیں۔"
      );
    }
  }, [syncQueue, onStorageError]);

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
        } else if (item.collection === "invites") {
          const inviteRef = doc(db, "invites", item.documentId);
          if (item.operation === "delete") {
            await deleteDoc(inviteRef);
          } else if (item.operation === "update") {
            try {
              await updateDoc(inviteRef, {
                ...pick(["permissions", "active", "memberName"]),
                updatedAt: serverTimestamp(),
              });
            } catch (error) {
              // A missing invite (e.g. rotating a code while offline) is
              // created instead of being parked as a permanent failure.
              const code =
                (error as { code?: unknown } | null)?.code;
              if (code !== "not-found") throw error;
              await setDoc(inviteRef, {
                ...pick([
                  "inviteCode",
                  "familyId",
                  "ownerUid",
                  "memberId",
                  "memberName",
                  "permissions",
                  "active",
                ]),
                inviteCode: item.documentId,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          } else {
            await setDoc(inviteRef, {
              ...pick([
                "inviteCode",
                "familyId",
                "ownerUid",
                "memberId",
                "memberName",
                "permissions",
                "active",
              ]),
              inviteCode: item.documentId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else if (item.collection === "grants") {
          // Grants are keyed by the member's Firebase uid, which the owner's
          // device does not know; replay resolves them by memberId instead.
          const memberId = String(payload.memberId || item.documentId);
          const snap = await getDocs(
            query(
              collection(db, "families", familyId, "grants"),
              where("ownerUid", "==", familyId)
            )
          );
          const batch = writeBatch(db);
          let touched = 0;
          snap.forEach((grantDoc) => {
            if (grantDoc.data()?.memberId !== memberId) return;
            touched += 1;
            if (item.operation === "delete") batch.delete(grantDoc.ref);
            else
              batch.update(grantDoc.ref, {
                ...pick(["permissions", "active"]),
                updatedAt: serverTimestamp(),
              });
          });
          if (touched > 0) await batch.commit();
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

  // Failed items carry a backoff deadline; wake up once it is due so the
  // flush effect can retry without a tight retry loop.
  const nextRetryAt = useMemo(() => {
    const now = Date.now();
    let next: number | null = null;
    for (const item of syncQueue) {
      if (item.familyId !== targetFamilyId) continue;
      if (item.status !== "failed" || !item.nextAttemptAt) continue;
      if (item.nextAttemptAt <= now) continue;
      if (next === null || item.nextAttemptAt < next) next = item.nextAttemptAt;
    }
    return next;
  }, [syncQueue, targetFamilyId]);

  useEffect(() => {
    if (nextRetryAt === null) return;
    const timer = setTimeout(() => {
      setSyncQueue((prev) => prev.map((item) => ({ ...item })));
    }, Math.max(0, nextRetryAt - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [nextRetryAt]);

  return { syncQueue, enqueueSync };
}
