import type { Dispatch, FormEvent, SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
 * Writes/refreshes the public invite document for a member. Creating it when it
 * is missing keeps a re-enabled member scannable, and updating it in place keeps
 * `createdAt` intact (the rules only accept the original creation time).
 */
async function writeInviteDoc(familyId: string, member: FamilyMember) {
  const payload = {
    inviteCode: member.inviteCode,
    familyId,
    ownerUid: familyId,
    memberId: member.id,
    memberName: member.name,
    permissions: normalizePermissions(member.permissions),
    active: member.active,
    updatedAt: serverTimestamp(),
  };
  const inviteRef = doc(db, "invites", member.inviteCode);
  const existing = await getDoc(inviteRef);
  if (existing.exists()) {
    await updateDoc(inviteRef, payload);
    return;
  }
  await setDoc(inviteRef, { ...payload, createdAt: serverTimestamp() });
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
  const ownerFamilyId = user?.uid || "";

  /**
   * Offline equivalents of writeInviteDoc/grants updates: the queue replays
   * them, so a permission change or a new member made offline still reaches
   * Firestore instead of leaving a stale invite/grant behind.
   */
  const queueInviteSync = (
    operation: "create" | "update" | "delete",
    member: FamilyMember
  ) => {
    if (!ownerFamilyId) return;
    if (operation === "delete") {
      enqueueSync("delete", "invites", member.inviteCode, {
        inviteCode: member.inviteCode,
      });
      return;
    }
    enqueueSync(operation, "invites", member.inviteCode, {
      inviteCode: member.inviteCode,
      familyId: ownerFamilyId,
      ownerUid: ownerFamilyId,
      memberId: member.id,
      memberName: member.name,
      permissions: member.permissions,
      active: member.active,
    });
  };

  const queueGrantSync = (
    memberId: string,
    fields: { permissions?: MemberPermissions; active?: boolean }
  ) => {
    if (!ownerFamilyId) return;
    enqueueSync("update", "grants", memberId, { memberId, ...fields });
  };

  const queueGrantDelete = (memberId: string) => {
    if (!ownerFamilyId) return;
    enqueueSync("delete", "grants", memberId, { memberId });
  };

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
        logAudit("member.add", created.name, created.id);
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
      queueInviteSync("create", created);
      logAudit("member.add", created.name, created.id);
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
        await writeInviteDoc(familyId, {
          ...member,
          permissions: safePerms,
        });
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
      queueInviteSync("update", { ...member, permissions: safePerms });
      queueGrantSync(member.id, { permissions: safePerms });
    }

    logAudit("member.update-permissions", member.name);
    showToast(`${member.name} کے اختیارات اپڈیٹ ہو گئے!`);
  };

  const handleToggleMemberActive = async (member: FamilyMember) => {
    if (!member || member.role === "ایڈمن") return;
    const nextActive = !member.active;

    if (user && user.emailVerified) {
      const familyId = user.uid;
      // Revoking rotates the invite code, so a QR that was already shared can
      // never be replayed: rules only accept a claim for the member's current
      // code, and only while the member is active.
      const nextInviteCode = nextActive
        ? member.inviteCode
        : createInviteCode();
      const rotatedMember: FamilyMember = {
        ...member,
        active: nextActive,
        inviteCode: nextInviteCode,
      };
      try {
        await updateDoc(doc(db, "families", familyId, "members", member.id), {
          active: nextActive,
          inviteCode: nextInviteCode,
        });
        await writeInviteDoc(familyId, rotatedMember);
        if (!nextActive && nextInviteCode !== member.inviteCode) {
          // The dead code is removed; if this fails the rules still reject it
          // because the member is inactive and no longer carries that code.
          await deleteDoc(doc(db, "invites", member.inviteCode)).catch(() => {});
        }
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
        if (selectedQrMember && selectedQrMember.id === member.id) {
          setSelectedQrMember(rotatedMember);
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
      const nextInviteCode = nextActive
        ? member.inviteCode
        : createInviteCode();
      const rotated: FamilyMember = {
        ...member,
        active: nextActive,
        inviteCode: nextInviteCode,
      };
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? rotated : m))
      );
      enqueueSync("update", "members", member.id, {
        active: nextActive,
        inviteCode: nextInviteCode,
      });
      queueInviteSync(nextActive ? "update" : "create", rotated);
      if (!nextActive && nextInviteCode !== member.inviteCode) {
        queueInviteSync("delete", member);
      }
      queueGrantSync(member.id, { active: nextActive });
    }

    logAudit("member.toggle-active", member.name, nextActive ? "فعال" : "معطل");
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
      queueInviteSync("delete", member);
      queueGrantDelete(member.id);
    }

    if (selectedQrMember && selectedQrMember.id === member.id) {
      setSelectedQrMember(null);
    }
    logAudit("member.delete", member.name);
    showToast(`${member.name} کو ختم کر دیا گیا — اب وہ ایپ استعمال نہیں کر سکتا۔`);
  };

  return {
    handleAddFamilyMember,
    handleUpdateMemberPermissions,
    handleToggleMemberActive,
    handleDeleteMember,
  };
}
