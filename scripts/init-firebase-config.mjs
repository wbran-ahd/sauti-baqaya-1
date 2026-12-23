// Ensures `firebase-applet-config.json` exists before dev/build.
//
// Precedence:
//   1. FIREBASE_WEB_CONFIG (CI / Hosting deploy) — real keys, written fresh.
//   2. An existing local file — left untouched, so a developer's own keys survive.
//   3. The tracked example — placeholder values, app runs in local-only mode.
import fs from 'node:fs';

const TARGET = 'firebase-applet-config.json';
const EXAMPLE = 'firebase-applet-config.example.json';

if (process.env.FIREBASE_WEB_CONFIG?.trim()) {
  await import('./write-firebase-web-config.mjs');
} else if (fs.existsSync(TARGET)) {
  console.log(`${TARGET} already exists — keeping the current keys`);
} else {
  fs.copyFileSync(EXAMPLE, TARGET);
  console.log(`${TARGET} created from ${EXAMPLE}; cloud sync stays off until real keys are added`);
}
