import { useEffect, useState } from "react";
import { User as FirebaseUser, onAuthStateChanged } from "firebase/auth";
import { auth, signInWithGoogle, signOutUser } from "../firebase";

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

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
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
    try {
      await signOutUser();
      seededUidRef.current = null;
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
