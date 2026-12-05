import test from "node:test";
import assert from "node:assert/strict";
import {
  createAuditEntry,
  appendAuditLog,
  filterAuditLog,
} from "./auditLog";

test("audit entries are created with timestamp and action", () => {
  const e = createAuditEntry("entry.create", "admin", "e1", "amount 100", 12345);
  assert.equal(e.action, "entry.create");
  assert.equal(e.actor, "admin");
  assert.equal(e.target, "e1");
  assert.equal(e.timestamp, 12345);
});

test("appendAuditLog prepends and trims to max", () => {
  const e1 = createAuditEntry("entry.create", "a", undefined, undefined, 1);
  const e2 = createAuditEntry("entry.delete", "a", undefined, undefined, 2);
  const list = appendAuditLog([e1], e2, { maxEntries: 1 });
  assert.equal(list.length, 1);
  assert.equal(list[0].action, "entry.delete");
});

test("filterAuditLog filters by action", () => {
  const e1 = createAuditEntry("entry.create", "a", undefined, undefined, 1);
  const e2 = createAuditEntry("entry.delete", "a", undefined, undefined, 2);
  const filtered = filterAuditLog([e1, e2], "entry.delete");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].action, "entry.delete");
});
