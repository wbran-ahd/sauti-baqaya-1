import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db, IS_FIREBASE_CONFIGURED, OperationType } from "../firebase";
import {
  ArchivedMonth,
  LedgerEntry,
  MAX_ARCHIVED_MONTHS,
  getNextMonthKeyAndLabel,
  getSystemCurrentMonthInfo,
} from "../utils/ledger";
import {
  MonthlyRolloverIO,
  performMonthlyArchiveAndRollover as runMonthlyArchiveRollover,
  rolloverIdempotencyKey,
} from "../utils/rollover";
import type { AuditAction } from "../utils/auditLog";
import {
  CURRENT_PWA_VERSION,
  readLocalPwaVersion,
  writeLocalPwaVersion,
} from "../utils/localStore";

export interface UseMonthlyRolloverArgs {
  user: FirebaseUser | null;
  /** Name used for the auto-generated opening-balance entry of a new month. */
  defaultMemberName?: string;
  isAdminMode: boolean;
  isAuthReady: boolean;
  isCloudFamilyReady: boolean;
  isCloudEntriesReady: boolean;
  entries: LedgerEntry[];
  setEntries: Dispatch<SetStateAction<LedgerEntry[]>>;
  archivedMonths: ArchivedMonth[];
  setArchivedMonths: Dispatch<SetStateAction<ArchivedMonth[]>>;
  activeMonthKey: string;
  setActiveMonthKey: Dispatch<SetStateAction<string>>;
  currentMonthLabel: string;
  setCurrentMonthLabel: Dispatch<SetStateAction<string>>;
  setCardKey: Dispatch<SetStateAction<number>>;
  showToast: (message: string) => void;
  reportFirestoreError: (
    error: unknown,
    operationType: OperationType,
    path: string | null
  ) => void;
  logAudit: (action: AuditAction, target?: string, details?: string) => void;
}

/**
 * Monthly archive + rollover: the automatic check, the admin confirmation
 * modal and the archive/rollover write plan.
 */
export function useMonthlyRollover({
  user,
  defaultMemberName,
  isAdminMode,
  isAuthReady,
  isCloudFamilyReady,
  isCloudEntriesReady,
  entries,
  setEntries,
  archivedMonths,
  setArchivedMonths,
  activeMonthKey,
  setActiveMonthKey,
  currentMonthLabel,
  setCurrentMonthLabel,
  setCardKey,
  showToast,
  reportFirestoreError,
  logAudit,
}: UseMonthlyRolloverArgs) {
  const autoRolloverCheckedRef = useRef(false);
  const defaultMemberNameRef = useRef(defaultMemberName);
  defaultMemberNameRef.current = defaultMemberName;
  const [isConfirmRolloverModalOpen, setIsConfirmRolloverModalOpen] = useState(false);
  const [pendingRolloverClosingLabel, setPendingRolloverClosingLabel] = useState("");
  const [pendingRolloverNextLabel, setPendingRolloverNextLabel] = useState("");

  // If the closing month is already archived, do not archive it again. Just
  // advance the active month (and cloud metadata) to the next month.
  const advancePastArchivedMonth = useCallback(
    async (
      closingMonthLabel: string,
      next: { monthKey: string; label: string }
    ): Promise<boolean> => {
      if (!isAdminMode) return false;
      const canWriteCloud = Boolean(user && user.emailVerified);
      if (canWriteCloud) {
        try {
          await updateDoc(doc(db, "families", user!.uid), {
            activeMonthKey: next.monthKey,
            activeMonthLabel: next.label,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          reportFirestoreError(
            error,
            OperationType.UPDATE,
            `families/${user!.uid}`
          );
          showToast("مہینہ آگے بڑھانے میں مسئلہ آیا — دوبارہ کوشش کریں۔");
          return false;
        }
      }
      logAudit(
        "archive.rollover",
        next.monthKey,
        `${closingMonthLabel} (already archived)`
      );
      setActiveMonthKey(next.monthKey);
      setCurrentMonthLabel(next.label);
      setCardKey((prev) => prev + 1);
      showToast(
        `${closingMonthLabel} کا ریکارڈ پہلے سے محفوظ ہے — اب ${next.label} فعال کر دیا گیا ہے۔`
      );
      return true;
    },
    [
      isAdminMode,
      user,
      showToast,
      reportFirestoreError,
      logAudit,
      setActiveMonthKey,
      setCurrentMonthLabel,
      setCardKey,
    ]
  );

  const performMonthlyArchiveAndRollover = useCallback(
    async (
      input: {
        closingMonthKey: string;
        closingMonthLabel: string;
        nextMonthKey: string;
        nextMonthLabel: string;
        isAutomatic?: boolean;
        defaultMemberName?: string;
      },
      io?: MonthlyRolloverIO | null,
      idempotencyKey?: string
    ) => {
      if (!isAdminMode) return;
      const familyId = user?.uid || "";
      const canWriteCloud = Boolean(user && user.emailVerified);

      let plan: Awaited<ReturnType<typeof runMonthlyArchiveRollover>>;
      // A retry after an interrupted rollover must reconcile the immutable
      // archive instead of re-archiving the leftovers with new totals.
      const savedArchive = archivedMonths.find(
        (archive) => archive.monthKey === input.closingMonthKey
      );
      const staleArchive =
        savedArchive &&
        Array.isArray(savedArchive.entries) &&
        savedArchive.entries.some((archived) =>
          entries.some((entry) => entry.id === archived.id)
        )
          ? savedArchive
          : undefined;
      try {
        plan = await runMonthlyArchiveRollover(
          {
            entries,
            closingMonthKey: input.closingMonthKey,
            closingMonthLabel: input.closingMonthLabel,
            nextMonthKey: input.nextMonthKey,
            nextMonthLabel: input.nextMonthLabel,
            defaultMemberName:
              input.defaultMemberName ?? defaultMemberNameRef.current,
            existingArchive: staleArchive,
          },
          canWriteCloud
            ?               {
                saveArchive: async (record) => {
                  const archiveRef = doc(
                    db,
                    "families",
                    familyId,
                    "archives",
                    record.id
                  );
                  // Archive ids are deterministic per month and archives are
                  // immutable. On a retry of an interrupted rollover, keep the
                  // already saved archive instead of overwriting it.
                  const existing = await getDoc(archiveRef);
                  if (existing.exists()) return;
                  await setDoc(archiveRef, {
                    ...record,
                    ownerUid: familyId,
                    createdAt: serverTimestamp(),
                  });
                },
                updateFamilyMonth: async (next) => {
                  await updateDoc(doc(db, "families", familyId), {
                    activeMonthKey: next.monthKey,
                    activeMonthLabel: next.label,
                    updatedAt: serverTimestamp(),
                  });
                },
                deleteEntry: async (entryId) => {
                  await deleteDoc(
                    doc(db, "families", familyId, "entries", entryId)
                  );
                },
                saveEntry: async (entry) => {
                  const entryRef = doc(
                    db,
                    "families",
                    familyId,
                    "entries",
                    entry.id
                  );
                  // The opening entry id is deterministic, so a retry after a
                  // partial failure keeps the already saved carry-forward
                  // entry instead of duplicating or overwriting it.
                  const existing = await getDoc(entryRef);
                  if (existing.exists()) return;
                  await setDoc(entryRef, {
                    ...entry,
                    ownerUid: familyId,
                    createdAt: serverTimestamp(),
                  });
                },
                commitAtomic: async (ops) => {
                  const archiveRef = doc(
                    db,
                    "families",
                    familyId,
                    "archives",
                    ops.archive.id
                  );
                  const archiveSnap = await getDoc(archiveRef);
                  const openingRef = ops.openingEntry
                    ? doc(
                        db,
                        "families",
                        familyId,
                        "entries",
                        ops.openingEntry.id
                      )
                    : null;
                  const openingSnap = openingRef
                    ? await getDoc(openingRef)
                    : null;
                  const batch = writeBatch(db);
                  if (!archiveSnap.exists()) {
                    batch.set(archiveRef, {
                      ...ops.archive,
                      ownerUid: familyId,
                      createdAt: serverTimestamp(),
                    });
                  }
                  if (ops.openingEntry && openingRef && !openingSnap?.exists()) {
                    batch.set(openingRef, {
                      ...ops.openingEntry,
                      ownerUid: familyId,
                      createdAt: serverTimestamp(),
                    });
                  }
                  for (const entryId of ops.deleteIds) {
                    batch.delete(
                      doc(db, "families", familyId, "entries", entryId)
                    );
                  }
                  batch.update(doc(db, "families", familyId), {
                    activeMonthKey: ops.month.monthKey,
                    activeMonthLabel: ops.month.label,
                    updatedAt: serverTimestamp(),
                  });
                  await batch.commit();
                },
              }
            : null,
          idempotencyKey
        );
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.WRITE,
          `families/${familyId}/archives`
        );
        return;
      }

      if (plan.blocked) {
        // Over-cap months are blocked, not partially applied. Entries are
        // preserved so nothing is silently dropped.
        showToast(plan.blockedReason || "ماہانہ رول اوور روکا گیا۔");
        logAudit(
          "archive.rollover.blocked",
          plan.nextMonthKey,
          plan.blockedReason || " entries over cap"
        );
        return;
      }

      // Any write failure or partial outcome must not advance the month,
      // refresh the card or show a success toast.
      const isFailure =
        plan.failed === true || (canWriteCloud && !plan.alreadyApplied);
      if (isFailure) {
        showToast(
          plan.outcomeNote ||
            "ماہانہ رول اوور مکمل نہیں ہو سکا — مہینہ تبدیل نہیں کیا گیا۔"
        );
        return;
      }

      // Duplicate request: already applied earlier in this session.
      if (plan.outcomeNote && plan.alreadyApplied) {
        showToast(plan.outcomeNote);
        return;
      }

      if (!canWriteCloud) {
        setArchivedMonths((prev) => [plan.archiveRecord, ...prev].slice(0, MAX_ARCHIVED_MONTHS));
        setEntries(plan.openingEntry ? [plan.openingEntry] : []);
      }

      logAudit("archive.rollover", plan.nextMonthKey, plan.archiveRecord.monthLabel);
      setActiveMonthKey(plan.nextMonthKey);
      setCurrentMonthLabel(plan.nextMonthLabel);
      setCardKey((prev) => prev + 1);
      const savedNote =
        IS_FIREBASE_CONFIGURED && canWriteCloud
          ? "کلاؤڈ میں محفوظ"
          : "اسی ڈیوائس میں محفوظ";
      showToast(
        input.isAutomatic
          ? `نیا مہینہ (${plan.nextMonthLabel}) خودکار شروع ہو گیا اور ${plan.archiveRecord.monthLabel} ${savedNote} ہو گیا!`
          : `${plan.nextMonthLabel} شروع ہو گیا! ${plan.archiveRecord.monthLabel} کا پورا ریکارڈ ${savedNote} کر دیا گیا ہے۔`
      );
    },
    [
      isAdminMode,
      entries,
      archivedMonths,
      user,
      showToast,
      reportFirestoreError,
      logAudit,
      setArchivedMonths,
      setEntries,
      setActiveMonthKey,
      setCurrentMonthLabel,
      setCardKey,
    ]
  );

  // An archive alone does not prove the rollover finished. If any archived
  // entry is still in the active ledger, the previous sequential rollover
  // stopped early and must be finished instead of only advancing the month.
  const hasPendingArchivedEntries = (archive: ArchivedMonth): boolean => {
    const idSet = new Set(
      (Array.isArray(archive.entries) ? archive.entries : []).map(
        (e) => e.id
      )
    );
    return entries.some((e) => idSet.has(e.id));
  };

  // خودکار ماہانہ تبدیلی
  useEffect(() => {
    if (!isAdminMode) return;
    // Firebase سیشنبحال ہونے اور کلاؤڈ مہینہ/اندراجات آنے سے پہلے رول اوور
    // نہ چلائیں، ورنہ صرف پرانا لوکل مہینہ آرکائیو ہو کر کلاؤڈ اپڈیٹ نہیں ہوگا۔
    if (!isAuthReady) return;
    if (user && (!isCloudFamilyReady || !isCloudEntriesReady)) return;

    // Storage version guard: prevent rollover on stale data after PWA update.
    // A missing stamp (first run, or installs that predate the stamp) is
    // written now and rollover proceeds. A stale non-empty stamp is
    // refreshed and this run is skipped once, instead of blocking forever.
    const storedVersion = readLocalPwaVersion();
    if (storedVersion !== CURRENT_PWA_VERSION) {
      writeLocalPwaVersion(CURRENT_PWA_VERSION);
      if (storedVersion) return;
    }

    const sysMonth = getSystemCurrentMonthInfo();
    if (autoRolloverCheckedRef.current) return;
    if (!/^\d{4}-\d{2}$/.test(activeMonthKey)) return;
    if (activeMonthKey >= sysMonth.monthKey) return;

    // Already-archived check: if this closing month was already archived AND
    // its entries are no longer in the active ledger, only advance the month.
    // If archived entries are still present, a previous rollover stopped early
    // and must be re-run to reconcile instead of being skipped.
    const existingArchive = archivedMonths.find(
      (a) => a.monthKey === activeMonthKey
    );
    if (existingArchive && !hasPendingArchivedEntries(existingArchive)) {
      autoRolloverCheckedRef.current = true;
      void advancePastArchivedMonth(currentMonthLabel, {
        monthKey: sysMonth.monthKey,
        label: sysMonth.label,
      });
      return;
    }

    autoRolloverCheckedRef.current = true;
    void performMonthlyArchiveAndRollover({
      closingMonthKey: activeMonthKey,
      closingMonthLabel: currentMonthLabel,
      nextMonthKey: sysMonth.monthKey,
      nextMonthLabel: sysMonth.label,
      isAutomatic: true,
    }, undefined, rolloverIdempotencyKey(activeMonthKey, sysMonth.monthKey));
  }, [
    isAdminMode,
    isAuthReady,
    user,
    isCloudFamilyReady,
    isCloudEntriesReady,
    activeMonthKey,
    currentMonthLabel,
    archivedMonths,
    entries,
    performMonthlyArchiveAndRollover,
    advancePastArchivedMonth,
  ]);

  const handleStartNewMonthCarryForward = () => {
    autoRolloverCheckedRef.current = true;
    const closingMonth = currentMonthLabel;
    const next = getNextMonthKeyAndLabel(activeMonthKey, closingMonth);

    setPendingRolloverClosingLabel(closingMonth);
    setPendingRolloverNextLabel(next.label);
    setIsConfirmRolloverModalOpen(true);
  };

  const confirmRollover = async () => {
    setIsConfirmRolloverModalOpen(false);
    const closingMonth = pendingRolloverClosingLabel;
    const nextLabel = pendingRolloverNextLabel;
    const next = getNextMonthKeyAndLabel(activeMonthKey, closingMonth);

    // Same rule as the automatic check: only skip the rollover when the
    // archive exists and no archived entries remain in the active ledger.
    const existingArchive = archivedMonths.find(
      (a) => a.monthKey === activeMonthKey
    );
    if (existingArchive && !hasPendingArchivedEntries(existingArchive)) {
      await advancePastArchivedMonth(closingMonth, next);
      return;
    }

    await performMonthlyArchiveAndRollover({
      closingMonthKey: activeMonthKey,
      closingMonthLabel: closingMonth,
      nextMonthKey: next.monthKey,
      nextMonthLabel: nextLabel,
      isAutomatic: false,
    }, undefined, rolloverIdempotencyKey(activeMonthKey, next.monthKey));
  };

  const closeRolloverModal = () => {
    setIsConfirmRolloverModalOpen(false);
    setPendingRolloverClosingLabel("");
    setPendingRolloverNextLabel("");
  };

  return {
    performMonthlyArchiveAndRollover,
    handleStartNewMonthCarryForward,
    confirmRollover,
    closeRolloverModal,
    isConfirmRolloverModalOpen,
    pendingRolloverClosingLabel,
    pendingRolloverNextLabel,
  };
}
