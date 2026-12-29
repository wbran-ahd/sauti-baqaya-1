# Runbook — Release verification and rollback

| Field | Value |
|---|---|
| Applies to | every merge to `main` |
| Live URL | <https://family-ai-management.web.app> |
| Workflows | `Deploy to Firebase Hosting`, `CI (lint, unit tests, build)`, `E2E tests (Playwright)` |
| Last executed | **2026-12-29** on `b02de2b` (dry-run: revert of `b02de2b`, then reset) |

## 1. What runs on a merge to `main`

| Workflow | Trigger | What it proves |
|---|---|---|
| `CI (lint, unit tests, build)` | every push | `tsc`, ESLint, `test:coverage` (floors 89/78/88), `build` + bundle budget, rules tests, production audit |
| `E2E tests (Playwright)` | every push | member flow, backup/restore, a11y (axe) inside the required Playwright job |
| `Deploy to Firebase Hosting` | push that touches code | builds with the real `FIREBASE_WEB_CONFIG` and deploys Hosting |

> **Docs-only merges skip the hosting deploy by design.** `deploy-firebase-hosting.yml` has
> `paths-ignore: ['docs/**', '**/*.md']`. A docs-only PR still runs CI + E2E, but there is no deploy run and the
> served bundle is unchanged. Do not wait for a deploy that will never start; confirm the run list shows no deploy.

## 2. Post-merge verification (read-only)

```bash
# 1) the merged commit and clean tree
git fetch origin && git log --oneline -1 origin/main && git status --short

# 2) pipeline status for that commit
gh run list --limit 6

# 3) hosting headers (expect HTTP/2 200 + the CSP/HSTS/XFO lines)
curl -sI https://family-ai-management.web.app/ \
  | grep -iE '^HTTP|content-security-policy|strict-transport-security|x-content-type-options|x-frame-options'

# 4) title + served entry asset (record the hash in the release record)
curl -s https://family-ai-management.web.app/ \
  | grep -oE '<title>[^<]*</title>|assets/index-[A-Za-z0-9_-]+\.js' | head -3
```

Expected:

- `HTTP/2 200`
- `content-security-policy` present and contains `frame-ancestors 'none'`
- `strict-transport-security: max-age=31556926; includeSubDomains; preload`
- `x-content-type-options: nosniff`, `x-frame-options: DENY`
- `<title>صوتی بقیہ — Sauti Baqaya</title>`
- one `assets/index-<hash>.js` (compare with the previous release; a code change usually changes the hash, a docs/test-only change does not)

## 3. Release record (fill per release)

| Date | Commit | Hosting deploy run | Served asset | Smoke | Notes |
|---|---|---|---|---|---|
| 2026-12-29 | `fd78f16` (P1-4) | 52504872161 | `index-8lFay2mA.js` | 200 + CSP/HSTS/nosniff/XFO | a11y gate + fixes |
| 2026-12-29 | `b02de2b` (P1-7) | 52507437003 | `index-8lFay2mA.js` (unchanged — tests only) | 200 + CSP/HSTS/nosniff/XFO | property tests + coverage floors |

## 4. Rollback — `git revert` (preferred)

Rollback is a **new commit**, never a force-push to `main`.

```bash
git fetch origin
git checkout -b revert/<short-sha> origin/main
git revert <sha>                 # create the inverse commit
npm ci
npm run lint
npm run test:coverage
npm run build                    # bundle budget must pass
git push -u origin revert/<short-sha>
gh pr create --base main --head revert/<short-sha> \
  --title "revert: <original title>" --body "Reverts <sha>. Reason: <incident link>."
# merge after CI is green; the hosting deploy then publishes the reverted build
```

### Dry-run (prove the revert applies cleanly without pushing)

```bash
git checkout -b tmp/rollback-dryrun origin/main
git revert --no-commit <sha>     # expect no conflicts
git status --short               # inspect exactly what changes
git reset --hard origin/main
git checkout main
git branch -D tmp/rollback-dryrun
```

This was executed for `b02de2b` on 2026-12-29: the revert cleanly restored 4 files and deleted the 5 test files, with no conflicts.

### Rules rollback

Rules are code. Revert the rules commit and merge; `deploy-rules.yml` re-runs the emulator suite before deploying. **A rules revert is a live security change** — confirm the emulator suite is green and state the reason in the PR.

### Emergency hosting rollback (OWNER, Console)

If a bad build is live and a revert PR would take too long: **Firebase Console → Hosting → Release history → Roll back** to the previous release. This is owner-only and must be followed by a revert PR so `main` matches production.

## 5. Incident triage checklist

1. **Is it the deploy?** `gh run list` — did the deploy succeed? Compare the served asset hash with the expected build.
2. **Is it CSP?** Browser console shows `Refused to …` → compare the page's `content-security-policy` with `firebase.json`; a new origin (auth, reCAPTCHA, Firestore) must be added there.
3. **Is it Firestore?** Look for `permission-denied` (rules) vs `failed-precondition` (missing index). Missing index → check Console → Firestore → Indexes; the app falls back to the unbounded query and keeps working, but latency/cost rise.
4. **Is it App Check?** Requests failing with an App Check token error mean enforcement is on but the client has no valid token (site key missing from `FIREBASE_WEB_CONFIG`).
5. **Is it a stale client?** The service worker may serve an old bundle; `lazyWithRetry` reloads once on a missing chunk (the guard must stay set for the tab).
6. **Is it offline?** The offline queue must keep entries; never clear local state on a reload failure.
7. **Data integrity?** If money math, rollover, CSV or backup is involved, capture the failing input and add a property/unit test before fixing.

## 6. Safety

- No local `firebase deploy` (placeholder config).
- No writes to live Firestore from verification scripts.
- No secret in logs, commits or PR bodies.
