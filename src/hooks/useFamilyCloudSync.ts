import React, { useEffect } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  onSnapshot,
  getDocs,
  getDoc,
  query,
  where,
  serverTimestamp,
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
  ADMIN_PERMISSIONS,
  DEFAULT_MEMBER_PERMISSIONS,
  normalizePermissions,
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
          // Do not auto-seed the shipped demo ledger (150,000 jama across 5 entries)
          // into a brand-new cloud family anymore. A new family starts with an empty
          // ledger that the local/admin user fills manually.

          const existingMembersSnap = await getDocs(
            query(membersCol, where("ownerUid", "==", familyId))
          );
          if (cancelled) return;
          if (existingMembersSnap.empty) {
            // No auto-seeding of demo members — a new family starts empty.
            // The admin adds members manually via the UI.
          } else {
            // Existing members already present — no legacy rotation needed
            // since hardcoded demo invite codes have been removed.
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
              (d: any) => ({ id: d.id, ...d.data() }) as LedgerEntry
            );
            liveList.sort(
              (a: any, b: any) =>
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
              const liveMembers = snapshot.docs.map((d: any) => {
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
              (d: any) => ({ id: d.id, ...d.data() }) as ArchivedMonth
            );
            list.sort(
              (a: any, b: any) =>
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