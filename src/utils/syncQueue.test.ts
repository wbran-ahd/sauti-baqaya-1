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
  hashPayload,
  canonicalJson,
  isPayloadIntact,
  PAYLOAD_MISMATCH_ERROR,
  appendSyncHistory,
  formatRelativeUrduTime,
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

test("canonical JSON ignores key order", () => {
  assert.equal(canonicalJson({ b: 1, a: 2 }), canonicalJson({ a: 2, b: 1 }));
});

test("payload hash is stable and changes when the payload changes", () => {
  const h1 = hashPayload({ amount: 3200, title: "راشن" });
  const h2 = hashPayload({ title: "راشن", amount: 3200 });
  const h3 = hashPayload({ title: "راشن", amount: 3201 });
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.match(h1, /^[0-9a-f]{8}$/);
});

test("createSyncQueueItem stores the payload hash", () => {
  const item = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "create", collection: "entries", documentId: "e1", payload: { amount: 10 } });
  assert.equal(item.payloadHash, hashPayload({ amount: 10 }));
  assert.equal(isPayloadIntact(item), true);
});

test("tampered payload is detected", () => {
  const item = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "create", collection: "entries", documentId: "e1", payload: { amount: 10 } });
  const tampered = { ...item, payload: { amount: 9999 } };
  assert.equal(isPayloadIntact(tampered), false);
});

test("legacy items without a hash are still accepted", () => {
  const item = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "create", collection: "c", documentId: "d", payload: null });
  const legacy = { ...item, payloadHash: undefined };
  assert.equal(isPayloadIntact(legacy), true);
});

test("duplicate key refreshes the hash for the new payload", () => {
  const first = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "update", collection: "entries", documentId: "e1", payload: { amount: 10 } });
  const second = createSyncQueueItem({ id: "2", idempotencyKey: "k", operation: "update", collection: "entries", documentId: "e1", payload: { amount: 20 } });
  const q = enqueueSyncMutation(enqueueSyncMutation([], first), second);
  assert.equal(q.length, 1);
  assert.equal(q[0].payloadHash, hashPayload({ amount: 20 }));
  assert.equal(isPayloadIntact(q[0]), true);
});

test("per-document order is kept across documents", () => {
  const create = createSyncQueueItem({ id: "a", idempotencyKey: "k1", operation: "create", collection: "entries", documentId: "e1", payload: null }, { now: 10 });
  const update = createSyncQueueItem({ id: "b", idempotencyKey: "k2", operation: "update", collection: "entries", documentId: "e1", payload: null }, { now: 20 });
  const otherDoc = createSyncQueueItem({ id: "c", idempotencyKey: "k3", operation: "create", collection: "entries", documentId: "e2", payload: null }, { now: 15 });
  let q = enqueueSyncMutation(enqueueSyncMutation(enqueueSyncMutation([], update), otherDoc), create);
  assert.equal(getNextPendingItem(q)?.id, "a");
  q = markSyncItemStatus(q, "a", "done");
  // e1 کا اپڈیٹ e2 سے پہلے نہیں آ سکتا
  assert.equal(getNextPendingItem(q)?.id, "c");
  q = markSyncItemStatus(q, "c", "done");
  assert.equal(getNextPendingItem(q)?.id, "b");
});

test("quarantined payload mismatch is not retried", () => {
  const item = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "create", collection: "entries", documentId: "e1", payload: { amount: 10 } });
  let q = enqueueSyncMutation([], item);
  q = markSyncItemStatus(q, "1", "failed", PAYLOAD_MISMATCH_ERROR);
  assert.equal(getNextPendingItem(q), undefined);
});

test("reconcile idempotent marks confirmed done", () => {
  const item = createSyncQueueItem({ id: "1", idempotencyKey: "k", operation: "create", collection: "c", documentId: "d", payload: null });
  const q = enqueueSyncMutation([], item);
  const reconciled = reconcileIdempotent(q, ["k"]);
  assert.equal(reconciled[0].status, "done");
});

test("relative urdu time describes the last sync", () => {
  assert.equal(formatRelativeUrduTime(null), "کبھی نہیں");
  assert.equal(formatRelativeUrduTime(1000, 1000 + 30_000), "ابھی");
  assert.equal(formatRelativeUrduTime(1000, 1000 + 5 * 60_000), "5 منٹ پہلے");
  assert.equal(formatRelativeUrduTime(1000, 1000 + 3 * 3_600_000), "3 گھنٹے پہلے");
  assert.equal(formatRelativeUrduTime(1000, 1000 + 2 * 86_400_000), "2 دن پہلے");
});

test("sync history keeps newest first and respects the limit", () => {
  const first = appendSyncHistory([], { id: "a", collection: "entries", operation: "create", at: 1 });
  const second = appendSyncHistory(first, { id: "b", collection: "members", operation: "update", at: 2 });
  assert.deepEqual(second.map((e) => e.id), ["b", "a"]);
  let history = second;
  for (let i = 0; i < 25; i++) {
    history = appendSyncHistory(history, { id: `x${i}`, collection: "entries", operation: "create", at: i });
  }
  assert.equal(history.length, 20);
  assert.equal(history[0].id, "x24");
});

test("a failed item waits for its backoff before the next attempt", () => {
  const item = createSyncQueueItem(
    {
      id: "a",
      idempotencyKey: "ka",
      operation: "create",
      collection: "entries",
      documentId: "e1",
      payload: { amount: 10 },
    },
    { now: 1 }
  );
  let queue = markSyncItemStatus([item], "a", "syncing");
  queue = markSyncItemStatus(queue, "a", "failed", "boom");
  const failed = queue[0];
  assert.equal(failed.attempts, 1);
  assert.ok((failed.nextAttemptAt ?? 0) > Date.now());
  assert.equal(getNextPendingItem(queue), undefined);
  assert.equal(
    getNextPendingItem(queue, undefined, (failed.nextAttemptAt ?? 0) + 1)?.id,
    "a"
  );
});
