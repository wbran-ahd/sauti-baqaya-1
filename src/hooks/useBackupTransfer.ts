import { useState } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db, OperationType } from "../firebase";
import {
  ADMIN_PERMISSIONS,
  ArchivedMonth,
  DEFAULT_MEMBER_PERMISSIONS,
  FamilyMember,
  LedgerEntry,
  MAX_ARCHIVED_MONTHS,
  MemberPermissions,
  buildArchivedMonthReportText,
  buildLedgerBackupJson,
  buildReportText,
  exportLedgerCsv,
  normalizePermissions,
} from "../utils/ledger";
import { MAX_BACKUP_FILE_BYTES, parseLedgerBackup, previewLedgerBackup } from "../utils/backup";
import { clearSessionContext } from "../utils/sessionContext";
import { downloadTextFile } from "../utils/fileDownload";
import type { AuditAction } from "../utils/auditLog";

export interface UseBackupTransferArgs {
  user: FirebaseUser | null;
  isAdminMode: boolean;
  activePermissions: MemberPermissions;
  entries: LedgerEntry[];
  setEntries: Dispatch<SetStateAction<LedgerEntry[]>>;
  members: FamilyMember[];
  setMembers: Dispatch<SetStateAction<FamilyMember[]>>;
  archivedMonths: ArchivedMonth[];
  setArchivedMonths: Dispatch<SetStateAction<ArchivedMonth[]>>;
  activeMonthKey: string;
  setActiveMonthKey: Dispatch<SetStateAction<string>>;
  currentMonthLabel: string;
  setCurrentMonthLabel: Dispatch<SetStateAction<string>>;
  monthlyBudget: number;
  setMonthlyBudget: Dispatch<SetStateAction<number>>;
  selectedArchiveId: string | null;
  setSelectedArchiveId: Dispatch<SetStateAction<string | null>>;
  setCardKey: Dispatch<SetStateAction<number>>;
  backupFileInputRef: RefObject<HTMLInputElement | null>;
  /** Complete baqi needs both jama and kharcha visibility. */
  canViewCompleteBalance: boolean;
  showToast: (message: string) => void;
  reportFirestoreError: (
    error: unknown,
    operationType: OperationType,
    path: string | null
  ) => void;
  logAudit: (action: AuditAction, target?: string, details?: string) => void;
}

type ReportTabType = "jama" | "kharcha" | "baqi";

/**
 * Report downloads, JSON backup export / import and archive deletion.
 */
export function useBackupTransfer({
  user,
  isAdminMode,
  activePermissions,
  entries,
  setEntries,
  members,
  setMembers,
  archivedMonths,
  setArchivedMonths,
  activeMonthKey,
  setActiveMonthKey,
  currentMonthLabel,
  setCurrentMonthLabel,
  monthlyBudget,
  setMonthlyBudget,
  selectedArchiveId,
  setSelectedArchiveId,
  setCardKey,
  backupFileInputRef,
  canViewCompleteBalance,
  showToast,
  reportFirestoreError,
  logAudit,
}: UseBackupTransferArgs) {
  const [backupPreview, setBackupPreview] = useState<ReturnType<
    typeof previewLedgerBackup
  > | null>(null);
  const [isBackupPreviewOpen, setIsBackupPreviewOpen] = useState(false);
  const [backupPreviewRawText, setBackupPreviewRawText] = useState("");

  const handleDownloadReport = (tabType: ReportTabType) => {
    if (!activePermissions.canDownloadReport) {
      showToast("آپ کو رپورٹ ڈاؤن لوڈ کرنے کی اجازت نہیں ہے۔");
      return;
    }
    if (tabType === "baqi" && !canViewCompleteBalance) {
      showToast(
        "بقایا کی مکمل رپورٹ کے لیے جمع اور خرچ دونوں کی اجازت درکار ہے۔"
      );
      return;
    }
    try {
      const content = buildReportText(tabType, currentMonthLabel, entries);
      downloadTextFile(
        "\uFEFF" + content,
        `Sauti-Baqaya-${tabType || "report"}.txt`,
        "text/plain;charset=utf-8"
      );
      showToast("رپورٹ فائل آپ کے موبائل/کمپیوٹر میں ڈاؤن لوڈ ہو گئی ہے!");
    } catch {
      showToast("رپورٹ ڈاؤن لوڈ کرنے میں مسئلہ پیش آیا۔");
    }
  };

  const handleDownloadArchivedMonth = (archive: ArchivedMonth) => {
    if (!activePermissions.canDownloadReport) return;
    try {
      const content = buildArchivedMonthReportText(archive);
      downloadTextFile(
        "\uFEFF" + content,
        `Sauti-Baqaya-Archive-${archive.monthLabel}.txt`,
        "text/plain;charset=utf-8"
      );
      showToast(`${archive.monthLabel} کا محفوظ ریکارڈ ڈاؤن لوڈ ہو گیا!`);
    } catch {
      showToast("محفوظ ریکارڈ ڈاؤن لوڈ کرنے میں مسئلہ آیا۔");
    }
  };

  const handleExportJson = () => {
    if (!activePermissions.canDownloadReport) {
      showToast("آپ کو ڈیٹا Export کرنے کی اجازت نہیں ہے۔");
      return;
    }
    try {
      const jsonData = buildLedgerBackupJson(
        activeMonthKey,
        currentMonthLabel,
        monthlyBudget,
        entries,
        members,
        archivedMonths
      );
      const timestamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        jsonData,
        `Sauti-Baqaya-Backup-${timestamp}.json`,
        "application/json;charset=utf-8"
      );
      showToast("مکمل ڈیٹا کا JSON بیک اپ ڈاؤن لوڈ ہو گیا!");
    } catch {
      showToast("JSON Export کرنے میں مسئلہ آیا۔");
    }
  };

  const handleExportCsv = () => {
    if (!activePermissions.canDownloadReport) {
      showToast("آپ کو ڈیٹا Export کرنے کی اجازت نہیں ہے۔");
      return;
    }
    try {
      const csvData = exportLedgerCsv(entries, members);
      const timestamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        csvData,
        `Sauti-Baqaya-Backup-${timestamp}.csv`,
        "text/csv;charset=utf-8"
      );
      showToast("CSV بیک اپ ڈاؤن لوڈ ہو گیا!");
    } catch {
      showToast("CSV Export کرنے میں مسئلہ آیا۔");
    }
  };

  const handleImportJsonFile = async (file: File) => {
    if (!activePermissions.canDownloadReport || !isAdminMode) {
      showToast("آپ کو بیک اپ بحال کرنے کی اجازت نہیں ہے۔");
      return;
    }
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      showToast("بیک اپ فائل بہت بڑی ہے (حد 5 MB)۔");
      return;
    }

    let rawText = "";
    try {
      rawText = await file.text();
    } catch {
      showToast("بیک اپ فائل پڑھنے میں مسئلہ آیا۔");
      return;
    }

    const preview = previewLedgerBackup(
      rawText,
      entries.map((e) => e.id),
      members.map((m) => m.id)
    );
    setBackupPreview(preview);
    setBackupPreviewRawText(rawText);
    if (!preview.ok) {
      showToast(preview.error || "بیک اپ پریویو ناکام");
      return;
    }
    setIsBackupPreviewOpen(true);
  };

  const handleConfirmBackupImport = async () => {
    setIsBackupPreviewOpen(false);
    await performBackupImport(backupPreviewRawText);
  };

  // JSON بیک اپ بحال کریں: پہلے فائل کی مکمل جانچ/صفائی، پھر لوکل state
  // اور (سائن اِن ہوں تو) کلاؤڈ میں setDoc۔ موجودہ UI/ڈیزائن نہیں بدلتا۔
  const performBackupImport = async (rawText: string) => {
    const parsed = parseLedgerBackup(rawText);
    if (!parsed.ok) {
      showToast(parsed.error);
      return;
    }
    const restored = parsed.data;
    // Snapshot the current local state so a failed cloud import rolls back
    // completely instead of leaving cloud and local data out of sync.
    const previousState = {
      entries,
      members,
      archivedMonths,
      activeMonthKey,
      currentMonthLabel,
      monthlyBudget,
      selectedArchiveId,
    };
    const rollbackLocalState = () => {
      setEntries(previousState.entries);
      setMembers(previousState.members);
      setArchivedMonths(previousState.archivedMonths);
      setActiveMonthKey(previousState.activeMonthKey);
      setCurrentMonthLabel(previousState.currentMonthLabel);
      setMonthlyBudget(previousState.monthlyBudget);
      setSelectedArchiveId(previousState.selectedArchiveId);
      setCardKey((prev) => prev + 1);
    };

    setEntries(restored.entries);
    clearSessionContext();
    setMembers(restored.members.length > 0 ? restored.members : members);
    setArchivedMonths(restored.archivedMonths.slice(0, MAX_ARCHIVED_MONTHS));
    setActiveMonthKey(restored.monthKey);
    setCurrentMonthLabel(restored.monthLabel);
    setMonthlyBudget(restored.monthlyBudget);
    setSelectedArchiveId(null);
    setCardKey((prev) => prev + 1);

    if (user && user.emailVerified) {
      const familyId = user.uid;
      let cloudWritesCommitted = false;
      try {
        await updateDoc(doc(db, "families", familyId), {
          activeMonthKey: restored.monthKey,
          activeMonthLabel: restored.monthLabel,
          monthlyBudget: restored.monthlyBudget,
          updatedAt: serverTimestamp(),
        });
        cloudWritesCommitted = true;

        // Entries: split into batches of 500 (Firestore writeBatch limit)
        const entryBatchSize = 500;
        for (let start = 0; start < restored.entries.length; start += entryBatchSize) {
          const batch = writeBatch(db);
          const chunk = restored.entries.slice(start, start + entryBatchSize);
          for (const item of chunk) {
            batch.set(
              doc(db, "families", familyId, "entries", item.id),
              {
                ...item,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
          await batch.commit();
          cloudWritesCommitted = true;
        }

        // Members: single batch (max 100, well under 500 limit)
        if (restored.members.length > 0) {
          const memberBatch = writeBatch(db);
          for (const member of restored.members) {
            memberBatch.set(
              doc(db, "families", familyId, "members", member.id),
              {
                ...member,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
          await memberBatch.commit();
          cloudWritesCommitted = true;
        }

        // Archives: single batch (max 24, well under 500 limit)
        if (restored.archivedMonths.length > 0) {
          const archiveBatch = writeBatch(db);
          for (const archiveRecord of restored.archivedMonths) {
            archiveBatch.set(
              doc(db, "families", familyId, "archives", archiveRecord.id),
              {
                ...archiveRecord,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              }
            );
          }
          await archiveBatch.commit();
          cloudWritesCommitted = true;
        }

        // Invites: a restored member must be scannable again, and a member that
        // already exists keeps its original createdAt (rules reject a new one).
        if (restored.members.length > 0) {
          const inviteBatch = writeBatch(db);
          let inviteOps = 0;
          for (const member of restored.members) {
            const inviteRef = doc(db, "invites", member.inviteCode);
            const inviteSnap = await getDoc(inviteRef);
            const base = {
              inviteCode: member.inviteCode,
              familyId,
              ownerUid: familyId,
              memberId: member.id,
              memberName: member.name,
              permissions: member.permissions,
              active: member.active !== false,
              updatedAt: serverTimestamp(),
            };
            if (inviteSnap.exists()) {
              inviteBatch.update(inviteRef, base);
            } else {
              inviteBatch.set(inviteRef, {
                ...base,
                createdAt: serverTimestamp(),
              });
            }
            inviteOps += 1;
          }
          if (inviteOps > 0) {
            await inviteBatch.commit();
            cloudWritesCommitted = true;
          }
        }

        // Replace, don't merge: cloud documents that the backup does not contain
        // are removed, exactly like the local state was replaced.
        const restoredEntryIds = new Set(restored.entries.map((e) => e.id));
        const staleEntryIds = previousState.entries
          .map((e) => e.id)
          .filter((id) => !restoredEntryIds.has(id));
        for (let start = 0; start < staleEntryIds.length; start += 400) {
          const batch = writeBatch(db);
          for (const id of staleEntryIds.slice(start, start + 400)) {
            batch.delete(doc(db, "families", familyId, "entries", id));
          }
          await batch.commit();
        }

        const restoredMemberIds = new Set(restored.members.map((m) => m.id));
        const staleMembers = previousState.members.filter(
          (member) => !restoredMemberIds.has(member.id)
        );
        if (staleMembers.length > 0) {
          const staleMemberIds = new Set(staleMembers.map((m) => m.id));
          const grantsSnap = await getDocs(
            query(
              collection(db, "families", familyId, "grants"),
              where("ownerUid", "==", familyId)
            )
          );
          for (const grantDoc of grantsSnap.docs) {
            if (staleMemberIds.has(String(grantDoc.data()?.memberId))) {
              await deleteDoc(grantDoc.ref);
            }
          }
          for (const member of staleMembers) {
            await deleteDoc(
              doc(db, "families", familyId, "members", member.id)
            ).catch(() => {});
            if (member.inviteCode) {
              await deleteDoc(doc(db, "invites", member.inviteCode)).catch(
                () => {}
              );
            }
          }
        }

        const restoredArchiveIds = new Set(
          restored.archivedMonths.map((archive) => archive.id)
        );
        const staleArchiveIds = previousState.archivedMonths
          .map((archive) => archive.id)
          .filter((id) => !restoredArchiveIds.has(id));
        for (let start = 0; start < staleArchiveIds.length; start += 400) {
          const batch = writeBatch(db);
          for (const id of staleArchiveIds.slice(start, start + 400)) {
            batch.delete(doc(db, "families", familyId, "archives", id));
          }
          await batch.commit();
        }
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.WRITE,
          `families/${familyId}`
        );
        if (!cloudWritesCommitted) {
          // The very first write failed, so cloud is untouched: rollback is safe.
          rollbackLocalState();
          showToast(
            `بیک اپ کا کلاؤڈ سنک مکمل نہیں ہو سکا — کوئی تبدیلی محفوظ نہیں کی گئی، دوبارہ کوشش کریں۔`
          );
          return;
        }
        // Earlier batches were already committed. Reload the actual cloud state
        // so the UI matches Firestore, and report the partial result accurately.
        try {
          const [familySnap, entriesSnap, membersSnap, archivesSnap] =
            await Promise.all([
              getDoc(doc(db, "families", familyId)),
              getDocs(
                query(
                  collection(db, "families", familyId, "entries"),
                  where("ownerUid", "==", familyId)
                )
              ),
              getDocs(
                query(
                  collection(db, "families", familyId, "members"),
                  where("ownerUid", "==", familyId)
                )
              ),
              getDocs(
                query(
                  collection(db, "families", familyId, "archives"),
                  where("ownerUid", "==", familyId)
                )
              ),
            ]);
          const liveEntries = entriesSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as LedgerEntry)
            .sort(
              (a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0)
            );
          setEntries(liveEntries);
          setMembers(
            membersSnap.docs.map((d) => {
              const raw = d.data() as unknown as FamilyMember;
              return {
                ...raw,
                id: d.id,
                permissions: normalizePermissions(
                  raw.permissions,
                  raw.role === "ایڈمن"
                    ? ADMIN_PERMISSIONS
                    : DEFAULT_MEMBER_PERMISSIONS
                ),
              };
            })
          );
          const liveArchives = archivesSnap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as ArchivedMonth)
            .sort(
              (a, b) => (Number(b.archivedAtMs) || 0) - (Number(a.archivedAtMs) || 0)
            )
            .slice(0, MAX_ARCHIVED_MONTHS);
          setArchivedMonths(liveArchives);
          const familyData = familySnap.data() as
            | {
                activeMonthKey?: string;
                activeMonthLabel?: string;
                monthlyBudget?: number;
              }
            | undefined;
          if (familyData?.activeMonthKey) {
            setActiveMonthKey(familyData.activeMonthKey);
          }
          if (familyData?.activeMonthLabel) {
            setCurrentMonthLabel(familyData.activeMonthLabel);
          }
          setMonthlyBudget(
            typeof familyData?.monthlyBudget === "number"
              ? familyData.monthlyBudget
              : 0
          );
          setSelectedArchiveId(null);
          setCardKey((prev) => prev + 1);
        } catch {
          rollbackLocalState();
        }
        showToast(
          `بیک اپ کا کلاؤڈ سنک ادھورا رہ گیا — کچھ تبدیلیاں کلاؤڈ میں محفوظ ہو چکی ہیں۔ دوبارہ کوشش کریں یا صفحہ ریفریش کریں۔`
        );
        return;
      }
    }

    logAudit(
      "backup.import",
      restored.monthKey,
      `${restored.entries.length} entries, ${restored.members.length} members`
    );
    showToast(
      restored.skippedEntries > 0
        ? `بیک اپ بحال ہو گیا — ${restored.entries.length} اندراجات، ${restored.members.length} ممبران۔ (${restored.skippedEntries} ناقص/اضافی اندراجات چھوڑ دیے گئے)`
        : `بیک اپ بحال ہو گیا — ${restored.entries.length} اندراجات، ${restored.members.length} ممبران۔`
    );
  };

  const handleDeleteArchive = async (archiveId: string) => {
    if (!isAdminMode) {
      showToast("آپ کو محفوظ ریکارڈ حذف کرنے کی اجازت نہیں ہے۔");
      return;
    }
    if (
      typeof window !== "undefined" &&
      typeof window.confirm === "function" &&
      !window.confirm("کیا آپ واقعی یہ محفوظ ریکارڈ حذف کرنا چاہتے ہیں؟ یہ واپس نہیں آئے گا۔")
    ) {
      return;
    }
    const removeLocalArchive = () => {
      setArchivedMonths((prev) => prev.filter((a) => a.id !== archiveId));
      setSelectedArchiveId((prev) => (prev === archiveId ? null : prev));
    };
    if (user && user.emailVerified) {
      try {
        await deleteDoc(doc(db, "families", user.uid, "archives", archiveId));
        removeLocalArchive();
        showToast("محفوظ ریکارڈ ختم کر دیا گیا۔");
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.DELETE,
          `families/${user.uid}/archives/${archiveId}`
        );
        return;
      }
    } else {
      // Signed-out (local) mode: delete the archive from local state.
      removeLocalArchive();
      showToast("محفوظ ریکارڈ ختم کر دیا گیا۔");
    }
  };

  const openBackupPicker = () => {
    backupFileInputRef.current?.click();
  };

  return {
    backupPreview,
    isBackupPreviewOpen,
    setIsBackupPreviewOpen,
    handleDownloadReport,
    handleDownloadArchivedMonth,
    handleExportJson,
    handleExportCsv,
    handleImportJsonFile,
    handleConfirmBackupImport,
    handleDeleteArchive,
    openBackupPicker,
  };
}
