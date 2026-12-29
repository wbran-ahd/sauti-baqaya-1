import React, { useCallback, useEffect, useState } from "react";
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
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  type Query,
} from "firebase/firestore";
import { db, IS_FIREBASE_CONFIGURED } from "../firebase";
import {
  OperationType,
  classifyFirestoreError,
} from "../firebase";
import { clearGuestLedgerLocalState } from "../utils/localStore";
import {
  buildGuestMigrationPayloads,
  hasGuestLedgerData,
  readGuestLedgerSnapshot,
} from "../utils/guestMigration";
import {
  FamilyMember,
  LedgerEntry,
  ArchivedMonth,
  MAX_ARCHIVED_MONTHS,
  MemberPermissions,
  normalizePermissions,
  getSystemCurrentMonthInfo,
} from "../utils/ledger";
import {
  SyncHistoryEvent,
  SyncOperationType,
  appendSyncHistory,
} from "../utils/syncQueue";
import { isMissingIndexError } from "../utils/firestoreErrors";
import {
  toArchivedMonth,
  toFamilyMember,
  toLedgerEntry,
} from "../utils/firestoreDocs";

/** سنک ٹائم لائن کی سخت حد — میموری میں بھی اور نظر آنے والی فہرست میں بھی۔ */
const MAX_SYNC_HISTORY = 50;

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

export interface FamilyCloudSyncState {
  /** Bounded timeline shown in the sync modal; newest first, at most MAX_SYNC_HISTORY rows. */
  syncHistory: SyncHistoryEvent[];
  lastSyncAt: number | null;
}

export function useFamilyCloudSync(
  args: UseFamilyCloudSyncArgs
): FamilyCloudSyncState {
  // State رکھا جاتا ہے (اسٹوریج میں نہیں) تاکہ ٹائم لائن ہر سیشن تازہ رہے اور
  // کبھی بے قابو نہ بڑھے۔ ایک ہی id کا واقعہ نئے وقت کے ساتھ اوپر آ جاتا ہے۔
  const [syncHistory, setSyncHistory] = useState<SyncHistoryEvent[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  const recordSyncEvent = useCallback(
    (collection: string, id: string, operation: SyncOperationType = "update") => {
      setSyncHistory((prev) =>
        appendSyncHistory(
          prev,
          { id, collection, operation, at: Date.now() },
          MAX_SYNC_HISTORY
        )
      );
    },
    []
  );

  const recordSyncSuccess = useCallback(
    (collection: string) => {
      recordSyncEvent(collection, `sync-${collection}`);
      setLastSyncAt(Date.now());
    },
    [recordSyncEvent]
  );

  // نیٹ ورک کی حالت کی تبدیلی — آف لائن تبدیلیاں قطار میں رہتی ہیں،
  // اس لیے ٹائم لائن یہ بھی دکھاتی ہے کہ کنکشن کب ٹوٹا اور کب لوٹا۔
  useEffect(() => {
    const markOffline = () => recordSyncEvent("network", "sync-offline");
    const markOnline = () => recordSyncEvent("network", "sync-online");
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      markOffline();
    } else {
      markOnline();
    }
    window.addEventListener("offline", markOffline);
    window.addEventListener("online", markOnline);
    return () => {
      window.removeEventListener("offline", markOffline);
      window.removeEventListener("online", markOnline);
    };
  }, [recordSyncEvent]);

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
    if (!IS_FIREBASE_CONFIGURED) return;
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
    recordSyncEvent("families", "sync-start");

    // مہمان کھاتے کو کلاؤڈ میں اتارتا ہے (ایک ہی بار)۔
    const uploadGuestLedger = async (
      guest: ReturnType<typeof readGuestLedgerSnapshot>
    ) => {
      const payloads = buildGuestMigrationPayloads(familyId, guest);

      // The parent family document must be created in its own write BEFORE the
      // batched subcollection upload. Firestore evaluates rules against the
      // pre-batch state, so batching families/{id} together with its
      // members/invites/entries/archives would leave the parent "missing" and
      // make isParentFamilyOwner(...) reject the entire batch — which is why a
      // first sign-in with guest data could never sync.
      // merge: the family document may already exist (empty cloud + guest
      // ledger); a plain setDoc there silently deleted its monthly budget.
      await setDoc(
        familyDocRef,
        {
          ownerUid: familyId,
          activeMonthKey: payloads.family.activeMonthKey,
          activeMonthLabel: payloads.family.activeMonthLabel,
          ...(payloads.family.monthlyBudget > 0
            ? { monthlyBudget: payloads.family.monthlyBudget }
            : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (cancelled) return;

      // Per-collection rule timestamps are required (no extra fields allowed).
      const writes: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [
        ...payloads.members.map((item) => ({
          ref: doc(membersCol, item.id),
          data: { ...item.data, createdAt: serverTimestamp() },
        })),
        ...payloads.invites.map((item) => ({
          ref: doc(db, "invites", item.id),
          data: {
            ...item.data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        })),
        ...payloads.archives.map((item) => ({
          ref: doc(archivesCol, item.id),
          data: { ...item.data, createdAt: serverTimestamp() },
        })),
        ...payloads.entries.map((item) => ({
          ref: doc(entriesCol, item.id),
          data: { ...item.data, createdAt: serverTimestamp() },
        })),
      ];

      const batchSize = 400;
      for (let index = 0; index < writes.length; index += batchSize) {
        const batch = writeBatch(db);
        for (const write of writes.slice(index, index + batchSize)) {
          batch.set(write.ref, write.data);
        }
        await batch.commit();
        if (cancelled) return;
      }
    };

    const initAndSubscribe = async () => {
      if (!isCrossFamilyMember && seededUidRef.current !== familyId) {
        try {
          const familySnap = await getDoc(familyDocRef);
          if (cancelled) return;

          const guest = readGuestLedgerSnapshot();

          // The account document must exist before anything else touches this
          // family: every subcollection rule resolves the parent through get(),
          // so a subcollection query on a family without its document is
          // rejected and the whole first-run initialisation used to be skipped.
          if (!familySnap.exists()) {
            if (hasGuestLedgerData(guest)) {
              await uploadGuestLedger(guest);
              if (cancelled) return;
              clearGuestLedgerLocalState();
              showToast(
                `آپ کا مقامی کھاتہ کلاؤڈ اکاؤنٹ میں منتقل ہو گیا — ${guest.entries.length} اندراجات، ${guest.members.length} ممبران۔`
              );
            } else {
              const sys = getSystemCurrentMonthInfo();
              await setDoc(familyDocRef, {
                ownerUid: familyId,
                activeMonthKey: sys.monthKey,
                activeMonthLabel: sys.label,
                updatedAt: serverTimestamp(),
              });
            }
            seededUidRef.current = familyId;
          } else {
            const [existingEntriesSnap, existingMembersSnap, existingArchivesSnap] =
              await Promise.all([
                getDocs(query(entriesCol, where("ownerUid", "==", familyId))),
                getDocs(query(membersCol, where("ownerUid", "==", familyId))),
                getDocs(query(archivesCol, where("ownerUid", "==", familyId))),
              ]);
            if (cancelled) return;

            const cloudIsEmpty =
              existingEntriesSnap.empty &&
              existingMembersSnap.empty &&
              existingArchivesSnap.empty;

            // No demo seeding: a brand-new family starts empty and is filled by
            // the user, except for a guest ledger that is moved up once.
            if (cloudIsEmpty && hasGuestLedgerData(guest)) {
              await uploadGuestLedger(guest);
              if (cancelled) return;
              clearGuestLedgerLocalState();
              showToast(
                `آپ کا مقامی کھاتہ کلاؤڈ اکاؤنٹ میں منتقل ہو گیا — ${guest.entries.length} اندراجات، ${guest.members.length} ممبران۔`
              );
            } else if (hasGuestLedgerData(guest)) {
              showToast(
                "اس کلاؤڈ اکاؤنٹ میں پہلے سے ڈیٹا موجود ہے، اس لیے مقامی کھاتہ خودکار منتقل نہیں کیا گیا۔ JSON بیک اپ لے کر بحال کر سکتے ہیں۔"
              );
            }

            seededUidRef.current = familyId;
          }
        } catch (error) {
          if (!cancelled) {
            reportFirestoreError(error, OperationType.WRITE, `families/${familyId}`);
          }
          // Do not abort subscription setup on an initial getDoc failure:
          // listeners must still attach and can recover when connectivity returns.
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
            recordSyncSuccess("families");
            if (docSnap.exists()) {
              const data = docSnap.data();
              if (data?.activeMonthKey) setActiveMonthKey(data.activeMonthKey);
              if (data?.activeMonthLabel)
                setCurrentMonthLabel(data.activeMonthLabel);
              // Missing budget on the family doc is an explicit 0, never a
              // stale value left over from another account or local mode.
              setMonthlyBudget(
                typeof data?.monthlyBudget === "number" ? data.monthlyBudget : 0
              );
            } else {
              setMonthlyBudget(0);
            }
          },
          (error) => {
            if (isCrossFamilyMember) {
              setIsCurrentUserRevoked(true);
              return;
            }
            recordSyncEvent("families", "sync-error");
            reportFirestoreError(error, OperationType.GET, `families/${familyId}`);
          }
        )
      );

      const sortEntries = (list: LedgerEntry[]) => {
        list.sort(
          (a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0)
        );
        return list;
      };

      if (isCrossFamilyMember) {
        // Rules enforce view permission per entry type, and Firestore list
        // rules only see fields constrained by the query. So subscribe only to
        // the entry types this grant is allowed to view, one query per type.
        const allowedTypes: Array<"jama" | "kharcha"> = [];
        if (activeMemberSession?.permissions?.canViewJama === true) {
          allowedTypes.push("jama");
        }
        if (activeMemberSession?.permissions?.canViewKharcha === true) {
          allowedTypes.push("kharcha");
        }
        const entriesByType: Partial<
          Record<"jama" | "kharcha", LedgerEntry[]>
        > = {};
        const publishEntries = () => {
          const merged = [
            ...(entriesByType.jama || []),
            ...(entriesByType.kharcha || []),
          ];
          setEntries(sortEntries(merged));
          setIsCloudEntriesReady(true);
          recordSyncSuccess("entries");
        };
        if (allowedTypes.length === 0) {
          setEntries([]);
          setIsCloudEntriesReady(true);
        }
        for (const entryType of allowedTypes) {
          unsubscribers.push(
            onSnapshot(
              query(
                entriesCol,
                where("ownerUid", "==", familyId),
                where("type", "==", entryType)
              ),
              (snapshot) => {
                entriesByType[entryType] = snapshot.docs.map((d) =>
                  toLedgerEntry(d.id, d.data())
                );
                publishEntries();
              },
              () => {
                setIsCurrentUserRevoked(true);
              }
            )
          );
        }
      } else {
        unsubscribers.push(
          onSnapshot(
            query(entriesCol, where("ownerUid", "==", familyId)),
            (snapshot) => {
              setIsCloudEntriesReady(true);
              recordSyncSuccess("entries");
              const liveList = snapshot.docs.map((d) =>
                toLedgerEntry(d.id, d.data())
              );
              setEntries(sortEntries(liveList));
            },
            (error) => {
              reportFirestoreError(
                error,
                OperationType.LIST,
                `families/${familyId}/entries`
              );
            }
          )
        );
      }

      if (!isCrossFamilyMember) {
        unsubscribers.push(
          onSnapshot(
            query(membersCol, where("ownerUid", "==", familyId)),
            (snapshot) => {
              const liveMembers = snapshot.docs.map((d) =>
                toFamilyMember(d.id, d.data())
              );
              setMembers(liveMembers);
              recordSyncSuccess("members");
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

      // firestore.rules requires BOTH raw view permissions to read archives
      // (an archive embeds jama and kharcha entries). Matching that condition
      // here avoids a guaranteed permission-denied listener for members who
      // hold only one of the two view permissions.
      const canReadArchives =
        !isCrossFamilyMember ||
        (activeMemberSession?.permissions?.canViewJama === true &&
          activeMemberSession?.permissions?.canViewKharcha === true);
      if (canReadArchives) {
        // Each archive document embeds every entry of its month, so an
        // unbounded listener re-downloaded the family's complete history on
        // every app open. Only the newest months the UI can show are needed.
        const limitedArchivesQuery = query(
          archivesCol,
          where("ownerUid", "==", familyId),
          orderBy("archivedAtMs", "desc"),
          limit(MAX_ARCHIVED_MONTHS)
        );
        const unlimitedArchivesQuery = query(
          archivesCol,
          where("ownerUid", "==", familyId)
        );
        let usedUnlimitedFallback = false;

        const publishArchives = (
          docs: ReadonlyArray<{ id: string; data: () => unknown }>
        ) => {
          const list = docs.map((d) => toArchivedMonth(d.id, d.data()));
          list.sort(
            (a, b) =>
              (Number(b.archivedAtMs) || 0) - (Number(a.archivedAtMs) || 0)
          );
          setArchivedMonths(list.slice(0, MAX_ARCHIVED_MONTHS));
          recordSyncSuccess("archives");
        };

        const subscribeArchives = (archivesQuery: Query): (() => void) =>
          onSnapshot(
            archivesQuery,
            (snapshot) => publishArchives(snapshot.docs),
            (error) => {
              // A freshly deployed composite index can still be building; fall
              // back to the old unbounded read instead of dropping archives.
              if (!usedUnlimitedFallback && isMissingIndexError(error)) {
                usedUnlimitedFallback = true;
                unsubscribers.push(subscribeArchives(unlimitedArchivesQuery));
                return;
              }
              if (!isCrossFamilyMember) {
                reportFirestoreError(
                  error,
                  OperationType.LIST,
                  `families/${familyId}/archives`
                );
              }
            }
          );

        unsubscribers.push(subscribeArchives(limitedArchivesQuery));
      } else {
        setArchivedMonths([]);
      }
    };

    void initAndSubscribe();

    return () => {
      cancelled = true;
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [
    user,
    activeMemberSession?.familyId,
    activeMemberSession?.permissions?.canViewJama,
    activeMemberSession?.permissions?.canViewKharcha,
    reportFirestoreError,
    showToast,
    cloudSyncNonce,
    recordSyncEvent,
    recordSyncSuccess,
  ]);

  return { syncHistory, lastSyncAt };
}