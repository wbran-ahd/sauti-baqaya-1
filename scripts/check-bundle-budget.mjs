#!/usr/bin/env node
// Bundle-size budget gate. Runs after `vite build` (the `build` script chains it),
// so CI and the hosting deploy fail if a change silently grows the shipped bundle.
// Usage:
//   npm run build          # vite build, then this check
//   node scripts/check-bundle-budget.mjs
//   BUDGET_MAX_INDEX_KB=1 node scripts/check-bundle-budget.mjs   # prove it fails
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const assetsDir = join(dist, 'assets');

const positive = (envName, fallback) => {
  const raw = process.env[envName];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

// Sizes are compared in kB (1000 bytes) to match what `vite build` prints.
const budgets = {
  index: positive('BUDGET_MAX_INDEX_KB', 215),
  vendorFirebase: positive('BUDGET_MAX_VENDOR_FIREBASE_KB', 760),
  css: positive('BUDGET_MAX_CSS_KB', 55),
  precache: positive('BUDGET_MAX_PRECACHE', 32),
};

if (!existsSync(assetsDir)) {
  console.error(`Bundle budget: ${assetsDir} not found. Run "vite build" first.`);
  process.exit(1);
}

const assetFiles = readdirSync(assetsDir);
const largest = (pattern) => {
  let best = null;
  for (const name of assetFiles) {
    if (!pattern.test(name)) continue;
    const bytes = statSync(join(assetsDir, name)).size;
    if (!best || bytes > best.bytes) best = { name, bytes };
  }
  return best;
};
const toKb = (bytes) => bytes / 1000;

const swPath = join(dist, 'sw.js');
const precacheEntries = existsSync(swPath)
  ? (readFileSync(swPath, 'utf8').match(/url:"/g) || []).length
  : 0;

const index = largest(/^index-.*\.js$/);
const vendorFirebase = largest(/^vendor-firebase-.*\.js$/);
const css = largest(/\.css$/);

const rows = [
  {
    label: 'index chunk',
    detail: index ? index.name : 'missing',
    kb: index ? toKb(index.bytes) : Infinity,
    max: budgets.index,
  },
  {
    label: 'vendor-firebase',
    detail: vendorFirebase ? vendorFirebase.name : 'missing',
    kb: vendorFirebase ? toKb(vendorFirebase.bytes) : Infinity,
    max: budgets.vendorFirebase,
  },
  {
    label: 'CSS (largest raw)',
    detail: css ? css.name : 'missing',
    kb: css ? toKb(css.bytes) : Infinity,
    max: budgets.css,
  },
  {
    label: 'precache entries',
    detail: 'dist/sw.js',
    count: precacheEntries,
    maxCount: budgets.precache,
  },
];

let failed = false;
console.log('Bundle budget:');
for (const row of rows) {
  if ('count' in row) {
    const ok = row.count <= row.maxCount;
    if (!ok) failed = true;
    console.log(
      `  ${ok ? 'PASS' : 'FAIL'}  ${row.label.padEnd(20)} ${String(row.count).padStart(4)} entries  (max ${row.maxCount})  ${row.detail}`
    );
  } else {
    const ok = row.kb <= row.max;
    if (!ok) failed = true;
    console.log(
      `  ${ok ? 'PASS' : 'FAIL'}  ${row.label.padEnd(20)} ${row.kb.toFixed(1).padStart(6)} kB       (max ${row.max})  ${row.detail}`
    );
  }
}

if (failed) {
  console.error('\nBundle budget exceeded. Refactor or split the chunk — do not raise a limit without a recorded exception.');
  process.exit(1);
}
console.log('\nAll bundle budgets met.');
