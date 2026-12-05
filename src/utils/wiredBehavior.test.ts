import test from "node:test";
import assert from "node:assert/strict";

import { previewLedgerBackup } from "./backup";
import {
  createAuditEntry,
  appendAuditLog,
  readAuditLogFromStorage,
  writeAuditLogToStorage,
} from "./auditLog";
import {
  createSyncQueueItem,
  enqueueSyncMutation,
  readSyncQueueFromStorage,
  writeSyncQueueToStorage,
} from "./syncQueue";
import { setFeatureFlag, isFeatureEnabled, resetFeatureFlags } from "./featureFlags";

function makeLocalStorage() {
  const store: Record<string, string> = {};
  return {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };
}

test("backup preview reports counts and overlap conflicts", () => {
  const json = JSON.stringify({
    version: "1.0.0",
    monthKey: "2026-12",
    monthLabel: "دسمبر 2026",
    entries: [{ id: "e1", type: "jama", title: "جمع", amount: 100 }],
    members: [],
    archivedMonths: [],
  });
  const preview = previewLedgerBackup(json, ["e1"], []);
  assert.equal(preview.ok, true);
  assert.equal(preview.counts?.entries, 1);
  assert.ok((preview.conflicts || []).some((c) => /overlap/i.test(c)));
});

test("audit log storage round-trips entries", () => {
  const ls = makeLocalStorage();
  (globalThis as any).window = { localStorage: ls };
  const entry = createAuditEntry("entry.create", "admin", "e1", "voice", 42);
  const list = appendAuditLog([], entry);
  writeAuditLogToStorage("sb_audit_log_v1", list);
  const restored = readAuditLogFromStorage("sb_audit_log_v1");
  assert.equal(restored.length, 1);
  assert.equal(restored[0].action, "entry.create");
  assert.equal(restored[0].timestamp, 42);
  delete (globalThis as any).window;
});

test("sync queue storage round-trips items", () => {
  const ls = makeLocalStorage();
  (globalThis as any).window = { localStorage: ls };
  const item = createSyncQueueItem({
    id: "1",
    idempotencyKey: "k1",
    operation: "create",
    collection: "entries",
    documentId: "e1",
    payload: { amount: 10 },
  });
  const q = enqueueSyncMutation([], item);
  writeSyncQueueToStorage(q, "sb_sync_queue_v1");
  const restored = readSyncQueueFromStorage("sb_sync_queue_v1");
  assert.equal(restored.length, 1);
  assert.equal(restored[0].idempotencyKey, "k1");
  delete (globalThis as any).window;
});

test("feature flag override persists via storage", () => {
  const ls = makeLocalStorage();
  (globalThis as any).window = { localStorage: ls };
  resetFeatureFlags();
  setFeatureFlag("sessionReplay", true);
  assert.equal(isFeatureEnabled("sessionReplay"), true);
  delete (globalThis as any).window;
});