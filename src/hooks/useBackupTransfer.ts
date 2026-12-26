import { useState } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type {
  DocumentData,
  DocumentReference,
  Query,
  QueryDocumentSnapshot,
  QuerySnapshot,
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
import {
  MAX_BACKUP_FILE_BYTES,
  chunkWrites,
  entryUpdateFields,
  memberUpdateFields,
  parseLedgerBackup,
  planLedgerRestore,
  previewLedgerBackup,
  upsertById,
} from "../utils/backup";
import { clearSessionContext } from "../utils/sessionContext";
import { downloadTextFile } from "../utils/fileDownload";
import type { AuditAction } from "../utils/auditLog";

export interface UseBackupTransferArgs {
  user: FirebaseUser | null;
  familyId: string;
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
  familyId,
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

  // Read EVERY archived month from Firestore with a bounded, paginated query so
  // a backup is never limited to the newest MAX_ARCHIVED_MONTHS the UI keeps.
  // Equality on ownerUid + implicit __name__ ordering needs no composite index.
  const collectAllArchives = async (): Promise<{
    archives: ArchivedMonth[];
    usedCloud: boolean;
  }> => {
    if (!familyId) {
      return { archives: archivedMonths, usedCloud: false };
    }
    const archivesCol = collection(db, "families", familyId, "archives");
    const pageSize = 300;
    const collected: ArchivedMonth[] = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
    // Safety bound: 200 pages * 300 = 60k archives, far beyond any real use.
    for (let page = 0; page < 200; page += 1) {
      const q: Query<DocumentData> = cursor
        ? query(
            archivesCol,
            where("ownerUid", "==", familyId),
            limit(pageSize),
            startAfter(cursor)
          )
        : query(archivesCol, where("ownerUid", "==", familyId), limit(pageSize));
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      snap.forEach((d: QueryDocumentSnapshot<DocumentData>) =>
        collected.push({ id: d.id, ...d.data() } as ArchivedMonth)
      );
      if (snap.size < pageSize) break;
      cursor = snap.docs[snap.size - 1];
    }
    // Union with the in-memory snapshot so a month that just streamed in (or a
    // local-only install) is never dropped from the export.
    const byId = new Map<string, ArchivedMonth>();
    for (const archive of collected) byId.set(archive.id, archive);
    for (const archive of archivedMonths) {
      if (!byId.has(archive.id)) byId.set(archive.id, archive);
    }
    return { archives: [...byId.values()], usedCloud: collected.length > 0 };
  };

  const handleExportJson = async () => {
    if (!activePermissions.canDownloadReport) {
      showToast("آپ کو ڈیٹا Export کرنے کی اجازت نہیں ہے۔");
      return;
    }
    try {
      let fullArchives = archivedMonths;
      let usedCloud = false;
      try {
        const collected = await collectAllArchives();
        fullArchives = collected.archives;
        usedCloud = collected.usedCloud;
      } catch {
        // Offline / insufficient permission: fall back to the in-memory snapshot.
      }
      const jsonData = buildLedgerBackupJson(
        activeMonthKey,
        currentMonthLabel,
        monthlyBudget,
        entries,
        members,
        fullArchives
      );
      const timestamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        jsonData,
        `Sauti-Baqaya-Backup-${timestamp}.json`,
        "application/json;charset=utf-8"
      );
      const bytes = new TextEncoder().encode(jsonData).length;
      if (bytes > MAX_BACKUP_FILE_BYTES) {
        const mb = (bytes / (1024 * 1024)).toFixed(1);
        showToast(
          `بیک اپ ${mb} MB ہے (حد 5 MB) — اتنی بڑی فائل بحال (restore) نہیں ہو سکتی۔ حصوں میں تقسیم کریں یا پرانے مہینے الگ کریں۔`
        );
      } else {
        showToast(
          usedCloud
            ? "مکمل ڈیٹا (تمام محفوظ مہینوں سمیت) کا JSON بیک اپ ڈاؤن لوڈ ہو گیا!"
            : "مکمل ڈیٹا کا JSON بیک اپ ڈاؤن لوڈ ہو گیا!"
        );
      }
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
      members.map((m) => m.id),
      archivedMonths.map((a) => a.id)
    );
    setBackupPreview(preview);
    setBackupPreviewRawText(rawText);
    if (!preview.ok) {
      showToast(preview.error || "بیک اپ پریویو ناکام");
      return;
    }
    setIsBackupPreviewOpen(true);
  };

  const handleConfirmBackupImport = async (deleteExtras = false) => {
    setIsBackupPreviewOpen(false);
    await performBackupImport(backupPreviewRawText, deleteExtras);
  };

  // Non-destructive JSON restore. Existing documents are upserted (only the
  // fields the rules allow to change), archives are never rewritten, and cloud
  // documents missing from the backup stay untouched unless the user explicitly
  // opts in to deleting them — the counts are shown in the preview first.
  const performBackupImport = async (rawText: string, deleteExtras = false) => {
    const parsed = parseLedgerBackup(rawText);
    if (!parsed.ok) {
      showToast(parsed.error);
      return;
    }
    const restored = parsed.data;
    // Snapshot the current local state so a failed cloud import can roll back.
    const previousState = {
      entries,
      members,
      archivedMonths,
      activeMonthKey,
      currentMonthLabel,
      monthlyBudget,
      selectedArchiveId,
    };
    const plan = planLedgerRestore(restored, {
      entryIds: previousState.entries.map((entry) => entry.id),
      memberIds: previousState.members.map((member) => member.id),
      archiveIds: previousState.archivedMonths.map((archive) => archive.id),
    });
    const deleted = { entries: 0, members: 0, archives: 0 };
    let conflictedInvites = 0;
    let archiveSkips = plan.archiveSkips.length;
    let archiveCreatesCount = plan.archiveCreates.length;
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

    setEntries((prev) => upsertById(prev, restored.entries, deleteExtras));
    clearSessionContext();
    setMembers((prev) => upsertById(prev, restored.members, deleteExtras));
    setArchivedMonths((prev) =>
      upsertById(prev, restored.archivedMonths, deleteExtras).slice(
        0,
        MAX_ARCHIVED_MONTHS
      )
    );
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

        // Entries: create the missing ones; for existing documents only send the
        // editable fields, so createdAt/dateTime/createdAtMs stay immutable.
        for (const chunk of chunkWrites(plan.entryCreates)) {
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.set(doc(db, "families", familyId, "entries", item.id), {
              ...item,
              ownerUid: familyId,
              createdAt: serverTimestamp(),
            });
          }
          await batch.commit();
          cloudWritesCommitted = true;
        }
        for (const chunk of chunkWrites(plan.entryUpdates)) {
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.update(
              doc(db, "families", familyId, "entries", item.id),
              entryUpdateFields(item)
            );
          }
          await batch.commit();
          cloudWritesCommitted = true;
        }

        // Members: same split — creates carry createdAt, updates touch only the
        // four fields the rules allow.
        for (const chunk of chunkWrites(plan.memberCreates)) {
          const memberBatch = writeBatch(db);
          for (const member of chunk) {
            memberBatch.set(doc(db, "families", familyId, "members", member.id), {
              ...member,
              ownerUid: familyId,
              createdAt: serverTimestamp(),
            });
          }
          await memberBatch.commit();
          cloudWritesCommitted = true;
        }
        for (const chunk of chunkWrites(plan.memberUpdates)) {
          const memberBatch = writeBatch(db);
          for (const member of chunk) {
            memberBatch.update(
              doc(db, "families", familyId, "members", member.id),
              memberUpdateFields(member)
            );
          }
          await memberBatch.commit();
          cloudWritesCommitted = true;
        }

        // Archives are immutable: an existing archive document is never rewritten.
        // The live snapshot only keeps the newest MAX_ARCHIVED_MONTHS, so read the
        // real id set first — re-creating an older archive would hit
        // `allow update: if false` and fail the whole batch.
        const cloudArchiveIds = new Set(
          previousState.archivedMonths.map((archive) => archive.id)
        );
        try {
          const archivesSnap = await getDocs(
            collection(db, "families", familyId, "archives")
          );
          archivesSnap.forEach((archiveDoc) => cloudArchiveIds.add(archiveDoc.id));
        } catch {
          // Offline/denied: fall back to the ids the live snapshot already gave us.
        }
        const archiveCreates = restored.archivedMonths.filter(
          (archive) => !cloudArchiveIds.has(archive.id)
        );
        archiveSkips = restored.archivedMonths.length - archiveCreates.length;
        archiveCreatesCount = archiveCreates.length;
        for (const chunk of chunkWrites(archiveCreates)) {
          const archiveBatch = writeBatch(db);
          for (const archiveRecord of chunk) {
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

        // Invites: a restored member must be scannable again. A code that already
        // belongs to a different member/family is never hijacked.
        const inviteMembers = [...plan.memberCreates, ...plan.memberUpdates];
        if (inviteMembers.length > 0) {
          const inviteBatch = writeBatch(db);
          const seenCodes = new Set<string>();
          let inviteOps = 0;
          for (const member of inviteMembers) {
            if (seenCodes.has(member.inviteCode)) {
              conflictedInvites += 1;
              continue;
            }
            seenCodes.add(member.inviteCode);
            const inviteRef = doc(db, "invites", member.inviteCode);
            const inviteSnap = await getDoc(inviteRef);
            const existingInvite = inviteSnap.exists() ? inviteSnap.data() : null;
            if (
              existingInvite &&
              (existingInvite.ownerUid !== familyId ||
                existingInvite.memberId !== member.id)
            ) {
              conflictedInvites += 1;
              continue;
            }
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
            if (existingInvite) {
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

        // Deletions happen only on an explicit opt-in, with the counts the user
        // already saw in the preview.
        if (deleteExtras) {
          for (const chunk of chunkWrites(plan.extras.entries)) {
            const batch = writeBatch(db);
            for (const id of chunk) {
              batch.delete(doc(db, "families", familyId, "entries", id));
            }
            await batch.commit();
          }
          deleted.entries = plan.extras.entries.length;

          if (plan.extras.members.length > 0) {
            const staleMemberIds = new Set(plan.extras.members);
            const grantsSnap = await getDocs(
              query(
                collection(db, "families", familyId, "grants"),
                where("ownerUid", "==", familyId)
              )
            );
            // Grants, members and their invites go through the same chunked
            // writer so a large clean-up can never exceed one batch.
            const memberDocRefs: DocumentReference[] = [];
            for (const grantDoc of grantsSnap.docs) {
              if (staleMemberIds.has(String(grantDoc.data()?.memberId))) {
                memberDocRefs.push(grantDoc.ref);
              }
            }
            for (const memberId of plan.extras.members) {
              const member = previousState.members.find((m) => m.id === memberId);
              memberDocRefs.push(
                doc(db, "families", familyId, "members", memberId)
              );
              if (member?.inviteCode) {
                memberDocRefs.push(doc(db, "invites", member.inviteCode));
              }
            }
            for (const chunk of chunkWrites(memberDocRefs)) {
              const batch = writeBatch(db);
              for (const ref of chunk) batch.delete(ref);
              await batch.commit();
            }
            deleted.members = plan.extras.members.length;
          }

          for (const chunk of chunkWrites(plan.extras.archives)) {
            const batch = writeBatch(db);
            for (const id of chunk) {
              batch.delete(doc(db, "families", familyId, "archives", id));
            }
            await batch.commit();
          }
          deleted.archives = plan.extras.archives.length;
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
        // Local-only mode can never show this: `useAuthSession` returns no user while
        // IS_FIREBASE_CONFIGURED is false, and this toast sits inside the verified-user guard.
        showToast(
          `بیک اپ کا کلاؤڈ سنک ادھورا رہ گیا — کچھ تبدیلیاں کلاؤڈ میں محفوظ ہو چکی ہیں۔ دوبارہ کوشش کریں یا صفحہ ریفریش کریں۔`
        );
        return;
      }
    }

    const auditParts = [
      `${plan.entryCreates.length} new / ${plan.entryUpdates.length} updated entries`,
      `${plan.memberCreates.length} new / ${plan.memberUpdates.length} updated members`,
      `${archiveCreatesCount} new archives`,
    ];
    if (archiveSkips > 0) {
      auditParts.push(`${archiveSkips} archives kept`);
    }
    if (conflictedInvites > 0) {
      auditParts.push(`${conflictedInvites} invite conflicts skipped`);
    }
    if (deleteExtras) {
      auditParts.push(
        `deleted extras ${deleted.entries}e/${deleted.members}m/${deleted.archives}a`
      );
    }
    logAudit("backup.import", restored.monthKey, auditParts.join(", "));

    const keptNote =
      archiveSkips > 0
        ? ` (${archiveSkips} پہلے سے محفوظ مہینے برقرار رکھے گئے)`
        : "";
    const deletedNote = deleteExtras
      ? ` — ${deleted.entries} اندراجات، ${deleted.members} ممبران اور ${deleted.archives} آرکائیوز حذف کیے گئے`
      : "";
    showToast(
      `بیک اپ بحال ہو گیا — ${restored.entries.length} اندراجات (${plan.entryCreates.length} نئے، ${plan.entryUpdates.length} اپ ڈیٹ) اور ${restored.members.length} ممبران${keptNote}${deletedNote}` +
        (restored.skippedEntries > 0
          ? ` (${restored.skippedEntries} ناقص اندراجات چھوڑ دیے گئے)`
          : "")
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
