import React, { useEffect } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  getDoc,
  query,
  where,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase";
import {
  OperationType,
  classifyFirestoreError,
} from "../firebase";
import {
  FamilyMember,
  LedgerEntry,
  ArchivedMonth,
  MemberPermissions,
  INITIAL_ENTRIES,
  INITIAL_MEMBERS,
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  normalizePermissions,
  createInviteCode,
  sanitizeText,
  getSystemCurrentMonthInfo,
} from "../utils/ledger";


// Re-defined here to avoid importing the component module.
export interface ActiveMemberSession {
  memberId: string;
  memberName: string;
  inviteCode: string;
  familyId?: string;
  permissions: MemberPermissions;
}

export interface UseFamilyCloudSyncArgs {
  user: FirebaseUser | null;
  activeMemberSession: ActiveMemberSession | null;
  seededUidRef: { current: string | null };
  cloudSyncNonce: number;
  reportFirestoreError: (
    error: unknown,
    operationType: OperationType,
    path: string | null
  ) => void;
  showToast: (message: string) => void;
  setEntries: React.Dispatch<React.SetStateAction<LedgerEntry[]>>;
  setMembers: React.Dispatch<React.SetStateAction<FamilyMember[]>>;
  setArchivedMonths: React.Dispatch<React.SetStateAction<ArchivedMonth[]>>;
  setActiveMonthKey: React.Dispatch<React.SetStateAction<string>>;
  setCurrentMonthLabel: React.Dispatch<React.SetStateAction<string>>;
  setMonthlyBudget: React.Dispatch<React.SetStateAction<number>>;
  setIsCloudFamilyReady: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCloudEntriesReady: React.Dispatch<React.SetStateAction<boolean>>;
  setIsCurrentUserRevoked: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveMemberSession: React.Dispatch<
    React.SetStateAction<ActiveMemberSession | null>
  >;
  setActiveTab: React.Dispatch<
    React.SetStateAction<"jama" | "kharcha" | "baqi" | null>
  >;
  setIsMicOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsAddModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
}


const LEGACY_DEMO_INVITE_CODES = new Set(
  INITIAL_MEMBERS.map((m) => m.inviteCode.toUpperCase())
);

/**
 * Deactivates and then deletes a leaked demo invite.
 */
async function retireLeakedInviteCode(
  code: string,
  notify: (message: string) => void
): Promise<boolean> {
  const inviteRef = doc(db, "invites", code);

  const isRetired = async (): Promise<boolean> => {
    const snap = await getDoc(inviteRef);
    return !snap.exists() || snap.data()?.active !== true;
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await updateDoc(inviteRef, {
        active: false,
        updatedAt: serverTimestamp(),
      });
    } catch (deactivateError) {
      console.warn(`Could not deactivate leaked invite ${code}:`, deactivateError);
      try {
        await deleteDoc(inviteRef);
      } catch (deleteError) {
        console.error(`Could not delete leaked invite ${code}:`, deleteError);
      }
    }

    try {
      if (await isRetired()) {
        try {
          await deleteDoc(inviteRef);
        } catch (deleteError) {
          console.warn(
            `Leaked invite ${code} was deactivated but not deleted:`,
            deleteError
          );
        }
        return true;
      }
    } catch (verifyError) {
      console.warn(`Could not verify leaked invite ${code}:`, verifyError);
    }
  }

  notify(
    "پرانا لیک شدہ انوائٹ کوڈ بند نہیں ہو سکا — اگلی بار لوڈ پر دوبارہ کوشش ہوگی۔"
  );
  return false;
}

export function useFamilyCloudSync(args: UseFamilyCloudSyncArgs): void {
  const {
    user,
    activeMemberSession,
    seededUidRef,
    cloudSyncNonce,
    reportFirestoreError,
    showToast,
    setEntries,
    setMembers,
    setArchivedMonths,
    setActiveMonthKey,
    setCurrentMonthLabel,
    setMonthlyBudget,
    setIsCloudFamilyReady,
    setIsCloudEntriesReady,
    setIsCurrentUserRevoked,
    setActiveMemberSession,
    setActiveTab,
    setIsMicOpen,
    setIsAddModalOpen,
  } = args;

  useEffect(() => {
    if (!user || !user.emailVerified) return;

    const isCrossFamilyMember = Boolean(
      activeMemberSession?.familyId && activeMemberSession.familyId !== user.uid
    );
    const familyId = isCrossFamilyMember
      ? activeMemberSession!.familyId!
      : user.uid;

    let cancelled = false;
    const unsubscribers: Array<() => void> = [];
    const familyDocRef = doc(db, "families", familyId);
    const entriesCol = collection(db, "families", familyId, "entries");
    const membersCol = collection(db, "families", familyId, "members");
    const archivesCol = collection(db, "families", familyId, "archives");
    setIsCloudFamilyReady(false);
    setIsCloudEntriesReady(false);

    const initAndSubscribe = async () => {
      if (!isCrossFamilyMember && seededUidRef.current !== familyId) {
        try {
          const familySnap = await getDoc(familyDocRef);
          if (cancelled) return;
          if (!familySnap.exists()) {
            const sys = getSystemCurrentMonthInfo();
            await setDoc(familyDocRef, {
              ownerUid: familyId,
              activeMonthKey: sys.monthKey,
              activeMonthLabel: sys.label,
              updatedAt: serverTimestamp(),
            });
          }

          const existingEntriesSnap = await getDocs(
            query(entriesCol, where("ownerUid", "==", familyId))
          );
          if (cancelled) return;
          if (existingEntriesSnap.empty) {
            for (const item of INITIAL_ENTRIES) {
              await setDoc(doc(entriesCol, item.id), {
                ...item,
                ownerUid: familyId,
                createdAtMs: Number(item.createdAtMs) || Date.now(),
                createdAt: serverTimestamp(),
              });
            }
          }

          const existingMembersSnap = await getDocs(
            query(membersCol, where("ownerUid", "==", familyId))
          );
          if (cancelled) return;
          if (existingMembersSnap.empty) {
            for (const mem of INITIAL_MEMBERS) {
              const inviteCode =
                mem.role === "ایڈمن" ? mem.inviteCode : createInviteCode();
              await setDoc(doc(membersCol, mem.id), {
                ...mem,
                inviteCode,
                ownerUid: familyId,
                createdAt: serverTimestamp(),
              });
              if (mem.role !== "ایڈمن") {
                await setDoc(doc(db, "invites", inviteCode), {
                  inviteCode,
                  familyId,
                  ownerUid: familyId,
                  memberId: mem.id,
                  memberName: mem.name,
                  permissions: mem.permissions,
                  active: mem.active,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            }
          } else {
            for (const memberSnap of existingMembersSnap.docs) {
              const memberData = memberSnap.data() as Partial<FamilyMember>;
              if (memberData.role === "ایڈمن") continue;
              const legacyCode = String(
                memberData.inviteCode || ""
              ).toUpperCase();
              if (!LEGACY_DEMO_INVITE_CODES.has(legacyCode)) continue;

              const retired = await retireLeakedInviteCode(
                legacyCode,
                showToast
              );
              if (!retired) {
                console.error(
                  `Leaked invite code ${legacyCode} is still redeemable; rotation retried on next load.`
                );
                continue;
              }

              const rotatedCode = createInviteCode();
              try {
                await setDoc(doc(db, "invites", rotatedCode), {
                  inviteCode: rotatedCode,
                  familyId,
                  ownerUid: familyId,
                  memberId: memberSnap.id,
                  memberName: sanitizeText(memberData.name, 64) || "رکن",
                  permissions: normalizePermissions(memberData.permissions),
                  active: memberData.active !== false,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                await updateDoc(doc(membersCol, memberSnap.id), {
                  inviteCode: rotatedCode,
                });
              } catch (error) {
                console.error("Invite code rotation failed:", error);
                showToast(
                  "نیا انوائٹ کوڈ بنانے میں مسئلہ آیا — اگلی بار لوڈ پر دوبارہ کوشش ہوگی۔"
                );
              }
            }
          }

          seededUidRef.current = familyId;
        } catch (error) {
          if (!cancelled) {
            reportFirestoreError(error, OperationType.WRITE, `families/${familyId}`);
          }
          return;
        }
      }

      if (cancelled) return;

      if (isCrossFamilyMember) {
        const grantRef = doc(db, "families", familyId, "grants", user.uid);
        unsubscribers.push(
          onSnapshot(
            grantRef,
            (grantSnap) => {
              if (!grantSnap.exists()) {
                setIsCurrentUserRevoked(true);
                setActiveTab(null);
                setIsMicOpen(false);
                setIsAddModalOpen(false);
                return;
              }
              const gData = grantSnap.data();
              if (!gData || gData.active !== true) {
                setIsCurrentUserRevoked(true);
                setActiveTab(null);
                setIsMicOpen(false);
                setIsAddModalOpen(false);
                return;
              }
              setIsCurrentUserRevoked(false);
              const livePerms = normalizePermissions(gData.permissions);
              setActiveMemberSession((prev) =>
                prev
                  ? {
                      ...prev,
                      memberName: gData.memberName || prev.memberName,
                      permissions: livePerms,
                    }
                  : prev
              );
            },
            () => {
              setIsCurrentUserRevoked(true);
              setActiveTab(null);
            }
          )
        );
      }

      unsubscribers.push(
        onSnapshot(
          familyDocRef,
          (docSnap) => {
            setIsCloudFamilyReady(true);
            if (docSnap.exists()) {
              const data = docSnap.data();
              if (data?.activeMonthKey) setActiveMonthKey(data.activeMonthKey);
              if (data?.activeMonthLabel)
                setCurrentMonthLabel(data.activeMonthLabel);
              if (typeof data?.monthlyBudget === "number") {
                setMonthlyBudget(data.monthlyBudget);
              }
            }
          },
          (error) => {
            if (isCrossFamilyMember) {
              setIsCurrentUserRevoked(true);
              return;
            }
            reportFirestoreError(error, OperationType.GET, `families/${familyId}`);
          }
        )
      );

      unsubscribers.push(
        onSnapshot(
          query(entriesCol, where("ownerUid", "==", familyId)),
          (snapshot) => {
            setIsCloudEntriesReady(true);
            const liveList = snapshot.docs.map(
              (d) => ({ id: d.id, ...d.data() }) as LedgerEntry
            );
            liveList.sort(
              (a, b) =>
                (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0)
            );
            setEntries(liveList);
          },
          (error) => {
            if (isCrossFamilyMember) {
              setIsCurrentUserRevoked(true);
              return;
            }
            reportFirestoreError(
              error,
              OperationType.LIST,
              `families/${familyId}/entries`
            );
          }
        )
      );

      if (!isCrossFamilyMember) {
        unsubscribers.push(
          onSnapshot(
            query(membersCol, where("ownerUid", "==", familyId)),
            (snapshot) => {
              const liveMembers = snapshot.docs.map((d) => {
                const raw = d.data() as FamilyMember;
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
              });
              setMembers(liveMembers);
            },
            (error) => {
              reportFirestoreError(
                error,
                OperationType.LIST,
                `families/${familyId}/members`
              );
            }
          )
        );
      }

      unsubscribers.push(
        onSnapshot(
          query(archivesCol, where("ownerUid", "==", familyId)),
          (snapshot) => {
            const list = snapshot.docs.map(
              (d) => ({ id: d.id, ...d.data() }) as ArchivedMonth
            );
            list.sort(
              (a, b) =>
                (Number(b.archivedAtMs) || 0) - (Number(a.archivedAtMs) || 0)
            );
            setArchivedMonths(list.slice(0, 12));
          },
          (error) => {
            if (!isCrossFamilyMember) {
              reportFirestoreError(
                error,
                OperationType.LIST,
                `families/${familyId}/archives`
              );
            }
          }
        )
      );
    };

    void initAndSubscribe();

    return () => {
      cancelled = true;
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [
    user,
    activeMemberSession?.familyId,
    reportFirestoreError,
    showToast,
    cloudSyncNonce,
  ]);
}