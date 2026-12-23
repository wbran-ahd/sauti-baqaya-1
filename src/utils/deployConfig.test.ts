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
  // Fonts are fetched by the service worker too, so connect-src needs them.
  assert.match(csp, /connect-src[^;]*fonts\.gstatic\.com/);
  assert.match(csp, /connect-src[^;]*firestore\.googleapis\.com/);
  // Firebase Auth's gapi helper beacons back to apis.google.com.
  assert.match(csp, /connect-src[^;]*apis\.google\.com/);
  assert.match(csp, /font-src[^;]*fonts\.gstatic\.com/);
  assert.match(csp, /style-src[^;]*fonts\.googleapis\.com/);
  assert.match(csp, /frame-src[^;]*accounts\.google\.com/);
  assert.match(csp, /worker-src[^;]*blob:/);
});

test("index.html stays compatible with the strict policy", () => {
  const html = readFile("index.html");
  assert.doesNotMatch(html, /bolt\.new/, "template placeholder asset left behind");
  assert.equal((html.match(/name="twitter:card"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /\son[a-z]+=/, "inline event handlers are blocked by CSP");
  assert.match(html, /<html lang="ur" dir="rtl">/);
  assert.match(html, /property="og:image" content="pwa-512x512\.png"/);
});

test("package metadata describes this app, not the template", () => {
  const pkg = JSON.parse(readFile("package.json")) as { name: string; version: string };
  assert.equal(pkg.name, "sauti-baqaya");
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
});
