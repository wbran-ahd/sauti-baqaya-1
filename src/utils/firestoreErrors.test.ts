import test from "node:test";
import assert from "node:assert/strict";
import { isMissingIndexError } from "./firestoreErrors";

test("isMissingIndexError detects Firestore failed-precondition index errors", () => {
  const error = Object.assign(
    new Error("The query requires an index. You can create it here: https://…"),
    { code: "failed-precondition" }
  );
  assert.equal(isMissingIndexError(error), true);
  assert.equal(
    isMissingIndexError({ code: "failed-precondition", message: "requires an index" }),
    true
  );
});

test("isMissingIndexError ignores other failures", () => {
  assert.equal(isMissingIndexError({ code: "permission-denied", message: "denied" }), false);
  assert.equal(
    isMissingIndexError(Object.assign(new Error("no index here"), { code: "unavailable" })),
    false
  );
  assert.equal(isMissingIndexError(new Error("plain failure")), false);
  assert.equal(isMissingIndexError(null), false);
  assert.equal(isMissingIndexError(undefined), false);
});
