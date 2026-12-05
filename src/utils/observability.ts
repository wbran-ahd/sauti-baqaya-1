// صوتی بقیہ — ایرر مانیٹرنگ اور (اختیاری) سیشن ری پلے
//
// لائیو ایپ میں رن ٹائم خرابیاں محفوظ طریقے سے ریکارڈ ہوتی ہیں تاکہ
// موبائل براؤزر کے مسائل فوراً پکڑے جا سکیں۔ سیشن ری پلے صرف فلیگ
// `sessionReplay` فعال ہونے پر چلتا ہے (ڈیفالٹ آف) اور کسی نیٹ ورک
// کال یا بلڈ کو متاثر نہیں کرتا۔

import { isFeatureEnabled } from "./featureFlags";

const ERROR_LOG_KEY = "sb_error_log_v1";
const MAX_ERRORS = 50;

export interface CapturedError {
  message: string;
  stack?: string;
  context?: string;
  timestamp: number;
  url?: string;
}

export function captureError(
  error: unknown,
  context?: string
): CapturedError | null {
  try {
    const err = error instanceof Error ? error : new Error(String(error));
    const entry: CapturedError = {
      message: err.message || String(error),
      stack: err.stack,
      context,
      timestamp: Date.now(),
      url: typeof window !== "undefined" ? window.location.href : undefined,
    };

    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(ERROR_LOG_KEY);
        const list: CapturedError[] = raw ? JSON.parse(raw) : [];
        const next = [entry, ...list].slice(0, MAX_ERRORS);
        window.localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }

    if (typeof console !== "undefined") {
      console.error("[sauti-baqaya]", context || "error", err);
    }
    return entry;
  } catch {
    return null;
  }
}

export function getErrorLog(): CapturedError[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(ERROR_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CapturedError[]) : [];
  } catch {
    return [];
  }
}

export function clearErrorLog(): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(ERROR_LOG_KEY);
    }
  } catch {
    // ignore
  }
}

let observabilityInstalled = false;

export function initObservability(): void {
  if (observabilityInstalled) return;
  if (typeof window === "undefined") return;
  observabilityInstalled = true;

  try {
    window.addEventListener("error", (event) => {
      try {
        captureError(event.error || event.message, "window.error");
      } catch {
        // ignore
      }
    });
    window.addEventListener("unhandledrejection", (event) => {
      try {
        captureError(event.reason, "unhandledrejection");
      } catch {
        // ignore
      }
    });
  } catch {
    // ignore
  }

  // اختیاری سیشن ری پلے: صرف فلیگ فعال ہونے پر
  if (isFeatureEnabled("sessionReplay")) {
    try {
      initSessionReplay();
    } catch {
      // ignore
    }
  }
}

let replayInstalled = false;

export function initSessionReplay(): void {
  if (replayInstalled) return;
  if (typeof window === "undefined") return;
  if (!isFeatureEnabled("sessionReplay")) return;
  replayInstalled = true;

  try {
    const buffer: Array<{ type: string; ts: number; data: unknown }> = [];
    const flush = () => {
      try {
        window.sessionStorage.setItem(
          "sb_session_replay_v1",
          JSON.stringify(buffer.slice(-100))
        );
      } catch {
        // ignore
      }
    };
    const record = (type: string, data: unknown) => {
      buffer.push({ type, ts: Date.now(), data });
      if (buffer.length > 100) buffer.shift();
    };

    document.addEventListener(
      "click",
      (e) => {
        try {
          const target = e.target as HTMLElement | null;
          record("click", {
            tag: target?.tagName,
            id: target?.id,
            text: (target?.textContent || "").slice(0, 80),
          });
          flush();
        } catch {
          // ignore
        }
      },
      true
    );

    window.addEventListener("popstate", () => {
      try {
        record("navigation", window.location.href);
        flush();
      } catch {
        // ignore
      }
    });
  } catch {
    // ignore
  }
}
