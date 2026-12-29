# Runbooks

**خلاصہ (اردو):** یہ فولڈر اُن آپریشنل کاموں کی مرحلہ وار ہدایات رکھتا ہے جو ریلیز، رول بیک، یا Firebase کی owner-only ترتیبات سے متعلق ہیں۔ ہر runbook ایک بار عملی طور پر آزما کر تاریخ درج کی گئی ہے۔

Each runbook is written to be executed by someone who did not write the code. Commands are copy-pasteable; anything that changes production is marked **OWNER** and, where it is blocked on a human, `PENDING_OWNER_ACTION`.

## Index

| Runbook | Purpose | Status |
|---|---|---|
| [release-verification-and-rollback.md](release-verification-and-rollback.md) | Post-merge smoke checks, release record, `git revert` rollback, incident triage | Active — dry-run executed 2026-12-29 |
| [p0-2-app-check-and-invite-abuse.md](p0-2-app-check-and-invite-abuse.md) | Enable App Check (reCAPTCHA v3) enforcement; invite-abuse review checklist | **`PENDING_OWNER_ACTION`** |
| [p0-4-composite-index-iam-and-fallback-removal.md](p0-4-composite-index-iam-and-fallback-removal.md) | Grant `roles/datastore.indexAdmin`, confirm the archives index `READY`, then remove the unbounded fallback | **`PENDING_OWNER_ACTION`** |

## Ground rules

- **Never** run `firebase deploy` from a local checkout: the repo's `firebase-applet-config.json` holds placeholders (gitignored), so a local deploy can ship an app with cloud sync disabled.
- **Never** write to the live Firestore during verification; smoke checks are HTTP/read-only.
- **Never** print or commit secrets (`FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_WEB_CONFIG`, reCAPTCHA keys).
- Production changes go through `main` → GitHub Actions, never a direct push.
