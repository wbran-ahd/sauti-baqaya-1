#!/usr/bin/env node
// One-command confirmation that every tracked fix is still present in the code.
// Usage: npm run verify:fixes
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const checks = [
  {
    id: 'H1',
    area: 'Guest upload writes the parent family doc BEFORE the batch',
    file: 'src/hooks/useFamilyCloudSync.ts',
    must: ['must be created in its own write BEFORE', 'setDoc(familyDocRef']
  },
  {
    id: 'H2',
    area: 'Voice/manual entry never fabricates a member (fallback "دیگر")',
    file: 'src/hooks/useEntryActions.ts',
    must: ['parsed.detectedMember || "دیگر"']
  },
  {
    id: 'H2b',
    area: 'Voice preview shows "طے نہیں" when the member is unknown',
    file: 'src/components/Modals.tsx',
    must: ['parsed.detectedMember || "طے نہیں"']
  },
  {
    id: 'H2c',
    area: 'Parser keeps detectedMember empty (no hardcoded "نبیل")',
    file: 'src/utils/ledger.ts',
    must: ['let detectedMember = "";'],
    not: ['detectedMember = "نبیل"']
  },
  {
    id: 'M1',
    area: 'Archives listener requires BOTH raw view permissions',
    file: 'src/hooks/useFamilyCloudSync.ts',
    must: ['canViewJama === true', 'canViewKharcha === true']
  },
  {
    id: 'M2',
    area: 'Offline sync queue is kept on session expiry (purged only on sign-out)',
    file: 'src/hooks/useAuthSession.ts',
    must: ['purgeCloudDerivedLocalState(true)']
  },
  {
    id: 'M5',
    area: 'Timeframes use the local calendar day',
    file: 'src/utils/intentRouter.ts',
    must: ['function startOfLocalDay(']
  },
  {
    id: 'L1',
    area: 'Amount fallback is 0, never a guessed number',
    file: 'src/utils/ledger.ts',
    must: ['fallback = 0']
  },
  {
    id: 'L2',
    area: 'Archive supports up to 1000 entries',
    file: 'src/utils/rollover.ts',
    must: ['MAX_ARCHIVE_ENTRIES = 1000']
  },
  {
    id: 'L3',
    area: 'UI keeps only the newest 60 months (rendering, not data)',
    file: 'src/utils/ledger.ts',
    must: ['MAX_ARCHIVED_MONTHS = 60']
  },
  {
    id: 'B1',
    area: 'JSON export paginates ALL archives (limit + startAfter)',
    file: 'src/hooks/useBackupTransfer.ts',
    must: ['collectAllArchives', 'startAfter(cursor)']
  },
  {
    id: 'B2',
    area: 'Backup/restore archive cap decoupled from UI (600)',
    file: 'src/utils/backup.ts',
    must: ['MAX_BACKUP_ARCHIVES = 600']
  },
  {
    id: 'P1',
    area: 'Revocation is server-enforced (inactive/missing member doc denies)',
    file: 'firestore.rules',
    must: ['grantMemberId(familyId)', 'data.active == true']
  },
  {
    id: 'P2',
    area: 'Archives listener is bounded to the newest months',
    file: 'src/hooks/useFamilyCloudSync.ts',
    must: ['orderBy("archivedAtMs", "desc")', 'limit(MAX_ARCHIVED_MONTHS)'],
    not: ['d: any']
  },
  {
    id: 'P3',
    area: 'Firestore documents are parsed into typed values (no any casts)',
    file: 'src/hooks/useFamilyCloudSync.ts',
    must: ['toLedgerEntry(', 'toFamilyMember(', 'toArchivedMonth('],
    not: [' as LedgerEntry', ' as ArchivedMonth']
  },
  {
    id: 'P4',
    area: 'Monthly archive blocks before the 1 MiB document limit',
    file: 'src/utils/rollover.ts',
    must: ['MAX_ARCHIVE_JSON_BYTES']
  },
  {
    id: 'P5',
    area: 'App Check starts automatically once a reCAPTCHA site key is present',
    file: 'src/firebase.ts',
    must: ['initializeAppCheck', 'ReCaptchaV3Provider(recaptchaSiteKey)']
  },
  {
    id: 'P6',
    area: 'CSP drops unused font hosts and allows App Check when enabled',
    file: 'firebase.json',
    must: ['recaptcha.google.com'],
    not: ['fonts.googleapis.com', 'fonts.gstatic.com']
  }
];

let failed = 0;
for (const check of checks) {
  let ok = existsSync(join(root, check.file));
  if (ok) {
    const text = read(check.file);
    ok =
      check.must.every((marker) => text.includes(marker)) &&
      (check.not ?? []).every((marker) => !text.includes(marker));
  }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${check.id.padEnd(4)}  ${check.area}  (${check.file})`);
  if (!ok) failed += 1;
}

const indexesOk =
  existsSync(join(root, 'firestore.indexes.json')) &&
  read('firebase.json').includes('"indexes": "firestore.indexes.json"');
console.log(
  `${indexesOk ? 'PASS' : 'FAIL'}  IDX   Firestore indexes config referenced  (firestore.indexes.json, firebase.json)`
);
if (!indexesOk) failed += 1;

const indexesDeployed =
  read('.github/workflows/deploy-rules.yml').includes('firestore:indexes');
console.log(
  `${indexesDeployed ? 'PASS' : 'FAIL'}  IDX2  Rules workflow also deploys indexes  (.github/workflows/deploy-rules.yml)`
);
if (!indexesDeployed) failed += 1;

console.log(
  `\n${failed === 0 ? 'ALL TRACKED FIXES PRESENT ✅' : `${failed} CHECK(S) FAILED ❌`}`
);
process.exit(failed === 0 ? 0 : 1);
