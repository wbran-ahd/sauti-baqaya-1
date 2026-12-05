import test from "node:test";
import assert from "node:assert/strict";
import {
  createSyncQueueItem,
  enqueueSyncMutation,
  getNextPendingItem,
  markSyncItemStatus,
  pruneCompleted,
  reconcileIdempotent,
  hasPendingWork,
} from "./syncQueue";

test("enqueue is idempotent by key", () => {
  const item = createSyncQueueItem({
    id: "1",
    idempotencyKey: "k1",
    operation: "create",
    collection: "entries",
    documentId: "e1",
    payload: { amount: 10 },
  });
  const q1 = enqueueSyncMutation([], item);
  const q2 = enqueueSyncMutation(q1, { ...item, id: "2" });
  assert.equal(q2.length, 1);
});

test("getNextPendingItem returns oldest pending", () => {
  const a = createSyncQueueItem({ id: "a", idempotencyKey: "ka", operation: "create", collection: "c", documentId: "d", payload: null }, { now: 10 });
  const b = createSyncQueueItem({ id: "b", idempotencyKey: "kb", operation: "create", collection: "c", documentId: "d", payload: null }, { now: 5 });
  const q = enqueueSyncMutation(enqueueSyncMutation([], a), b);
  const next = getNextPendingItem(q);
  assert.equal(next?.id, "b");
});

test("mark status and prune completed", () => {
  const item = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "create", collection: "c", documentId: "d", payload: null });
  let q = enqueueSyncMutation([], item);
  q = markSyncItemStatus(q, "1", "done");
  assert.equal(hasPendingWork(q), false);
  q = pruneCompleted(q);
  assert.equal(q.length, 0);
});

test("reconcile idempotent marks confirmed done", () => {
  const item = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "create", collection: "c", documentId: "d", payload: null });
  const q = enqueueSyncMutation([], item);
  const reconciled = reconcileIdempotent(q, ["k"]);
  assert.equal(reconciled[0].status, "done");
});
