import type { Dispatch, FormEvent, SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, OperationType } from "../firebase";
import {
  FamilyMember,
  MemberPermissions,
  createEntryId,
  createInviteCode,
  formatEntryTimestamp,
  normalizePermissions,
  sanitizeText,
} from "../utils/ledger";
import type { AuditAction } from "../utils/auditLog";

export interface UseMemberActionsArgs {
  user: FirebaseUser | null;
  setMembers: Dispatch<SetStateAction<FamilyMember[]>>;
  newMemberName: string;
  setNewMemberName: Dispatch<SetStateAction<string>>;
  newMemberPermissions: MemberPermissions;
  selectedQrMember: FamilyMember | null;
  setSelectedQrMember: Dispatch<SetStateAction<FamilyMember | null>>;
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
 * Family member CRUD: add with an invite QR, change permissions, toggle
 * access and delete the member together with its invite and grant.
 */
export function useMemberActions({
  user,
  setMembers,
  newMemberName,
  setNewMemberName,
  newMemberPermissions,
  selectedQrMember,
  setSelectedQrMember,
  showToast,
  reportFirestoreError,
  logAudit,
  enqueueSync,
}: UseMemberActionsArgs) {
  const handleAddFamilyMember = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeText(newMemberName, 40);
    if (!cleanName) {
      showToast("براہِ کرم ممبر کا نام لکھیں۔");
      return;
    }
    const created: FamilyMember = {
      id: createEntryId(),
      name: cleanName,
      role: "رکن",
      joinedAt: formatEntryTimestamp(new Date()),
      inviteCode: createInviteCode(),
      active: true,
      permissions: normalizePermissions(newMemberPermissions),
    };

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        await setDoc(doc(db, "families", familyId, "members", created.id), {
          ...created,
          ownerUid: familyId,
          createdAt: serverTimestamp(),
        });
        await setDoc(doc(db, "invites", created.inviteCode), {
          inviteCode: created.inviteCode,
          familyId,
          ownerUid: familyId,
          memberId: created.id,
          memberName: created.name,
          permissions: created.permissions,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        logAudit("member.add", created.id, created.name);
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.CREATE,
          `families/${familyId}/members/${created.id}`
        );
        return;
      }
    } else {
      setMembers((prev) => [...prev, created]);
      enqueueSync("create", "members", created.id, created);
      logAudit("member.add", created.id, created.name);
    }

    setNewMemberName("");
    setSelectedQrMember(created);
    showToast(`${cleanName} کے لیے QR کوڈ بن گیا ہے!`);
  };

  const handleUpdateMemberPermissions = async (
    member: FamilyMember,
    perms: MemberPermissions
  ) => {
    if (!member || member.role === "ایڈمن") return;
    const safePerms = normalizePermissions(perms);

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        await updateDoc(doc(db, "families", familyId, "members", member.id), {
          permissions: safePerms,
        });
        await setDoc(
          doc(db, "invites", member.inviteCode),
          {
            inviteCode: member.inviteCode,
            familyId,
            ownerUid: familyId,
            memberId: member.id,
            memberName: member.name,
            permissions: safePerms,
            active: member.active,
            // createdAt کو نہیں چھیڑتے: قواعد پرانی قدر ہی قبول کرتے ہیں۔
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        const grantsSnap = await getDocs(
          query(
            collection(db, "families", familyId, "grants"),
            where("ownerUid", "==", familyId)
          )
        );
        for (const gDoc of grantsSnap.docs) {
          if (gDoc.data()?.memberId === member.id) {
            await updateDoc(gDoc.ref, {
              permissions: safePerms,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `families/${familyId}/members/${member.id}`
        );
        return;
      }
    } else {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, permissions: safePerms } : m
        )
      );
      enqueueSync("update", "members", member.id, { permissions: safePerms });
    }

    logAudit("member.update-permissions", member.id, member.name);
    showToast(`${member.name} کے اختیارات اپڈیٹ ہو گئے!`);
  };

  const handleToggleMemberActive = async (member: FamilyMember) => {
    if (!member || member.role === "ایڈمن") return;
    const nextActive = !member.active;

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        await updateDoc(doc(db, "families", familyId, "members", member.id), {
          active: nextActive,
        });
        await updateDoc(doc(db, "invites", member.inviteCode), {
          active: nextActive,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        const grantsSnap = await getDocs(
          query(
            collection(db, "families", familyId, "grants"),
            where("ownerUid", "==", familyId)
          )
        );
        for (const gDoc of grantsSnap.docs) {
          if (gDoc.data()?.memberId === member.id) {
            await updateDoc(gDoc.ref, {
              active: nextActive,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `families/${familyId}/members/${member.id}`
        );
        return;
      }
    } else {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, active: nextActive } : m
        )
      );
      enqueueSync("update", "members", member.id, { active: nextActive });
    }

    logAudit("member.toggle-active", member.id, `${member.name}:${nextActive}`);
    showToast(
      nextActive
        ? `${member.name} کی رسائی دوبارہ بحال کر دی گئی۔`
        : `${member.name} کے لیے ایپ کی رسائی فوری بند کر دی گئی۔`
    );
  };

  const handleDeleteMember = async (member: FamilyMember) => {
    if (!member || member.role === "ایڈمن") return;
    if (
      typeof window !== "undefined" &&
      typeof window.confirm === "function" &&
      !window.confirm(
        `کیا آپ واقعی ${member.name} کو ہمیشہ کے لیے ختم کرنا چاہتے ہیں؟ یہ واپس نہیں آئے گا۔`
      )
    ) {
      return;
    }

    if (user && user.emailVerified) {
      const familyId = user.uid;
      try {
        const grantsSnap = await getDocs(
          query(
            collection(db, "families", familyId, "grants"),
            where("ownerUid", "==", familyId)
          )
        );
        for (const gDoc of grantsSnap.docs) {
          if (gDoc.data()?.memberId === member.id) {
            await deleteDoc(gDoc.ref);
          }
        }
        await deleteDoc(doc(db, "invites", member.inviteCode)).catch(() => {});
        await deleteDoc(doc(db, "families", familyId, "members", member.id));
      } catch (error) {
        reportFirestoreError(
          error,
          OperationType.DELETE,
          `families/${familyId}/members/${member.id}`
        );
        return;
      }
    } else {
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      enqueueSync("delete", "members", member.id, { id: member.id });
    }

    if (selectedQrMember && selectedQrMember.id === member.id) {
      setSelectedQrMember(null);
    }
    logAudit("member.delete", member.id, member.name);
    showToast(`${member.name} کو ختم کر دیا گیا — اب وہ ایپ استعمال نہیں کر سکتا۔`);
  };

  return {
    handleAddFamilyMember,
    handleUpdateMemberPermissions,
    handleToggleMemberActive,
    handleDeleteMember,
  };
}
