# Security Policy — Sauti Baqaya

## Reporting a vulnerability

Please report security issues privately through **GitHub Security Advisories**
("Security" → "Report a vulnerability" on this repository). Do not open a public
issue for a vulnerability, and do not include real family data in a report.

## Firebase web API keys are public by design

The `apiKey`, `authDomain`, `projectId`, `appId` and similar values in the
Firebase web config are **not secrets**. They identify the Firebase project to
the browser and are shipped to every client by definition. They are not
credentials and grant nothing on their own.

What actually protects the data:

- **Firestore Security Rules** — every read and write is authorized in
  `firestore.rules` (see `security_spec.md` for the invariants and the "dirty
  dozen" payloads that must be denied).
- **Verified authentication** — all writes require a verified Google account.
- **Client-side lifecycle rules** — sign-out purges cloud-derived local state.

Because the key is public, it must still be **restricted in the Firebase / Google
Cloud Console**:

1. Firebase Console → Project settings → your web app → **API key restrictions**,
   or Google Cloud Console → APIs & Services → Credentials → the browser key.
2. Set **Application restrictions: HTTP referrers** to the hosts that really serve
   the app (`https://family-ai-management.web.app`, the custom domain if any, and
   `http://localhost:*` for development).
3. Keep **API restrictions** limited to the APIs the app uses (Identity Toolkit,
   Cloud Firestore, Firebase Installations, Token Service).
4. Enable **Firebase App Check** for the web app so requests from non-app clients
   are rejected even if a key is copied.

Rotating a key is possible but is not required by design. If a key is abused,
create a new key in the same Firebase project, restrict it the same way, and
update the `FIREBASE_WEB_CONFIG` GitHub secret used by the deploy workflow.

## Where the config lives

- `firebase-applet-config.json` is git-ignored; the repository only ships
  `firebase-applet-config.example.json` with `YOUR_*` placeholders.
- CI and Firebase Hosting builds write the real config from the
  `FIREBASE_WEB_CONFIG` secret (`scripts/write-firebase-web-config.mjs`).
- With placeholder values the app detects `IS_FIREBASE_CONFIGURED === false` and
  runs entirely on local storage, with cloud sync disabled.

## Scope

This policy covers the web app in this repository, its Firestore rules and the
Firebase Hosting configuration. Reports about third-party services (Google,
Firebase) should go to those providers.
