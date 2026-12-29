import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { User as FirebaseUser } from "firebase/auth";
import {
  buildGrantClaim,
  decodeQrPayload,
  normalizePermissions,
} from "../utils/ledger";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { captureError } from "../utils/observability";
import { toInviteRecord } from "../utils/firestoreDocs";
import {
  STORAGE_KEYS,
  readLocalMemberSession,
  readLocalRevoked,
  removeLocalString,
  writeLocalJson,
  writeLocalString,
} from "../utils/localStore";
import type { ActiveMemberSession } from "./useFamilyCloudSync";
import type { FamilyMember, MemberPermissions } from "../utils/ledger";

type LedgerTab = "jama" | "kharcha" | "baqi";

export interface UseMemberSessionArgs {
  user: FirebaseUser | null;
  members: FamilyMember[];
  setActiveTab: Dispatch<SetStateAction<LedgerTab | null>>;
  setIsMicOpen: Dispatch<SetStateAction<boolean>>;
  setIsAddModalOpen: Dispatch<SetStateAction<boolean>>;
  setIsMembersModalOpen: Dispatch<SetStateAction<boolean>>;
  showToast: (message: string) => void;
}

/**
 * QR / invite based member session, its local persistence, revocation and
 * the ?mode=member onboarding URL.
 */
export function useMemberSession({
  user,
  members,
  setActiveTab,
  setIsMicOpen,
  setIsAddModalOpen,
  setIsMembersModalOpen,
  showToast,
}: UseMemberSessionArgs) {
  const [isMemberOnboardingUrl, setIsMemberOnboardingUrl] = useState<boolean>(
    () => {
      if (typeof window === "undefined") return false;
      return new URLSearchParams(window.location.search).get("mode") === "member";
    }
  );
  const [activeMemberSession, setActiveMemberSession] =
    useState<ActiveMemberSession | null>(() => readLocalMemberSession());
  const [isCurrentUserRevoked, setIsCurrentUserRevoked] = useState<boolean>(
    () => readLocalRevoked()
  );

  useEffect(() => {
    if (activeMemberSession) {
      writeLocalJson(STORAGE_KEYS.memberSession, activeMemberSession);
    } else {
      removeLocalString(STORAGE_KEYS.memberSession);
    }
  }, [activeMemberSession]);

  useEffect(() => {
    writeLocalString(STORAGE_KEYS.revoked, isCurrentUserRevoked ? "1" : "0");
  }, [isCurrentUserRevoked]);

  // لوکل موڈ میں بھی ممبر حذف یا معطل ہونے پر فوری طور پر ایپ بند کرنا
  useEffect(() => {
    if (!activeMemberSession || activeMemberSession.familyId) return;
    const matched = members.find(
      (m) =>
        m.id === activeMemberSession.memberId ||
        String(m.inviteCode || "").toUpperCase() ===
          activeMemberSession.inviteCode.toUpperCase()
    );
    if (!matched || !matched.active) {
      setIsCurrentUserRevoked(true);
      setActiveTab(null);
      setIsMicOpen(false);
      setIsAddModalOpen(false);
      setIsMembersModalOpen(false);
      return;
    }
    const nextPerms = normalizePermissions(matched.permissions);
    if (
      JSON.stringify(nextPerms) !==
      JSON.stringify(activeMemberSession.permissions)
    ) {
      setActiveMemberSession((prev) =>
        prev ? { ...prev, permissions: nextPerms, memberName: matched.name } : prev
      );
    }
  }, [members, activeMemberSession]);

  // ممبر لنک کا ?mode=member پیرام ایڈریس بار سے ہٹا دیتا ہے (بغیر ری لوڈ، ڈیزائن میں کوئی تبدیلی نہیں)۔
  // ورنہ جائن یا ایڈمن موڈ میں جانے کے بعد ریفریش پر دوبارہ QR ویلکم اسکرین آ جاتی ہے۔
  const clearMemberModeQueryParam = () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("mode")) return;
    url.searchParams.delete("mode");
    window.history.replaceState(
      {},
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  };

  const handleQrDecoded = async (rawText: string) => {
    const decoded = decodeQrPayload(rawText);
    if (!decoded) {
      showToast("یہ QR کوڈ درست نہیں ہے۔ براہِ کرم اصل QR استعمال کریں۔");
      return;
    }

    // اگر صارف Google سے لاگ ان ہے اور کلاؤڈ دعوت موجود ہے
    if (user && user.emailVerified) {
      try {
        const inviteSnap = await getDoc(doc(db, "invites", decoded.code));
        // Rate limit tracker update karna taake brute-force invite scanning roka ja sake.
        try {
          await setDoc(
            doc(db, "rate_limits", user.uid),
            { lastRequest: serverTimestamp(), updatedAt: serverTimestamp() },
            { merge: true }
          );
        } catch {
          // ignore rate limit write errors
        }
        if (inviteSnap.exists()) {
          const inv = toInviteRecord(inviteSnap.data());
          if (!inv.active) {
            showToast("ایڈمن نے یہ QR کوڈ معطل یا ختم کر دیا ہے۔");
            return;
          }
          const perms = inv.permissions;
          // ایپ اور Firestore rules ٹیسٹ ایک ہی payload بلڈر استعمال کرتے ہیں۔
          const grantClaim =
            inv.familyId && inv.familyId !== user.uid
              ? buildGrantClaim(
                  {
                    familyId: inv.familyId,
                    ownerUid: inv.ownerUid,
                    memberId: inv.memberId,
                    inviteCode: inv.inviteCode,
                    memberName: inv.memberName,
                    permissions: perms,
                  },
                  user.uid
                )
              : null;
          let effectivePermissions = perms;
          if (grantClaim) {
            const grantRef = doc(
              db,
              "families",
              grantClaim.familyId,
              "grants",
              grantClaim.memberUid
            );
            // Re-joining from a new device must not write an existing grant:
            // setDoc would become an update, which only the owner may perform.
            const existingGrant = await getDoc(grantRef);
            if (!existingGrant.exists()) {
              await setDoc(grantRef, {
                ...grantClaim,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              const grantData = existingGrant.data() as Record<string, unknown>;
              if (grantData?.active === true) {
                if (
                  grantData.permissions &&
                  typeof grantData.permissions === "object"
                ) {
                  effectivePermissions = normalizePermissions(
                    grantData.permissions as Partial<MemberPermissions>
                  );
                }
              } else {
                // Deactivated grant: a member may delete their own grant and
                // re-claim it only while the member doc is still active.
                try {
                  await deleteDoc(grantRef);
                  await setDoc(grantRef, {
                    ...grantClaim,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                } catch (refreshError) {
                  captureError(refreshError, "member-session:grant-refresh");
                  setIsCurrentUserRevoked(true);
                  writeLocalString(STORAGE_KEYS.revoked, "1");
                  showToast(
                    "ایڈمن نے آپ کی رسائی بند کر دی ہے۔ دوبارہ رسائی کے لیے ایڈمن سے رابطہ کریں۔"
                  );
                  return;
                }
              }
            }
          }
          setActiveMemberSession({
            memberId: inv.memberId ?? "",
            memberName: inv.memberName ?? "",
            inviteCode: inv.inviteCode,
            familyId: inv.familyId !== user.uid ? inv.familyId : undefined,
            permissions: effectivePermissions,
          });
          setIsCurrentUserRevoked(false);
          setIsMemberOnboardingUrl(false);
          clearMemberModeQueryParam();
          setIsMembersModalOpen(false);
          showToast(`${inv.memberName} کے QR سے ایپ کامیابی سے فعال ہو گئی!`);
          return;
        }
      } catch (error) {
        // Offline / local preview falls back to matching the in-memory list.
        captureError(error, "member-session:invite-join");
      }
    }

    const found = members.find(
      (m) => String(m.inviteCode || "").toUpperCase() === decoded.code
    );

    if (!found) {
      if (decoded.familyId && (!user || !user.emailVerified)) {
        showToast(
          "دوسری ڈیوائس کے کھاتے سے جڑنے کے لیے پہلے Google سنک سے سائن ان کریں۔"
        );
        return;
      }
      showToast("یہ QR کوڈ درست نہیں یا ایڈمن نے ختم کر دیا ہے۔");
      return;
    }

    if (!found.active) {
      showToast("ایڈمن نے آپ کی رسائی معطل کر دی ہے۔ اب آپ یہ ایپ استعمال نہیں کر سکتے۔");
      return;
    }

    const effectivePermissions = normalizePermissions(
      found.permissions || decoded.permissions
    );

    setActiveMemberSession({
      memberId: found.id,
      memberName: found.name,
      inviteCode: found.inviteCode,
      permissions: effectivePermissions,
    });
    setIsCurrentUserRevoked(false);
    setIsMemberOnboardingUrl(false);
    clearMemberModeQueryParam();
    setIsMembersModalOpen(false);
    setActiveTab(null);
    showToast(`${found.name} کے QR کوڈ سے ایپ شروع ہو گئی!`);
  };

  const handleExitMemberSession = () => {
    setActiveMemberSession(null);
    setIsCurrentUserRevoked(false);
    setIsMemberOnboardingUrl(false);
    clearMemberModeQueryParam();
    setActiveTab(null);
    showToast("ایڈمن موڈ بحال ہو گیا۔");
  };

  const handleLeaveFamily = async () => {
    // Leave the family by clearing the active member session
    if (activeMemberSession?.familyId && user && user.emailVerified) {
      // Delete the grant document to immediately cut off access
      try {
        await deleteDoc(doc(db, "families", activeMemberSession.familyId, "grants", user.uid));
      } catch {
        // ignore - session will be cleared anyway
      }
    }
    setActiveMemberSession(null);
    setIsCurrentUserRevoked(false);
    setIsMemberOnboardingUrl(false);
    clearMemberModeQueryParam();
    setActiveTab(null);
    showToast("آپ نے فیملی چھوڑ لی — اب آپ ایپ استعمال نہیں کر سکتے۔");
  };

  // ممبر لنک (?mode=member) پر پھنسے ایڈمن/مالک کے لیے واپسی کا راستہ:
  // صرف کوئری پیرام ہٹاتا ہے، ڈیزائن یا اسکرین کا ڈھانچہ تبدیل نہیں ہوتا۔
  const handleOpenAdminMode = () => {
    clearMemberModeQueryParam();
    setIsMemberOnboardingUrl(false);
    showToast("ایڈمن موڈ کھل گیا۔");
  };

  return {
    isMemberOnboardingUrl,
    activeMemberSession,
    setActiveMemberSession,
    isCurrentUserRevoked,
    setIsCurrentUserRevoked,
    handleQrDecoded,
    handleExitMemberSession,
    handleLeaveFamily,
    handleOpenAdminMode,
  };
}
