import test from "node:test";
import assert from "node:assert/strict";

import {
  readEntryDraft,
  writeEntryDraft,
  clearEntryDraft,
} from "./localStore";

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

test("entry draft round-trips through localStorage", () => {
  const ls = makeLocalStorage();
  (globalThis as any).window = { localStorage: ls };

  writeEntryDraft({
    editingEntryId: "e-42",
    newType: "jama",
    newMember: "والد صاحب",
    newTitle: "تنخواہ",
    newAmount: "50000",
    newNote: "ماہانہ",
  });

  const restored = readEntryDraft();
  assert.ok(restored);
  assert.equal(restored?.editingEntryId, "e-42");
  assert.equal(restored?.newType, "jama");
  assert.equal(restored?.newMember, "والد صاحب");
  assert.equal(restored?.newTitle, "تنخواہ");
  assert.equal(restored?.newAmount, "50000");
  assert.equal(restored?.newNote, "ماہانہ");

  clearEntryDraft();
  assert.equal(readEntryDraft(), null);

  delete (globalThis as any).window;
});

test("readEntryDraft returns null for missing or corrupt storage", () => {
  const ls = makeLocalStorage();
  (globalThis as any).window = { localStorage: ls };
  assert.equal(readEntryDraft(), null);

  ls.setItem("sb_entry_draft_v1", "{not json");
  assert.equal(readEntryDraft(), null);

  delete (globalThis as any).window;
});