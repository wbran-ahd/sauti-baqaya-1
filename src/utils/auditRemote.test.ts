// صوتی بقیہ — Firestore آڈٹ payload کے ٹیسٹ (append-only شکل)

import test from "node:test";
import assert from "node:assert/strict";

import {
  AUDIT_COLLECTION,
  buildAuditDocumentId,
  buildAuditRemotePayload,
  createAuditEntry,
} from "./auditLog";

test("audit collection name is stable", () => {
  assert.equal(AUDIT_COLLECTION, "audit");
});

test("remote payload keeps action, actor uid and client time", () => {
  const entry = createAuditEntry("entry.create", "نبیل", "e1", "راشن", 1700000000000);
  const payload = buildAuditRemotePayload(entry, "uid-123");
  assert.deepEqual(payload, {
    action: "entry.create",
    actor: "uid-123",
    target: "e1",
    details: "راشن",
    clientTimestamp: 1700000000000,
  });
});

test("missing target and details are left out, not written as undefined", () => {
  const entry = createAuditEntry("budget.update", "admin");
  const payload = buildAuditRemotePayload(entry, "uid-123");
  assert.equal("target" in payload, false);
  assert.equal("details" in payload, false);
});

test("payload has no local-only fields such as id or timestamp", () => {
  const entry = createAuditEntry("budget.update", "admin", "monthlyBudget", "5000");
  const payload = buildAuditRemotePayload(entry, "uid-123");
  assert.equal("id" in payload, false);
  assert.equal("timestamp" in payload, false);
});

test("the same payload always gets the same document id", () => {
  const entry = createAuditEntry("entry.create", "admin", "e1", "راشن", 1700000000000);
  const a = buildAuditDocumentId(buildAuditRemotePayload(entry, "uid-123"));
  const b = buildAuditDocumentId(buildAuditRemotePayload(entry, "uid-123"));
  assert.equal(a, b);
  // firestore.rules کا isValidId: صرف [a-zA-Z0-9_-]
  assert.match(a, /^[a-zA-Z0-9_-]{1,128}$/);
});

test("a different payload gets a different document id", () => {
  const a = buildAuditDocumentId(
    buildAuditRemotePayload(createAuditEntry("entry.create", "admin", "e1"), "uid-123")
  );
  const b = buildAuditDocumentId(
    buildAuditRemotePayload(createAuditEntry("entry.delete", "admin", "e1"), "uid-123")
  );
  const c = buildAuditDocumentId(
    buildAuditRemotePayload(createAuditEntry("entry.create", "admin", "e1"), "uid-999")
  );
  assert.notEqual(a, b);
  assert.notEqual(a, c);
});

test("long text is cut to the rules limits", () => {
  const entry = createAuditEntry(
    "entry.update",
    "admin",
    "x".repeat(400),
    "y".repeat(400)
  );
  const payload = buildAuditRemotePayload(entry, "uid-123");
  assert.equal(payload.target?.length, 120);
  assert.equal(payload.details?.length, 240);
});
