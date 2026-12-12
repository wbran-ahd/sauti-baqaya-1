import { useEffect, useState } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  ADMIN_PERMISSIONS,
  ArchivedMonth,
  DEFAULT_MEMBER_PERMISSIONS,
  FamilyMember,
  LedgerEntry,
  getSystemCurrentMonthInfo,
  normalizePermissions,
} from "../utils/ledger";
import {
  STORAGE_KEYS,
  readLocalArray,
  readLocalBudget,
  readLocalMonthMeta,
  writeLocalJson,
  writeLocalString,
} from "../utils/localStore";

export interface UseLedgerStoreArgs {
  user: FirebaseUser | null;
}

/**
 * Ledger data that lives in the app: entries, members, archives, the active
 * month, the monthly budget and the selected archive. Local persistence is
 * only used while the user is signed out (cloud snapshots own it otherwise).
 */
export function useLedgerStore({ user }: UseLedgerStoreArgs) {
  const [entries, setEntries] = useState<LedgerEntry[]>(() =>
    readLocalArray<LedgerEntry>(STORAGE_KEYS.entries, [])
  );

  // فیملی ممبران، اختیارات اور QR کوڈ رسائی اسٹیٹ
  const [members, setMembers] = useState<FamilyMember[]>(() =>
    readLocalArray<FamilyMember>(STORAGE_KEYS.members, []).map(
      (m) => ({
        ...m,
        permissions: normalizePermissions(
          m.permissions,
          m.role === "ایڈمن" ? ADMIN_PERMISSIONS : DEFAULT_MEMBER_PERMISSIONS
        ),
      })
    )
  );

  const initialMonth = getSystemCurrentMonthInfo();
  const savedMonthMeta = readLocalMonthMeta(
    STORAGE_KEYS.monthMeta,
    initialMonth
  );

  const [activeMonthKey, setActiveMonthKey] = useState<string>(
    savedMonthMeta.monthKey
  );
  const [currentMonthLabel, setCurrentMonthLabel] = useState<string>(
    savedMonthMeta.label
  );
  const [archivedMonths, setArchivedMonths] = useState<ArchivedMonth[]>(() =>
    readLocalArray<ArchivedMonth>(STORAGE_KEYS.archives, [])
  );
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(
    null
  );
  const [monthlyBudget, setMonthlyBudget] = useState<number>(() =>
    readLocalBudget()
  );

  // لوکل اسٹیٹ محفوظ رکھیں
  useEffect(() => {
    if (!user) writeLocalJson(STORAGE_KEYS.entries, entries);
  }, [entries, user]);

  useEffect(() => {
    if (!user) writeLocalJson(STORAGE_KEYS.members, members);
  }, [members, user]);

  useEffect(() => {
    if (!user) writeLocalJson(STORAGE_KEYS.archives, archivedMonths);
  }, [archivedMonths, user]);

  useEffect(() => {
    if (!user) {
      writeLocalJson(STORAGE_KEYS.monthMeta, {
        monthKey: activeMonthKey,
        label: currentMonthLabel,
      });
    }
  }, [activeMonthKey, currentMonthLabel, user]);

  useEffect(() => {
    writeLocalString(STORAGE_KEYS.budget, String(monthlyBudget));
  }, [monthlyBudget]);

  return {
    entries,
    setEntries,
    members,
    setMembers,
    activeMonthKey,
    setActiveMonthKey,
    currentMonthLabel,
    setCurrentMonthLabel,
    archivedMonths,
    setArchivedMonths,
    selectedArchiveId,
    setSelectedArchiveId,
    monthlyBudget,
    setMonthlyBudget,
  };
}
