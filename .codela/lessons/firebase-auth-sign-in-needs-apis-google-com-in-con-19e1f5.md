<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Firebase Auth sign-in needs apis.google.com in connect-src, not only script-src [low]

The Content-Security-Policy listed apis.google.com for scripts but not connect-src, so the Firebase Auth helper's gen_204 fetch was blocked on every sign-in attempt.

## What went wrong
The Content-Security-Policy in the hosting config allowed https://apis.google.com in script-src but not in connect-src. Signing in with the real project made the gapi helper fetch apis.google.com/js/gen_204, and connect-src blocked it, producing a console violation on every sign-in attempt. The fix added https://apis.google.com to connect-src. Allowing a host for scripts does not allow the page to make fetch requests to it; each directive needs its own entry. The commit says the change is guarded by the deploy-config test.

## Why it matters
Every sign-in attempt triggered a blocked request and a console violation from the Firebase Auth helper, so sign-in ran with a policy that did not match what the auth flow actually calls.

## Evidence
- Commit message: signing in with the real project made the gapi helper fetch apis.google.com/js/gen_204, which connect-src blocked (console violation on every sign-in attempt).
- Diff: https://apis.google.com added to connect-src in firebase.json; script-src already listed it.
- Commit message: the fix is guarded by the deploy-config test.

## Applies when
- Editing the Content-Security-Policy header in the hosting config
- Changing or adding Firebase Auth, Google sign-in or other Google-hosted helper scripts
- Allowing a host in one CSP directive and assuming it covers other request types

## Does not apply when
- Changes that do not touch the CSP header or the auth sign-in flow
- Hosts already listed in the directive that governs the request being made

## Ways to fix
- When the CSP is edited or the sign-in flow changes, sign in against the real Firebase project and check the browser console for CSP violations, in addition to reading the policy.
- Add a host to each directive that governs the requests made to it (script-src for loading scripts, connect-src for fetch or XHR) rather than assuming one entry covers both.
- Keep the deploy-config test updated so it covers any host newly added to the policy.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: If the CSP or sign-in flow changed, is every host the auth helper fetches listed in connect-src as well as script-src? (apis.google.com in both)
