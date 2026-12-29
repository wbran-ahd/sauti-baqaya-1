# ADR 0002 — Resolved findings and Firebase invariants

| Field | Value |
|---|---|
| Status | **Accepted** |
| Date | 2026-12-29 |
| Verified on | `main` @ `b02de2b`, Node `v24.22.3` |
| Related | P0-1, P0-2, P0-3, P0-4, P0-5, P1-2, P3-1 |
| Supersedes | none |

**خلاصہ (اردو):** Phase 0 audit میں پروگرام دستاویز کے "known open findings" زیادہ تر **پرانی** نکلیں۔ یہ ADR ریکارڈ کرتا ہے کہ کیا واقعی بند ہو چکا ہے (شواہد کے ساتھ)، کیا ابھی **owner action** کا منتظر ہے (`P0-2`, `P0-4`)، اور وہ **Firebase invariants** جو آئندہ کوئی تبدیلی نہیں توڑ سکتی۔ ہر دعوے کے ساتھ فائل/ٹیسٹ/کمانڈ درج ہے۔

## 1. Context

The Phase 2 program document listed several "known open findings" inherited from earlier audits. A read-only re-verification on 2026-12-29 (`git log`, source inspection, `npm run verify:fixes`, the unit/property/rules/E2E suites) showed that most were already fixed in `main`; only two need owner-side Firebase Console/IAM work. Treating stale findings as open wastes work and risks "fixing" working code. This ADR is the source of truth for that re-verification.

## 2. Re-verified status (2026-12-29)

| ID | Finding | Status | Evidence |
|---|---|---|---|
| **P0-1** | Root click closed the open ledger panel on any un-stopped click; `AuditLogModal` ignored Escape | **FIXED** | Root backdrop `src/App.tsx:647` closes only outside; every interactive region stops propagation (nav/panels/modals/notices/footer — `src/App.tsx:678,763,974,1065,1091`); global Escape `src/App.tsx:489-524`; `AuditLogModal.tsx:38-50` and `BackupPreviewModal.tsx:79-80` use capture-phase Escape + `stopPropagation`; dialog focus-in/restore added in PR #78 |
| **P0-2** | Invite abuse controls rely on client-controlled throttles; invites gate family access | **OPEN — `PENDING_OWNER_ACTION`** | Client App Check is wired but opt-in (`src/firebase.ts:66-93` needs `recaptchaSiteKey`); enforcement is Firebase-Console-side and not enabled; rules-side `rate_limits` are advisory because the client writes them. Runbook: [`docs/runbooks/p0-2-app-check-and-invite-abuse.md`](../runbooks/p0-2-app-check-and-invite-abuse.md) |
| **P0-3** | JSON backup silently dropped archives past 60 months | **FIXED** | `useBackupTransfer.ts:163-195` paginates **300/page, max 200 pages**, `startAfter(cursor)`, then unions the in-memory snapshot; `src/utils/backup.ts` `MAX_BACKUP_ARCHIVES = 600` **rejects loudly** instead of slicing; property test `propertyBackup.test.ts` proves **100 archived months survive** export→import |
| **P0-4** | Archives query needs a composite index; an unbounded fallback listener hides a missing index | **PARTIAL — `PENDING_OWNER_ACTION`** | `firestore.indexes.json` declares `archives: ownerUid ASC, archivedAtMs DESC` (COLLECTION); `.github/workflows/deploy-rules.yml` deploys indexes **separately**, `continue-on-error`, because the deploy identity lacks `roles/datastore.indexAdmin`; `useFamilyCloudSync.ts` falls back to an unbounded query on `isMissingIndexError`. Runbook: [`docs/runbooks/p0-4-composite-index-iam-and-fallback-removal.md`](../runbooks/p0-4-composite-index-iam-and-fallback-removal.md) |
| **P0-5** | Firestore errors rethrown into render unmounted the app | **IMPLEMENTED (test gap)** | `classifyFirestoreError` (`src/firebase.ts:211`) → `useCloudErrorNotice.ts:21-30` publishes a non-fatal, retryable notice; listeners/writes catch and call `reportFirestoreError` instead of throwing; `ErrorBoundary` wraps the app (`src/main.tsx`). **Gap:** `classifyFirestoreError` has no direct unit test because `src/firebase.ts` initialises the Firebase SDK at import; `isMissingIndexError` is unit-tested. Do not claim per-path simulation tests. |
| **Comment rot** | Stray Turkish/Roman-Urdu fragments in rules/client comments | **FIXED** | `firestore.rules:93-99`, `firestore.rules:305-313` and `src/firebase.ts:160-172` now hold coherent comments (read and confirmed) |
| **P1-2** | Demo fixtures shipped in `src` | **FIXED** | `test/fixtures/ledgerFixtures.ts` and `test/fixtures/voiceTestSet.ts`; only `*.test.ts` files import them; production bundle unchanged (served asset hash identical before/after) |

## 3. Firebase invariants (do not break these)

1. **One backend.** Firestore is the only server datastore; Hosting serves a static SPA. There is no custom API server. Anything that needs privilege goes through Security Rules or an owner-run job, not a new backend.
2. **Parent before children.** Every subcollection rule resolves the parent `families/{uid}` with `get()`. A subcollection query/write on a family whose parent document does not exist is rejected. First-run flows must `setDoc(families/{uid})` **before** batching members/invites/entries/archives (this was production incident H1).
3. **Rules ship only through CI.** `.github/workflows/deploy-rules.yml` deploys `firestore.rules` only after the emulator suite passes. Merging a rules PR to `main` **is** a live security change. Rules changes require a test that fails before and passes after.
4. **Indexes are declared, deployment is separate.** New composite queries add an entry to `firestore.indexes.json`. Index deployment needs `roles/datastore.indexAdmin`; without it the workflow warns and the app falls back. **Never remove a fallback before the index is `READY`** (P0-4).
5. **App Check is opt-in in the client; enforcement is console-side.** `recaptchaSiteKey` in the injected `FIREBASE_WEB_CONFIG` enables `initializeAppCheck` with `ReCaptchaV3Provider` (debug token in dev/emulator). Until enforcement is turned on in the Firebase Console, server-side App Check does not block scripted clients (P0-2). The CSP already allows `https://www.google.com` and `https://recaptcha.google.com`, so no CSP change is needed.
6. **Invites are random per family.** No seeded real invite codes ship in source. Create-only checks (code format, ownership) are separate from update rules so a member can never rewrite a code or move a document across families.
7. **Backups never truncate.** Export reads every archive; import writes in chunks of ≤500 and rejects over-cap files loudly. Silent slicing is a data-loss bug, not a limit.
8. **A missing amount is 0/unknown.** Voice/text parsing never substitutes a default (the 2500-rupee fabrication incident). `extractSafeAmount` defaults to `0`.
9. **Monthly rollover is idempotent.** Deterministic archive/opening ids, `oldIds` derived from exactly the archived entries, and a count/byte cap that blocks with **no ids to delete** rather than partially archiving.
10. **Day/month boundaries are local.** "آج / کل / اس مہینے" use local calendar boundaries, not UTC slicing.

## 4. Enforcement map

| Invariant | Code | Test / gate |
|---|---|---|
| Parent before subcollections | `useFamilyCloudSync.ts` (`setDoc(familyDocRef)` first) | `test/rules/firestore.rules.test.ts` (H1 regression) |
| Rules-only-through-CI | `.github/workflows/deploy-rules.yml` | `npm run test:rules` pre-deploy |
| Index declared | `firestore.indexes.json` | `deploy-rules` indexes step; fallback counter is a follow-up |
| App Check opt-in | `src/firebase.ts` | `deployConfig.test.ts` asserts CSP allows reCAPTCHA |
| Random invite codes | `src/utils/ledger.ts` (`createInviteCode`) | `ledger.test.ts` asserts no shipped codes are real |
| Backup completeness | `useBackupTransfer.ts`, `backup.ts` | `propertyBackup.test.ts` (100 months, loud cap) |
| No fabricated amount | `src/utils/ledger.ts` | `propertyAmount.test.ts` |
| Rollover idempotency | `src/utils/rollover.ts` | `propertyRollover.test.ts` |
| Local timeframes | `src/utils/intentRouter.ts` | `propertyMonth.test.ts` |

## 5. Consequences

- **Positive:** a future reviewer can trust this table instead of re-opening settled findings; the two genuinely open items have owner runbooks with exact commands.
- **Negative / accepted:** P0-5's classifier is exercised only indirectly; P0-2 and P0-4 remain open until the owner performs Console/IAM actions. Both are labelled `PENDING_OWNER_ACTION` rather than assumed done.
- **Follow-ups:** add a direct unit test for `classifyFirestoreError` (extract the pure classifier or test via a thin seam); enable App Check enforcement (P0-2); grant `roles/datastore.indexAdmin`, confirm the index `READY`, then remove the fallback and add a fallback-hit counter (P0-4).
