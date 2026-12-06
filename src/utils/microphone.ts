// صوتی بقیہ — مائیکروفون / میڈیا اسٹریم تشخیصی مددگار
//
// مقصد: "مائیک کام نہیں کر رہا" جیسی مبہم ناکامی کو اصل وجہ میں بدلنا —
// SpeechRecognition کے خام error کوڈ (not-allowed, service-not-allowed,
// audio-capture, network, no-speech, language-not-supported, aborted) اور
// getUserMedia کے DOMException ناموں (NotAllowedError, NotFoundError,
// NotReadableError, SecurityError) کو اردو پیغام میں map کرنا،
// secure-context / اجازت / ڈیوائس کی جانچ کرنا، اور خرابی کو لاگ کرنا۔
//
// UI کا ڈھانچہ تبدیل نہیں ہوتا: صرف وہی voiceFeedback متن درست ہوتا ہے۔

import { captureError } from "./observability";

export type MicFailureCode =
  | "insecure-context"
  | "unsupported"
  | "permission-denied"
  | "service-blocked"
  | "no-device"
  | "device-busy"
  | "network"
  | "no-speech"
  | "aborted"
  | "language"
  | "unknown";

const MIC_MESSAGES: Record<MicFailureCode, string> = {
  "insecure-context":
    "مائیک صرف محفوظ (HTTPS) کنکشن پر کام کرتا ہے — صفحے کو https:// پر کھول کر دوبارہ کوشش کریں۔",
  unsupported:
    "اس براؤزر میں براہِ راست مائیک سپورٹ دستیاب نہیں — نیچے نمونہ آواز ٹیسٹ کریں یا لکھ کر شامل کریں۔",
  "permission-denied":
    "مائیک کی اجازت بند ہے۔ ایڈریس بار کے لاک/آئیکن پر کلک کر کے مائیک کو Allow کریں، پھر مائیک دوبارہ دبائیں۔",
  "service-blocked":
    "براؤزر یا سسٹم نے آواز کی پہچان بند رکھی ہے — سائٹ کی مائیک اجازت Allow کر کے صفحہ دوبارہ لوڈ کریں۔",
  "no-device":
    "کوئی مائیک ڈیوائس نہیں ملی — مائیک/ہیڈسیٹ جوڑ کر دوبارہ کوشش کریں۔",
  "device-busy":
    "مائیک کسی دوسری ایپ کے استعمال میں ہے — وہ ایپ بند کر کے دوبارہ کوشش کریں۔",
  network:
    "آواز کی پہچان کے لیے انٹرنیٹ درکار ہے — کنکشن چیک کر کے دوبارہ کوشش کریں۔",
  "no-speech": "کچھ سنائی نہیں دیا — مائیک کے قریب بول کر دوبارہ کوشش کریں۔",
  aborted: "سننا روک دیا گیا — دوبارہ مائیک دبائیں۔",
  language:
    "اس براؤزر میں اردو آواز کی پہچان دستیاب نہیں — لکھ کر شامل کریں یا دوسرا براؤزر آزمائیں۔",
  unknown: "آواز واضح سنائی نہیں دی، دوبارہ کوشش کریں یا نمونہ بٹن دبائیں۔",
};

export function micMessage(code: MicFailureCode): string {
  return MIC_MESSAGES[code] || MIC_MESSAGES.unknown;
}

/**
 * Web Speech API صرف secure context میں چلتی ہے۔ localhost بھی مستثنیٰ ہے
 * (براؤزر اُسے potentially trustworthy مانتے ہیں)۔
 */
export function isSecureAudioContext(): boolean {
  if (typeof window === "undefined") return false;
  if (window.isSecureContext) return true;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/** SpeechRecognition کے error کوڈ کو قابلِ عمل وجہ میں بدلتا ہے۔ */
export function mapSpeechRecognitionError(raw?: string): MicFailureCode {
  switch ((raw || "").toLowerCase()) {
    case "not-allowed":
      return "permission-denied";
    case "service-not-allowed":
      return "service-blocked";
    case "audio-capture":
      return "no-device";
    case "network":
      return "network";
    case "no-speech":
      return "no-speech";
    case "aborted":
      return "aborted";
    case "language-not-supported":
    case "bad-grammar":
      return "language";
    default:
      return "unknown";
  }
}

/** getUserMedia کی ناکامی کو وجہ میں بدلتا ہے۔ */
export function mapMediaStreamError(error: unknown): MicFailureCode {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name || "")
      : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "permission-denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "no-device";
    case "NotReadableError":
    case "TrackStartError":
      return "device-busy";
    case "SecurityError":
      return "insecure-context";
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "no-device";
    case "AbortError":
      return "aborted";
    default:
      return "unknown";
  }
}

/** براؤزر میں محفوظ شدہ مائیک اجازت کی موجودہ حالت (اگر API دستیاب ہو)۔ */
export async function readMicrophonePermission(): Promise<
  "granted" | "denied" | "prompt" | "unsupported"
> {
  try {
    if (
      typeof navigator === "undefined" ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== "function"
    ) {
      return "unsupported";
    }
    const status = await navigator.permissions.query({
      name: "microphone" as PermissionName,
    });
    return status.state as "granted" | "denied" | "prompt";
  } catch {
    return "unsupported";
  }
}

/**
 * اصل ڈیوائس تک رسائی جانچتا ہے (اور اگر اجازت نہ دی گئی ہو تو براؤزر کا
 * اجازت نامہ سامنے لاتا ہے)، پھر ٹریکس فوراً بند کر دیتا ہے۔
 * یہ SpeechRecognition کے مبہم کوڈ کی جگہ اصل DOMException وجہ بتاتا ہے۔
 */
export async function probeMicrophoneDevice(): Promise<{
  ok: boolean;
  code?: MicFailureCode;
  detail?: string;
}> {
  if (!isSecureAudioContext()) {
    return { ok: false, code: "insecure-context", detail: "insecure-context" };
  }
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    return { ok: false, code: "unsupported", detail: "no-mediaDevices" };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore
      }
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      code: mapMediaStreamError(error),
      detail:
        error && typeof error === "object" && "name" in error
          ? String((error as { name?: unknown }).name || "")
          : String(error),
    };
  }
}

/** ناکامی کو ایک جگہ سے لاگ کرتا ہے تاکہ کنسول/ایرر لاگ سے وجہ معلوم ہو سکے۔ */
export function logMicFailure(
  stage: string,
  code: string,
  detail?: string
): void {
  try {
    captureError(
      new Error(`mic:${stage}:${code}${detail ? `:${detail}` : ""}`),
      "microphone"
    );
  } catch {
    // observability دستیاب نہ ہو تو خاموش رہیں
  }
}
