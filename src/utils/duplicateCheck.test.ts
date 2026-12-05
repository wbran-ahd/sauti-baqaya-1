import test from "node:test";
import assert from "node:assert/strict";
import { checkForDuplicate } from "./duplicateCheck";

function entry(id: string, amount: number, title: string, memberName: string, createdAtMs = Date.now()) {
  return { id, amount, title, memberName, dateTime: "20 نومبر، شام 4:15", createdAtMs };
}

test("no duplicate when no existing entries", () => {
  const result = checkForDuplicate({ amount: 1000, title: "نئی خریداری", memberName: "نبیل" }, []);
  assert.equal(result.match, "none");
  assert.equal(result.confirmUrdu, "");
});

test("strong duplicate when amount, party, and title overlap", () => {
  const existing = [
    entry("e1", 5000, "چھوٹے بھائی کے لیے 비트", "چھوٹا بھائی"),
  ];
  const result = checkForDuplicate(
    { amount: 5000, title: "چھوٹے بھائی کے لیے 비트", memberName: "چھوٹا بھائی" },
    existing
  );
  assert.equal(result.match, "strong");
  assert.ok(result.confirmUrdu.length > 0);
  assert.ok(result.similarTargets.length > 0);
});

test("possible duplicate when amount and party match loosely", () => {
  const existing = [
    entry("e2", 5000, "ناہر کی چیزیں", "نبیل"),
  ];
  const result = checkForDuplicate(
    { amount: 5200, title: "کچن کی چیزیں", memberName: "نبیل" },
    existing
  );
  assert.equal(result.match, "possible");
  assert.ok(result.confirmUrdu.length > 0);
});

test("no duplicate when amounts differ significantly", () => {
  const existing = [
    entry("e3", 5000, "ناہر کی چیزیں", "نبیل"),
  ];
  const result = checkForDuplicate(
    { amount: 20000, title: "کچن کی چیزیں", memberName: "نبیل" },
    existing
  );
  assert.equal(result.match, "none");
});
