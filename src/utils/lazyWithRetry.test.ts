import { test } from "node:test";
import assert from "node:assert/strict";
import { importWithRetry } from "./lazyWithRetry";

test("importWithRetry returns the module after transient failures", async () => {
  let calls = 0;
  const result = await importWithRetry(async () => {
    calls++;
    if (calls < 3) throw new Error("chunk failed");
    return "ok";
  }, 2, 1);
  assert.equal(result, "ok");
  assert.equal(calls, 3);
});

test("importWithRetry rethrows after retries are exhausted", async () => {
  let calls = 0;
  await assert.rejects(
    importWithRetry(async () => {
      calls++;
      throw new Error("chunk failed");
    }, 2, 1),
    /chunk failed/
  );
  assert.equal(calls, 3);
});
