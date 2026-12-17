import { lazy, type ComponentType } from "react";

const RELOAD_KEY = "sb_chunk_reload_v1";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function importWithRetry<T>(
  factory: () => Promise<T>,
  retries = 2,
  delayMs = 400
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await factory();
    } catch (err) {
      if (attempt >= retries) throw err;
      await wait(delayMs * (attempt + 1));
    }
  }
}

function readReloadFlag(): boolean {
  try {
    return window.sessionStorage.getItem(RELOAD_KEY) === "1";
  } catch {
    return true;
  }
}

function writeReloadFlag() {
  try {
    window.sessionStorage.setItem(RELOAD_KEY, "1");
  } catch {
    // ignore
  }
}

/**
 * React.lazy جو chunk لوڈ نہ ہونے پر دوبارہ کوشش کرتا ہے۔ نیا ورژن deploy ہونے کے بعد
 * پرانی ٹیب کے chunk نہ ملیں تو (آن لائن ہونے پر) صفحہ ٹیب میں صرف ایک بار reload ہوتا ہے؛
 * پھر بھی ناکامی ہو تو غلطی ErrorBoundary تک جاتی ہے۔
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await importWithRetry(factory);
    } catch (err) {
      if (typeof window !== "undefined" && window.navigator.onLine && !readReloadFlag()) {
        writeReloadFlag();
        window.location.reload();
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}
