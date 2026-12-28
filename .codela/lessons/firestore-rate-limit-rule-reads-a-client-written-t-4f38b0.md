<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Firestore rate-limit rule reads a client-written timestamp doc, and the config was blanked [high]

A Firestore rule once rate-limited invite reads using a user-writable rate_limits doc whose lastRequest had to be a number, and real Firebase config was replaced by placeholders. Later commits made the stamps server time and added placeholder detection; the config file is now git-ignored and genera…

## What went wrong
The change tried to add a one-second rate limit on invite lookups purely inside Firestore security rules. The rule denies an invite get when rate_limits/{uid}.lastRequest is newer than request.time minus one second. The same user can create and update that doc. The original doc validator required lastRequest to be a number, while updatedAt had to equal request.time. Because the client set the value, it could write an old or zero-like value, or never write the doc, and so skip the limit. A type check was also questionable: the rule required a number, while the same rules compared it with request.time, which is a timestamp. In the same change, the committed Firebase config had its real project values replaced by YOUR_* placeholders, and the server-side Gemini capability was removed from metadata. Both can break a running deployment if applied without matching environment setup. The commit message only says security and stability fixes, so the intent behind these two edits cannot be confirmed from the evidence. Current state on main: isValidRateLimitDoc now requires lastRequest is timestamp and lastRequest == request.time (the client writes serverTimestamp()), so backdating and the type mismatch are closed. isRateLimited reads lastRequest through the rateLimitLastRequest() helper, because the emulator raised an evaluation error on inline get(...).data.field in a timed comparison. The limit still only applies when the rate_limits doc exists, and nothing in the rules forces the client to write it before a lookup, and the rules cannot count requests; security_spec.md records it as best-effort. firebase-applet-config.json is now git-ignored on purpose: only firebase-applet-config.example.json (placeholders) is tracked, npm run config:init builds the local file (from the FIREBASE_WEB_CONFIG secret, an existing file, or the example), and the hosting deploy workflow takes real values from that secret. src/firebase.ts now flags placeholder values (isPlaceholderConfigValue, MISSING_FIREBASE_CONFIG_KEYS, IS_FIREBASE_CONFIGURED) instead of silently using them.

## Why it matters
The rate limit gives a false sense of protection for invite codes while the user can bypass it. A mismatched number/timestamp comparison can cause invite lookups to fail for everyone. Placeholder config would stop the app from connecting to its backend until real values are supplied. Families would then be unable to join or sync their shared ledger.

## Evidence
- firestore.rules adds isRateLimited(), which reads rate_limits/{uid}.lastRequest and compares it with request.time - duration.value(1, 's'), and applies it to the invites get rule.
- rate_limits/{uid} allows the user to create and update their own doc, and isValidRateLimitDoc requires lastRequest is number.
- firebase-applet-config.json values (projectId, appId, apiKey, authDomain, storageBucket, messagingSenderId) were changed to YOUR_* placeholders.
- metadata.json majorCapabilities changed from the server-side Gemini capability to an empty list.
- The pull request is titled as a security and stability fix and has no description of the intended behavior; the diff for the client code is not shown.
- On main today, isValidRateLimitDoc requires lastRequest is timestamp and both lastRequest and updatedAt equal request.time, and isRateLimited still requires the rate_limits doc to exist.
- On main today, src/firebase.ts treats YOUR_* and similar values as placeholders and exposes MISSING_FIREBASE_CONFIG_KEYS and IS_FIREBASE_CONFIGURED.
- On main today, firebase-applet-config.json is git-ignored, firebase-applet-config.example.json is tracked, and scripts/write-firebase-web-config.mjs rejects a missing or placeholder FIREBASE_WEB_CONFIG.

## Applies when
- Adding or changing throttling or rate limiting on Firestore reads or writes through security rules, including isRateLimited, rateLimitLastRequest or isValidRateLimitDoc in firestore.rules
- Writing rules that compare a stored field with request.time or duration values
- Changing how firebase-applet-config.json is generated or supplied to builds and deploys (scripts/init-firebase-config.mjs, scripts/write-firebase-web-config.mjs, the example file, the FIREBASE_WEB_CONFIG secret), or changing platform capability metadata in a security cleanup

## Does not apply when
- Rate limiting enforced on a trusted server where the client cannot write the counter
- Rules that only check ownership or validity of a document with no timing logic
- Changes to src/firebase.ts that do not touch config values, placeholder detection or rate-limit behavior

## Ways to fix
- Do not trust a client-writable timestamp or counter as a rate limit; enforce throttling in a trusted backend, or make the rule tie the counter update to the same write so it cannot be skipped or set back.
- Keep stored time fields in the same type the rule compares them with, store a real timestamp, and test the rule in the emulator for allowed and denied cases.
- Keep firebase-applet-config.json out of git with only the placeholder example tracked, keep capability settings when tightening security, and confirm the deploy still gets real values from FIREBASE_WEB_CONFIG and that builds without secrets still create the file first.
- Only change security rules together with a test that shows a repeated lookup is blocked and a first lookup works.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does this change keep rate-limit timestamps trusted, server-written, and type-matched to request.time, and leave real Firebase config out of committed placeholder replacements? (lastRequest written as serverTimestamp, compared as timestamp → yes)
