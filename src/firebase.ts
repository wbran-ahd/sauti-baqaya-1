import { initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import * as firestoreSdk from "firebase/firestore";
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
  type Firestore,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";

interface FirebaseWebConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  appId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  firestoreDatabaseId?: string;
  recaptchaSiteKey?: string;
}

function isPlaceholderConfigValue(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/YOUR_/i.test(trimmed)) return true;
  if (/^(your|changeme|replace|placeholder|xxx)/i.test(trimmed)) return true;
  return false;
}

const configRecord = firebaseConfig as FirebaseWebConfig;
const REQUIRED_FIREBASE_CONFIG_KEYS: Array<keyof FirebaseWebConfig> = [
  "apiKey",
  "projectId",
  "appId",
  "authDomain",
];

/** Keys whose values are missing or still placeholder text. */
export const MISSING_FIREBASE_CONFIG_KEYS: string[] =
  REQUIRED_FIREBASE_CONFIG_KEYS.filter((key) =>
    isPlaceholderConfigValue(configRecord[key])
  );

/** True only when every required Firebase web config key has a real value. */
export const IS_FIREBASE_CONFIGURED: boolean =
  MISSING_FIREBASE_CONFIG_KEYS.length === 0;

/** Clear, non-fatal startup diagnostic shown when Firebase is unconfigured. */
export const FIREBASE_CONFIG_DIAGNOSTIC: string = IS_FIREBASE_CONFIGURED
  ? ""
  : `Firebase ترتیب نامکمل ہے (${MISSING_FIREBASE_CONFIG_KEYS.join(
      ", "
    )}) — firebase-applet-config.json میں اصل project keys درج کریں۔ کلاؤڈ سنک بند رہے گا اور ایپ لوکل محفوظ موڈ میں چلے گی۔`;

const app = initializeApp(firebaseConfig);

// App Check attests that requests really come from this app. Without it any
// signed-in account can script Firestore calls, so the client-written invite
// throttle is advisory only. It stays opt-in: a placeholder or missing
// reCAPTCHA key leaves local-only builds exactly as they were.
const recaptchaSiteKey =
  typeof configRecord.recaptchaSiteKey === "string"
    ? configRecord.recaptchaSiteKey
    : "";
if (!isPlaceholderConfigValue(recaptchaSiteKey)) {
  try {
    if (import.meta.env.DEV || import.meta.env.VITE_FIREBASE_EMULATOR === "1") {
      // Registers a debug token instead of talking to reCAPTCHA during local
      // development; harmless on builds that never ship.
      Object.assign(globalThis, { FIREBASE_APPCHECK_DEBUG_TOKEN: true });
    }
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (error) {
    console.warn(
      "Firebase App Check initialization failed; continuing without it.",
      error
    );
  }
}

// خالی (یا غیر موجود) ID کا مطلب ہے پروجیکٹ کا ڈیفالٹ ڈیٹا بیس «(default)»۔
// named database صرف اسی صورت استعمال ہوتا ہے جب config میں ID دیا گیا ہو۔
const databaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || undefined;

function createResilientFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId
    );
  } catch {
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
}

export const db = createResilientFirestore();
export const auth = getAuth(app);

// Local emulator wiring for end-to-end sync tests:
// `npx vite build --mode emulator` (reads VITE_FIREBASE_EMULATOR from .env.emulator).
// Production builds never set the flag, so this block is compiled out.
if (import.meta.env.VITE_FIREBASE_EMULATOR === "1") {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function readErrorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : null;
}

export interface FirestoreErrorClassification {
  /** مکمل تفصیل (لاگ کے لیے) */
  info: FirestoreErrorInfo;
  /** Firebase کا اصل error code، اگر دستیاب ہو */
  code: string | null;
  /** کیا دوبارہ کوشش کرنا مفید ہے؟ */
  retryable: boolean;
  /** صارف کے لیے مختصر اردو پیغام */
  message: string;
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  // Keep auth identifiers out of the console; log only the error shape.
  const safeForConsole = {
    error: errInfo.error,
    operationType: errInfo.operationType,
    path: errInfo.path,
  };
  console.error("Firestore Error: ", JSON.stringify(safeForConsole));
  return errInfo;
}

/**
 * Firestore کی ناکامی کو مہلک کریش کے بجائے قابلِ فہم اردو پیغام میں بدلتا ہے۔
 * نیٹ ورک/آف لائن اور اجازت کی غلطیاں الگ الگ شناخت ہوتی ہیں تاکہ ایپ
 * بند ہونے کے بجائے صرف ایک نوٹس اور دوبارہ کوشش کا راستہ ملے۔
 */
export function classifyFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorClassification {
  const info = logFirestoreError(error, operationType, path);
  const code = readErrorCode(error);
  const text = info.error.toLowerCase();

  if (
    code === "unavailable" ||
    code === "deadline-exceeded" ||
    code === "network-request-failed" ||
    text.includes("offline") ||
    text.includes("network")
  ) {
    return {
      info,
      code,
      retryable: true,
      message:
        "انٹرنیٹ کنکشن نہیں — تبدیلی ابھی محفوظ نہیں ہو سکی۔ کنکشن بحال ہونے پر دوبارہ کوشش کریں۔",
    };
  }

  if (code === "permission-denied") {
    return {
      info,
      code,
      retryable: false,
      message: "آپ کو یہ تبدیلی کرنے کی اجازت نہیں ہے — ایڈمن سے رابطہ کریں۔",
    };
  }

  if (code === "unauthenticated") {
    return {
      info,
      code,
      retryable: true,
      message: "سائن اِن کی مدت ختم ہو گئی — دوبارہ سائن اِن کر کے کوشش کریں۔",
    };
  }

  if (code === "not-found") {
    return {
      info,
      code,
      retryable: true,
      message: "مطلوبہ ریکارڈ نہیں ملا — صفحہ ریفریش کر کے دوبارہ کوشش کریں۔",
    };
  }

  if (code === "resource-exhausted" || code === "quota-exceeded") {
    return {
      info,
      code,
      retryable: true,
      message: "سرور پر عارضی حد پوری ہو گئی — تھوڑی دیر بعد دوبارہ کوشش کریں۔",
    };
  }

  if (
    code === "aborted" ||
    code === "failed-precondition" ||
    code === "already-exists" ||
    code === "cancelled"
  ) {
    return {
      info,
      code,
      retryable: true,
      message: "ریکارڈ میں تبدیلی کا تنازعہ پیدا ہوا — دوبارہ کوشش کریں۔",
    };
  }

  return {
    info,
    code,
    retryable: true,
    message: "ڈیٹا محفوظ کرنے میں مسئلہ پیش آیا — دوبارہ کوشش کریں۔",
  };
}

export async function testConnection(): Promise<void> {
  if (!IS_FIREBASE_CONFIGURED) return;
  // Probing a denied path logged a rule violation on every start. The owner's
  // own family document is always readable by them, so a not-found response
  // still proves the backend is reachable.
  const currentUser = auth.currentUser;
  if (!currentUser) return;
  try {
    await getDocFromServer(doc(db, "families", currentUser.uid));
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes("the client is offline") ||
        error.message.includes("network-request-failed") ||
        error.message.includes("unavailable"))
    ) {
      console.error(
        "Firebase connectivity check failed — check internet and Firebase config."
      );
    }
    // not-found or permission-denied = connectivity is fine; ignore silently.
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

/**
 * Best-effort wipe of the on-device Firestore document cache. A shared phone
 * must not keep the previous account's ledger inside IndexedDB after sign-out.
 * `clearIndexedDbPersistence` requires a terminated client, so the caller
 * reloads the page afterwards to get a fresh client.
 * Returns true when the cache was actually cleared.
 */
export interface CachePurgeResult {
  /** The Firestore client was terminated, so the page must reload. */
  terminated: boolean;
  /** The IndexedDB cache was actually removed. */
  cleared: boolean;
}

export async function purgeLocalFirestoreCache(): Promise<CachePurgeResult> {
  if (!IS_FIREBASE_CONFIGURED) return { terminated: false, cleared: false };
  // Both functions are re-exported by `firebase/firestore` at runtime but are
  // missing from its bundled typings, so they are read through a narrow cast.
  const { terminate, clearIndexedDbPersistence } = firestoreSdk as unknown as {
    terminate: (firestore: Firestore) => Promise<void>;
    clearIndexedDbPersistence: (firestore: Firestore) => Promise<void>;
  };
  if (typeof terminate !== "function") {
    return { terminated: false, cleared: false };
  }
  try {
    await terminate(db);
  } catch {
    return { terminated: false, cleared: false };
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await clearIndexedDbPersistence(db);
      return { terminated: true, cleared: true };
    } catch {
      // Retry once; the client is terminated either way so the caller reloads.
    }
  }
  return { terminated: true, cleared: false };
}
