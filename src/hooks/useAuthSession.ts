import { useEffect, useRef, useState } from "react";
import { User as FirebaseUser, onAuthStateChanged } from "firebase/auth";
import {
  FIREBASE_CONFIG_DIAGNOSTIC,
  IS_FIREBASE_CONFIGURED,
  auth,
  purgeLocalFirestoreCache,
  signInWithGoogle,
  signOutUser,
} from "../firebase";
import { purgeCloudDerivedLocalState } from "../utils/localStore";
import { readSyncQueueFromStorage } from "../utils/syncQueue";

/**
 * Firebase Auth state plus the Google sign-in / sign-out handlers and the
 * "authorized domain" hint shown when Firebase rejects the host.
 */
export function useAuthSession(
  seededUidRef: { current: string | null },
  showToast: (message: string) => void
) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  // خودکار ماہانہ رول اوور صرف اُس وقت چلے جب Firebase سیشن بحال ہو چکا ہو اور
  // کلاؤڈ مہینہ/اندراجات آ چکے ہوں؛ ورنہ صرف پرانا لوکل مہینہ آرکائیو ہو کر
  // کلاؤڈ کا مہینہ کبھی آگے نہیں بڑھتا۔
  const [isAuthReady, setIsAuthReady] = useState(false);
  // Google سائن اِن کے لیے Firebase میں شامل کرنے والا ہوسٹ (خرابی کی صورت میں)
  const [googleDomainHint, setGoogleDomainHint] = useState("");

  const lastUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (window.sessionStorage.getItem("sb_cache_clear_failed") !== "1") return;
      window.sessionStorage.removeItem("sb_cache_clear_failed");
      showToast(
        "ڈیوائس کا کلاؤڈ کیش صاف نہیں ہو سکا — براؤزر کا ڈیٹا صاف کریں تاکہ پرانا اکاؤنٹ محفوظ نہ رہے۔"
      );
    } catch {
      // ignore storage errors
    }
  }, [showToast]);

  // Firebase Auth listener
  useEffect(() => {
    if (!IS_FIREBASE_CONFIGURED) {
      setIsAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        const previousUid = lastUidRef.current;
        lastUidRef.current = currentUser?.uid ?? null;
        if (previousUid && !currentUser) {
          // Keep the offline sync queue: an expired/revoked session must not
          // discard writes queued while offline. They flush when the same
          // account signs back in; an explicit sign-out still purges fully.
          purgeCloudDerivedLocalState(true);
        } else if (previousUid && currentUser && previousUid !== currentUser.uid) {
          // A different account took over this device: purge everything,
          // including the previous account's queued writes.
          purgeCloudDerivedLocalState();
        }
        setUser(currentUser);
        setIsAuthReady(true);
      },
      (error) => {
        console.warn("Firebase Auth state listener warning:", error);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    if (!IS_FIREBASE_CONFIGURED) {
      showToast(FIREBASE_CONFIG_DIAGNOSTIC);
      return;
    }
    try {
      await signInWithGoogle();
      setGoogleDomainHint("");
      showToast("Google اکاؤنٹ کے ساتھ Cloud Sync فعال ہو گیا!");
    } catch (error: unknown) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: string }).code || "")
          : "";
      if (code === "auth/popup-blocked") {
        showToast("پاپ اپ بلاک ہے — براہِ کرم براؤزر میں پاپ اپ کی اجازت دیں۔");
      } else if (code === "auth/popup-closed-by-user") {
        showToast("Google سائن اِن ونڈو بند کر دی گئی۔");
      } else if (code === "auth/unauthorized-domain") {
        setGoogleDomainHint(
          typeof window !== "undefined" ? window.location.hostname : ""
        );
        showToast("یہ ڈومین Firebase Auth میں مجاز نہیں ہے۔");
      } else {
        showToast("Google لاگ ان مکمل نہیں ہو سکا۔");
      }
    }
  };

  const handleGoogleSignOut = async () => {
    // An explicit sign-out purges the offline queue: warn first when unsynced
    // work would be lost instead of discarding it silently.
    const pendingWrites = readSyncQueueFromStorage().filter(
      (item) => item.status !== "done" && item.status !== "failed"
    ).length;
    if (
      pendingWrites > 0 &&
      typeof window !== "undefined" &&
      typeof window.confirm === "function" &&
      !window.confirm(
        `${pendingWrites} تبدیلیاں ابھی کلاؤڈ میں محفوظ نہیں ہوئیں۔ لاگ آؤٹ کرنے سے یہ ضائع ہو جائیں گی۔ پھر بھی لاگ آؤٹ کریں؟`
      )
    ) {
      return;
    }
    try {
      await signOutUser();
      seededUidRef.current = null;
      lastUidRef.current = null;
      purgeCloudDerivedLocalState();
      // The Firestore cache lives in IndexedDB and survives a localStorage
      // purge. Clearing it needs a terminated client, so reload once cleared.
      const purge = await purgeLocalFirestoreCache();
      if (purge.terminated && typeof window !== "undefined") {
        if (!purge.cleared) {
          try {
            window.sessionStorage.setItem("sb_cache_clear_failed", "1");
          } catch {
            // ignore storage errors
          }
        }
        window.location.reload();
        return;
      }
      showToast("Cloud Sync سے لاگ آؤٹ ہو گئے۔");
    } catch {
      showToast("لاگ آؤٹ کرنے میں مسئلہ آیا۔");
    }
  };

  return {
    user,
    isAuthReady,
    googleDomainHint,
    setGoogleDomainHint,
    handleGoogleSignIn,
    handleGoogleSignOut,
  };
}
