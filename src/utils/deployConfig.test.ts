import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..", "..");
const readFile = (file: string) => fs.readFileSync(path.join(rootDir, file), "utf-8");

const hostingConfig = JSON.parse(readFile("firebase.json")).hosting as {
  headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
};
const catchAll = hostingConfig.headers.find((rule) => rule.source === "/**");
const headerValue = (key: string) =>
  catchAll?.headers.find((header) => header.key === key)?.value ?? "";

test("hosting sends the baseline hardening headers", () => {
  assert.equal(headerValue("X-Content-Type-Options"), "nosniff");
  assert.equal(headerValue("X-Frame-Options"), "DENY");
  assert.equal(headerValue("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.match(headerValue("Strict-Transport-Security"), /max-age=\d{6,}/);
  assert.match(headerValue("Permissions-Policy"), /camera=\(self\)/);
  assert.match(headerValue("Permissions-Policy"), /microphone=\(self\)/);
  assert.equal(headerValue("Cross-Origin-Opener-Policy"), "same-origin-allow-popups");
});

test("content security policy blocks inline scripts and framing", () => {
  const csp = headerValue("Content-Security-Policy");
  assert.ok(csp, "CSP header missing");
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /upgrade-insecure-requests/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
});

test("content security policy still allows the app's real dependencies", () => {
  const csp = headerValue("Content-Security-Policy");
  assert.match(csp, /connect-src[^;]*firestore\.googleapis\.com/);
  // Firebase Auth's gapi helper beacons back to apis.google.com.
  assert.match(csp, /connect-src[^;]*apis\.google\.com/);
  assert.match(csp, /connect-src[^;]*https:\/\/\*\.googleapis\.com/);
  assert.match(csp, /frame-src[^;]*accounts\.google\.com/);
  // App Check (reCAPTCHA v3) is opt-in but must work when enabled.
  assert.match(csp, /script-src[^;]*https:\/\/www\.google\.com/);
  assert.match(csp, /frame-src[^;]*recaptcha\.google\.com/);
  assert.match(csp, /worker-src[^;]*blob:/);
});

test("content security policy no longer allows unused third-party hosts", () => {
  const csp = headerValue("Content-Security-Policy");
  // Fonts are self-hosted (index.html preloads /fonts/*.woff2).
  assert.doesNotMatch(csp, /fonts\.googleapis\.com/);
  assert.doesNotMatch(csp, /fonts\.gstatic\.com/);
  // Realtime Database and Cloud Functions are not part of this app.
  assert.doesNotMatch(csp, /firebaseio\.com/);
  assert.doesNotMatch(csp, /cloudfunctions\.net/);
  // Images are local (QR data URLs and icons), not arbitrary web hosts.
  assert.doesNotMatch(csp, /img-src[^;]*https:/);
});

test("index.html stays compatible with the strict policy", () => {
  const html = readFile("index.html");
  assert.doesNotMatch(html, /bolt\.new/, "template placeholder asset left behind");
  assert.equal((html.match(/name="twitter:card"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /\son[a-z]+=/, "inline event handlers are blocked by CSP");
  assert.match(html, /<html lang="ur" dir="rtl">/);
  // Self-hosted fonts: no Google Fonts <link> may come back.
  assert.match(html, /href="\/fonts\/noto-sans-arabic-arabic\.woff2"/);
  assert.doesNotMatch(html, /fonts\.googleapis\.com/);
  assert.match(
    html,
    /property="og:image" content="https:\/\/family-ai-management\.web\.app\/pwa-512x512\.png"/
  );
});

test("package metadata describes this app, not the template", () => {
  const pkg = JSON.parse(readFile("package.json")) as { name: string; version: string };
  assert.equal(pkg.name, "sauti-baqaya");
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
});
