import { useRef, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db, OperationType } from "../firebase";
import {
  EntryType,
  LedgerEntry,
  createEntryId,
  detectMemberFromList,
  formatEntryTimestamp,
  formatPKR,
  parseVoiceCommand,
  sanitizeText,
} from "../utils/ledger";
import { rememberSavedEntry } from "../utils/sessionContext";
import { checkForDuplicate } from "../utils/duplicateCheck";
import type { AuditAction } from "../utils/auditLog";
import type { MemberPermissions } from "../utils/ledger";
import type { EntryFormState } from "./useEntryForm";
import type { ActiveMemberSession } from "./useFamilyCloudSync";

type LedgerTab = "jama" | "kharcha" | "baqi";

export interface UseEntryActionsArgs {
  user: FirebaseUser | null;
  targetFamilyId: string;
  entries: LedgerEntry[];
  activePermissions: MemberPermissions;
  activeMemberSession: ActiveMemberSession | null;
  memberOptions: string[];
  form: EntryFormState;
  setEntries: Dispatch<SetStateAction<LedgerEntry[]>>;
  setActiveTab: Dispatch<SetStateAction<LedgerTab | null>>;
  setCardKey: Dispatch<SetStateAction<number>>;
  setIsAddModalOpen: Dispatch<SetStateAction<boolean>>;
  setIsMicOpen: Dispatch<SetStateAction<boolean>>;
  stopVoiceRecording: () => void;
  showToast: (message: string) => void;
  reportFirestoreError: (
    error: unknown,
    operationType: OperationType,
    path: string | null
  ) => void;
  logAudit: (action: AuditAction, target?: string, details?: string) => void;
  enqueueSync: (
    operation: "create" | "update" | "delete",
    collection: string,
    documentId: string,
    payload: unknown
  ) => void;
}

/**
 * Manual entry create / update / delete plus saving a parsed voice entry.
 */
export function useEntryActions({
  user,
  targetFamilyId,
  entries,
  activePermissions,
  activeMemberSession,
  memberOptions,
  form,
  setEntries,
  setActiveTab,
  setCardKey,
  setIsAddModalOpen,
  setIsMicOpen,
  stopVoiceRecording,
  showToast,
  reportFirestoreError,
  logAudit,
  enqueueSync,
}: UseEntryActionsArgs) {
  const {
    editingEntryId,
    setEditingEntryId,
    newType,
    newMember,
    newTitle,
    newAmount,
    newNote,
    clearDraftFields,
  } = form;

  const handleOpenEditEntry = (entry: LedgerEntry) => {
    if (!activePermissions.canEditEntries) {
      showToast("آپ کو اندراج میں ترمیم کی اجازت نہیں ہے۔");
      return;
    }
    form.setEditingEntryId(entry.id);
    form.setNewType(entry.type);
    form.setNewMember(entry.memberName);
    form.setNewTitle(entry.title);
    form.setNewAmount(String(entry.amount));
    form.setNewNote(entry.note || "");
    setIsAddModalOpen(true);
  };

  // A double tap on "محفوظ کریں" (or a slow network) must never create the same
  // entry twice, so one save at a time is enforced here.
  const submitLockRef = useRef(false);

  const handleManualAddOrEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    try {
      await saveManualEntry();
    } finally {
      submitLockRef.current = false;
    }
  };

  const saveManualEntry = async () => {
    const safeTitle = sanitizeText(newTitle, 140);
    const parsedAmount = Number(newAmount);

    if (
      !safeTitle ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      parsedAmount > 100000000
    ) {
      showToast("براہِ کرم تفصیل اور درست رقم درج کریں۔");
      return;
    }

    const safeMember = sanitizeText(newMember, 64) || "دیگر";
    // An empty note stays empty: the user must be able to clear it again.
    const safeNote = sanitizeText(newNote, 240);
    const entryType: EntryType = newType === "jama" ? "jama" : "kharcha";

    if (editingEntryId) {
      if (!activePermissions.canEditEntries) {
        showToast("آپ کو ترمیم کی اجازت نہیں ہے۔");
        return;
      }
      if (user && user.emailVerified && targetFamilyId) {
        try {
          await updateDoc(
            doc(db, "families", targetFamilyId, "entries", editingEntryId),
            {
              type: entryType,
              title: safeTitle,
              amount: Math.round(parsedAmount),
              memberName: safeMember,
              note: safeNote,
            }
          );
          logAudit("entry.update", editingEntryId, safeTitle);
        } catch (error) {
          reportFirestoreError(
            error,
            OperationType.UPDATE,
            `families/${targetFamilyId}/entries/${editingEntryId}`
          );
          return;
        }
      } else {
        setEntries((prev) =>
          prev.map((item) =>
            item.id === editingEntryId
              ? {
                  ...item,
                  type: entryType,
                  title: safeTitle,
                  amount: Math.round(parsedAmount),
                  memberName: safeMember,
                  note: safeNote || undefined,
                }
              : item
          )
        );
        enqueueSync("update", "entries", editingEntryId, {
          type: entryType,
          title: safeTitle,
          amount: Math.round(parsedAmount),
          memberName: safeMember,
          // An empty string must be queued too, otherwise the old note
          // survives in Firestore and reappears after reconnect.
          note: safeNote,
        });
        logAudit("entry.update", editingEntryId, safeTitle);
      }

      form.setEditingEntryId(null);
      setIsAddModalOpen(false);
      clearDraftFields();
      showToast("اندراج میں ترمیم محفوظ ہو گئی!");
      return;
    }

    if (
      (entryType === "jama" && !activePermissions.canAddJama) ||
      (entryType === "kharcha" && !activePermissions.canAddKharcha)
    ) {
      showToast(
        entryType === "jama"
          ? "آپ کو جمع اندراج شامل کرنے کی اجازت نہیں ہے۔"
          : "آپ کو خرچ اندراج شامل کرنے کی اجازت نہیں ہے۔"
      );
      return;
    }

    const entry: LedgerEntry = {
      id: createEntryId(),
      type: entryType,
      title: safeTitle,
      amount: Math.round(parsedAmount),
      memberName: safeMember,
      dateTime: formatEntryTimestamp(new Date()),
      ...(safeNote ? { note: safeNote } : {}),
      createdAtMs: Date.now(),
    };

    if (user && user.emailVerified && targetFamilyId) {
      try {
        await setDoc(doc(db, "families", targetFamilyId, "entries", entry.id), {
          ...entry,
          ownerUid: targetFamilyId,
          createdAt: serverTimestamp(),
        });
        logAudit("entry.create", entry.id, entry.title);
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.CREATE,
          `families/${targetFamilyId}/entries/${entry.id}`
        );
        return;
      }
    } else {
      setEntries((prev) => [entry, ...prev]);
      enqueueSync("create", "entries", entry.id, entry);
      logAudit("entry.create", entry.id, entry.title);
    }

    if (
      (entry.type === "jama" && activePermissions.canViewJama) ||
      (entry.type === "kharcha" && activePermissions.canViewKharcha)
    ) {
      setActiveTab(entry.type);
      setCardKey((prev) => prev + 1);
    }
    setIsAddModalOpen(false);
    clearDraftFields();
    rememberSavedEntry({
      entryId: entry.id,
      entryType: entry.type,
      memberName: entry.memberName,
      title: entry.title,
    });
    const duplicate = checkForDuplicate(
      {
        amount: entry.amount,
        title: entry.title,
        memberName: entry.memberName,
        createdAtMs: entry.createdAtMs,
      },
      entries.map((item) => ({
        id: item.id,
        amount: item.amount,
        title: item.title,
        memberName: item.memberName,
        dateTime: item.dateTime,
        createdAtMs: item.createdAtMs,
      }))
    );
    showToast(
      duplicate.match === "strong"
        ? "اندراج محفوظ ہو گیا — مگر یہ پہلے سے موجود ریکارڈ سے بہت ملتا جلتا ہے، ایک نظر ڈال لیں۔"
        : "نیا اندراج تمام گھر والوں کے لیے اپڈیٹ ہو گیا!"
    );
  };

  const handleDeleteEntry = async (id: string) => {
    if (!activePermissions.canDeleteEntries) {
      showToast("آپ کو اندراج حذف کرنے کی اجازت نہیں ہے۔");
      return;
    }
    if (
      typeof window !== "undefined" &&
      typeof window.confirm === "function" &&
      !window.confirm("کیا آپ واقعی یہ اندراج حذف کرنا چاہتے ہیں؟ یہ واپس نہیں آئے گا۔")
    ) {
      return;
    }
    if (user && user.emailVerified && targetFamilyId) {
      try {
        await deleteDoc(doc(db, "families", targetFamilyId, "entries", id));
        logAudit("entry.delete", id);
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.DELETE,
          `families/${targetFamilyId}/entries/${id}`
        );
        return;
      }
    } else {
      setEntries((prev) => prev.filter((item) => item.id !== id));
      enqueueSync("delete", "entries", id, { id });
      logAudit("entry.delete", id);
    }
    showToast("اندراج کھاتے سے ہٹا دیا گیا۔");
  };

  const processAndSaveVoiceText = async (rawText: string) => {
    if (!activePermissions.canUseVoice) {
      showToast("آپ کو وائس اندراج کی اجازت نہیں ہے۔");
      return;
    }
    const parsed = parseVoiceCommand(rawText);
    if (!parsed) {
      showToast("براہِ کرم پہلے بولیں یا کوئی جملہ درج کریں۔");
      return;
    }

    // رقم نہ سنی گئی ہو تو کوئی اندراج نہیں بنتا (کوئی فرضی 2500 نہیں)۔
    if (!Number.isFinite(parsed.extractedAmount) || parsed.extractedAmount <= 0) {
      showToast("رقم واضح نہیں سنی گئی — براہِ کرم رقم کے ساتھ دوبارہ بولیں۔");
      return;
    }

    if (
      (parsed.detectedType === "jama" && !activePermissions.canAddJama) ||
      (parsed.detectedType === "kharcha" && !activePermissions.canAddKharcha)
    ) {
      showToast(
        parsed.detectedType === "jama"
          ? "آپ کو جمع اندراج شامل کرنے کی اجازت نہیں ہے۔"
          : "آپ کو خرچ اندراج شامل کرنے کی اجازت نہیں ہے۔"
      );
      return;
    }

    // Never bill a specific person who was not named: unknown members fall back
    // to the neutral "دیگر" label instead of the old hardcoded "نبیل" default.
    const spokenMember = detectMemberFromList(rawText, memberOptions);
    const memberDisplay = activeMemberSession
      ? activeMemberSession.memberName
      : spokenMember || parsed.detectedMember || "دیگر";

    const newItem: LedgerEntry = {
      id: createEntryId(),
      type: parsed.detectedType,
      title: parsed.cleanText,
      amount: parsed.extractedAmount,
      memberName: memberDisplay,
      dateTime: formatEntryTimestamp(new Date()),
      note: `${parsed.detectedCategory} • آواز کے ذریعے لائیو شامل کیا گیا`,
      createdAtMs: Date.now(),
    };

    if (user && user.emailVerified && targetFamilyId) {
      try {
        await setDoc(
          doc(db, "families", targetFamilyId, "entries", newItem.id),
          {
            ...newItem,
            ownerUid: targetFamilyId,
            createdAt: serverTimestamp(),
          }
        );
        logAudit("entry.create", newItem.id, "voice");
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.CREATE,
          `families/${targetFamilyId}/entries/${newItem.id}`
        );
        return;
      }
    } else {
      setEntries((prev) => [newItem, ...prev]);
      enqueueSync("create", "entries", newItem.id, newItem);
      logAudit("entry.create", newItem.id, "voice-offline");
    }

    rememberSavedEntry({
      entryId: newItem.id,
      entryType: parsed.detectedType,
      memberName: memberDisplay,
      category: parsed.detectedCategory,
      title: newItem.title,
    });

    if (
      (parsed.detectedType === "jama" && activePermissions.canViewJama) ||
      (parsed.detectedType === "kharcha" && activePermissions.canViewKharcha)
    ) {
      setActiveTab(parsed.detectedType);
      setCardKey((prev) => prev + 1);
    }
    setIsMicOpen(false);
    stopVoiceRecording();
    showToast(
      `${memberDisplay} کی انٹری (${formatPKR(parsed.extractedAmount)}) محفوظ ہو گئی!`
    );
  };

  return {
    handleOpenEditEntry,
    handleManualAddOrEdit,
    handleDeleteEntry,
    processAndSaveVoiceText,
  };
}
