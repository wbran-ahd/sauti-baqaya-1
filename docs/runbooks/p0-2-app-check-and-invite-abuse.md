# Runbook — P0-2 App Check enforcement and invite abuse controls

| Field | Value |
|---|---|
| Status | **`PENDING_OWNER_ACTION`** — requires Firebase Console + secret changes the agent must not make |
| Owner | repository owner (`family-ai-management` Firebase project) |
| Related | ADR [0002](../adr/0002-resolved-findings-and-firebase-invariants.md), lesson `firestore-rate-limit-rule-reads-a-client-written-t-4f38b0` |
| Code already in place | `src/firebase.ts:66-93` (opt-in App Check), CSP allows reCAPTCHA, `deployConfig.test.ts` asserts it |

## 1. Why this is open

Invite codes gate family access. The current rules-side throttle reads `rate_limits/{uid}`, a document the **client writes**, so a scripted client can bypass or forge it. App Check attests that requests come from the real app; until it is **enforced in the Console**, a signed-in account can still script Firestore calls. The client code is ready; the switch is console-side.

Threat model to close:

- **Join spam / brute force** — guessing or replaying invite codes at machine speed.
- **Cross-family probes** — reading another family's members/invites/archives.
- **Throttle bypass** — writing a favourable `rate_limits` doc, or supplying client timestamps.

## 2. Owner steps — enable App Check (reCAPTCHA v3)

1. **Create a reCAPTCHA v3 key** at <https://www.google.com/recaptcha/admin/create> for the domains:
   `family-ai-management.web.app`, `family-ai-management.firebaseapp.com`, and `localhost` (for local tests).
2. **Register the web app with App Check**: Firebase Console → **App Check** → **Apps** → the web app → **reCAPTCHA v3**, enter the site key (and the secret key if the Console asks for it).
3. **Add the site key to the injected config.** The real config is the GitHub secret `FIREBASE_WEB_CONFIG` (JSON); add:
   ```json
   { "recaptchaSiteKey": "<your reCAPTCHA v3 site key>" }
   ```
   Never commit this key; `firebase-applet-config.json` is gitignored on purpose.
4. **Rebuild + redeploy** so the built bundle contains the key: Actions → **Deploy to Firebase Hosting** → *Run workflow* (`workflow_dispatch`). The deploy build reads the secret.
5. **Register debug tokens for local dev** (optional): in dev/emulator the client registers `FIREBASE_APPCHECK_DEBUG_TOKEN = true` automatically; copy the token printed in the browser console into Console → App Check → Apps → *Manage debug tokens*.

## 3. Verify before enforcing

- Open the live app, DevTools → Network → a Firestore request → it carries an `X-Firebase-AppCheck` header.
- Console → **App Check → Metrics** shows verified requests for Cloud Firestore.
- A request **without** a token is still allowed at this stage (enforcement off) — this is expected and is the window to watch metrics.

## 4. Turn on enforcement (staged)

1. Monitor App Check metrics for **24–48 h** with enforcement off; confirm verified traffic from real users and debug tokens only for your own devices.
2. Firebase Console → **App Check → APIs → Cloud Firestore → Enforce**.
3. Re-check the live app (read + one local write in a test family). A client without a valid token now fails with an App Check rejection (`PERMISSION_DENIED`, message mentioning App Check).
4. Record the date and the metrics screenshot/link in the release record.

## 5. Invite-abuse rules review (follow-up `firestore.rules` PR)

Any rules PR touching invites must ship with emulator tests that fail before and pass after:

- [ ] wrong family id → `PERMISSION_DENIED`
- [ ] expired or revoked grant → `PERMISSION_DENIED`
- [ ] reused / already-claimed invite code → rejected
- [ ] rapid repeated reads/writes → rejected by a **non-client-controlled** mechanism
- [ ] no trust in client-written timestamps; use `request.time` where time matters
- [ ] `rate_limits` is not the sole control (App Check is the primary gate)

Prefer removing the client-writable throttle once App Check is enforced, rather than layering another client-side limit.

## 6. Rollback

- Console → **App Check → APIs → Cloud Firestore → Unenforce** takes effect quickly and restores the previous behaviour.
- Remove `recaptchaSiteKey` from `FIREBASE_WEB_CONFIG` only if the key itself is compromised; a normal rollback is the enforcement switch.

## 7. Exit criteria (`PENDING_OWNER_ACTION` → closed)

- [ ] App Check registered and metrics show verified Firestore traffic.
- [ ] Enforcement ON for Cloud Firestore; unauthenticated requests rejected.
- [ ] Invite rules tests cover the four negative cases above.
- [ ] Release record updated with the enforcement date.
