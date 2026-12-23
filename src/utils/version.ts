// Injected by vite's `define` from package.json; node-based unit tests run
// without it, hence the guard.
declare const __APP_VERSION__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === "string" && __APP_VERSION__.trim()
    ? __APP_VERSION__.trim()
    : "dev";

/** Publishes the build version for support and deployment checks. */
export function exposeAppVersion(): void {
  if (typeof document === "undefined") return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="app-version"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "app-version";
    document.head.appendChild(meta);
  }
  meta.content = APP_VERSION;
  document.documentElement.dataset.appVersion = APP_VERSION;
}
