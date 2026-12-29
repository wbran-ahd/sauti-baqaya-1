import test from "node:test";
import assert from "node:assert/strict";

import {
  AUDIT_LOG_STORAGE_KEY,
  CURRENT_PWA_VERSION,
  STORAGE_KEYS,
  SYNC_QUEUE_STORAGE_KEY,
  clearGuestLedgerLocalState,
  localStorageAvailable,
  purgeCloudDerivedLocalState,
  readConfigNoticeDismissed,
  readLocalArray,
  readLocalBudget,
  readLocalMemberSession,
  readLocalMonthMeta,
  readLocalPwaVersion,
  readLocalRevoked,
  removeLocalString,
  writeConfigNoticeDismissed,
  writeLocalJson,
  writeLocalPwaVersion,
  writeLocalString,
} from "./localStore";

type LocalStorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function makeLocalStorage(): LocalStorageLike & { dump: () => Record<string, string> } {
  const store: Record<string, string> = {};
  return {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    dump: () => ({ ...store }),
  };
}

function withWindow(storage: LocalStorageLike | null): void {
  if (storage === null) {
    delete (globalThis as { window?: unknown }).window;
    return;
  }
  (globalThis as { window?: unknown }).window = { localStorage: storage };
}

const nativeWindow = (globalThis as { window?: unknown }).window;

test.after(() => {
  (globalThis as { window?: unknown }).window = nativeWindow;
});

test("localStorageAvailable reports true for a writable storage and false without a window", () => {
  withWindow(makeLocalStorage());
  assert.equal(localStorageAvailable(), true);

  withWindow(null);
  assert.equal(localStorageAvailable(), false);
});

test("localStorageAvailable returns false when storage rejects writes", () => {
  withWindow({
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
    removeItem: () => undefined,
  });
  assert.equal(localStorageAvailable(), false);
});

test("readLocalArray returns parsed arrays, keeps the fallback for other shapes", () => {
  const ls = makeLocalStorage();
  withWindow(ls);

  ls.setItem("list", JSON.stringify([{ id: "a" }]));
  assert.deepEqual(readLocalArray("list", []), [{ id: "a" }]);

  ls.setItem("object", JSON.stringify({ id: "a" }));
  assert.deepEqual(readLocalArray("object", [{ id: "fallback" }]), [{ id: "fallback" }]);

  ls.setItem("broken", "{not json");
  assert.deepEqual(readLocalArray("broken", []), []);

  assert.deepEqual(readLocalArray("missing", [{ id: "fallback" }]), [{ id: "fallback" }]);

  withWindow(null);
  assert.deepEqual(readLocalArray("list", []), []);
});

test("readLocalMonthMeta accepts a complete month and rejects empty labels", () => {
  const ls = makeLocalStorage();
  withWindow(ls);
  const fallback = { monthKey: "2026-12", label: "دسمبر 2026" };

  ls.setItem("meta", JSON.stringify({ monthKey: "2027-01", label: "جنوری 2027" }));
  assert.deepEqual(readLocalMonthMeta("meta", fallback), {
    monthKey: "2027-01",
    label: "جنوری 2027",
  });

  ls.setItem("meta", JSON.stringify({ monthKey: " ", label: "جنوری 2027" }));
  assert.deepEqual(readLocalMonthMeta("meta", fallback), fallback);

  ls.setItem("meta", JSON.stringify({ monthKey: "2027-01" }));
  assert.deepEqual(readLocalMonthMeta("meta", fallback), fallback);

  ls.setItem("meta", "null");
  assert.deepEqual(readLocalMonthMeta("meta", fallback), fallback);

  ls.setItem("meta", "not json");
  assert.deepEqual(readLocalMonthMeta("meta", fallback), fallback);
});

test("readLocalMemberSession restores a valid session and normalizes permissions", () => {
  const ls = makeLocalStorage();
  withWindow(ls);

  ls.setItem(
    STORAGE_KEYS.memberSession,
    JSON.stringify({
      memberId: "mem-1",
      memberName: "چھوٹا بھائی",
      inviteCode: "SB-FAM-ABCD",
      familyId: "family-1",
      permissions: { canViewJama: false, canAddKharcha: true, unknown: "x" },
    })
  );

  const session = readLocalMemberSession();
  assert.equal(session?.memberId, "mem-1");
  assert.equal(session?.familyId, "family-1");
  assert.equal(session?.permissions.canViewJama, false);
  assert.equal(session?.permissions.canAddKharcha, true);
  assert.equal(session?.permissions.canViewKharcha, true); // default kept
  assert.equal("unknown" in (session ?? {}), false);
});

test("readLocalMemberSession drops sessions without the required fields", () => {
  const ls = makeLocalStorage();
  withWindow(ls);

  ls.setItem(STORAGE_KEYS.memberSession, JSON.stringify({ memberId: "mem-1" }));
  assert.equal(readLocalMemberSession(), null);

  ls.setItem(STORAGE_KEYS.memberSession, JSON.stringify({ memberId: "mem-1", memberName: "x", inviteCode: 5 }));
  assert.equal(readLocalMemberSession(), null);

  ls.setItem(STORAGE_KEYS.memberSession, "broken json");
  assert.equal(readLocalMemberSession(), null);

  assert.equal(readLocalMemberSession(), null); // missing key
});

test("readLocalBudget rounds finite non-negative values and rejects the rest", () => {
  const ls = makeLocalStorage();
  withWindow(ls);

  ls.setItem(STORAGE_KEYS.budget, "15000.6");
  assert.equal(readLocalBudget(), 15001);

  ls.setItem(STORAGE_KEYS.budget, "-5");
  assert.equal(readLocalBudget(), 0);

  ls.setItem(STORAGE_KEYS.budget, "abc");
  assert.equal(readLocalBudget(), 0);

  assert.equal(readLocalBudget(), 0); // missing key

  withWindow(null);
  assert.equal(readLocalBudget(), 0);
});

test("readLocalRevoked only treats the exact flag as revoked", () => {
  const ls = makeLocalStorage();
  withWindow(ls);

  ls.setItem(STORAGE_KEYS.revoked, "1");
  assert.equal(readLocalRevoked(), true);

  ls.setItem(STORAGE_KEYS.revoked, "true");
  assert.equal(readLocalRevoked(), false);

  assert.equal(readLocalRevoked(), false);
});

test("writeLocalJson and writeLocalString persist values only with a storage", () => {
  const ls = makeLocalStorage();
  withWindow(ls);

  writeLocalJson("payload", { amount: 3000 });
  writeLocalString("plain", "value");
  const stored = ls.dump();
  assert.equal(stored.payload, JSON.stringify({ amount: 3000 }));
  assert.equal(stored.plain, "value");

  removeLocalString("plain");
  assert.equal(ls.dump().plain, undefined);

  withWindow({
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
    removeItem: () => {
      throw new Error("QuotaExceededError");
    },
  });
  assert.doesNotThrow(() => writeLocalJson("payload", { amount: 1 }));
  assert.doesNotThrow(() => writeLocalString("plain", "value"));
  assert.doesNotThrow(() => removeLocalString("plain"));
});

test("clearGuestLedgerLocalState drops the guest ledger but keeps the member session", () => {
  const ls = makeLocalStorage();
  withWindow(ls);
  for (const key of [
    STORAGE_KEYS.entries,
    STORAGE_KEYS.members,
    STORAGE_KEYS.archives,
    STORAGE_KEYS.budget,
    STORAGE_KEYS.monthMeta,
    STORAGE_KEYS.memberSession,
    STORAGE_KEYS.entryDraft,
    SYNC_QUEUE_STORAGE_KEY,
    AUDIT_LOG_STORAGE_KEY,
  ]) {
    ls.setItem(key, "x");
  }

  clearGuestLedgerLocalState();
  const left = ls.dump();
  for (const key of [
    STORAGE_KEYS.entries,
    STORAGE_KEYS.members,
    STORAGE_KEYS.archives,
    STORAGE_KEYS.budget,
    STORAGE_KEYS.monthMeta,
  ]) {
    assert.equal(left[key], undefined, key);
  }
  assert.equal(left[STORAGE_KEYS.memberSession], "x");
  assert.equal(left[STORAGE_KEYS.entryDraft], "x");
  assert.equal(left[SYNC_QUEUE_STORAGE_KEY], "x");
});

test("purgeCloudDerivedLocalState clears everything and honours keepSyncQueue", () => {
  const seed = (ls: ReturnType<typeof makeLocalStorage>) => {
    for (const key of [
      STORAGE_KEYS.entries,
      STORAGE_KEYS.members,
      STORAGE_KEYS.archives,
      STORAGE_KEYS.budget,
      STORAGE_KEYS.monthMeta,
      STORAGE_KEYS.entryDraft,
      STORAGE_KEYS.memberSession,
      STORAGE_KEYS.revoked,
      AUDIT_LOG_STORAGE_KEY,
      SYNC_QUEUE_STORAGE_KEY,
    ]) {
      ls.setItem(key, "x");
    }
  };

  const fullPurge = makeLocalStorage();
  withWindow(fullPurge);
  seed(fullPurge);
  purgeCloudDerivedLocalState();
  assert.deepEqual(fullPurge.dump(), {});

  const tokenLoss = makeLocalStorage();
  withWindow(tokenLoss);
  seed(tokenLoss);
  purgeCloudDerivedLocalState(true);
  const left = tokenLoss.dump();
  assert.equal(left[SYNC_QUEUE_STORAGE_KEY], "x");
  assert.equal(left[STORAGE_KEYS.entries], undefined);
  assert.equal(left[AUDIT_LOG_STORAGE_KEY], undefined);
});

test("readers fall back safely when storage itself throws", () => {
  withWindow({
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => undefined,
    removeItem: () => undefined,
  });

  assert.deepEqual(readLocalArray("list", [{ id: "fallback" }]), [{ id: "fallback" }]);
  assert.deepEqual(readLocalMonthMeta("meta", { monthKey: "2026-12", label: "دسمبر 2026" }), {
    monthKey: "2026-12",
    label: "دسمبر 2026",
  });
  assert.equal(readLocalMemberSession(), null);
  assert.equal(readLocalBudget(), 0);
  assert.equal(readLocalRevoked(), false);
  assert.equal(readLocalPwaVersion(), "");
  assert.equal(readConfigNoticeDismissed(), false);
});

test("PWA version and config notice flags round-trip", () => {
  const ls = makeLocalStorage();
  withWindow(ls);

  assert.equal(readLocalPwaVersion(), "");
  writeLocalPwaVersion(CURRENT_PWA_VERSION);
  assert.equal(readLocalPwaVersion(), CURRENT_PWA_VERSION);

  assert.equal(readConfigNoticeDismissed(), false);
  writeConfigNoticeDismissed();
  assert.equal(readConfigNoticeDismissed(), true);

  withWindow(null);
  assert.equal(readLocalPwaVersion(), "");
  assert.equal(readConfigNoticeDismissed(), false);
});
