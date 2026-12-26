# Security Specification — Sauti Baqaya

## 1. Data Invariants
1. Every `/families/{familyId}` document belongs strictly to `ownerUid == familyId` (verified admin/owner).
2. Invited family members can access `/families/{familyId}` ONLY if they hold an active grant document at `/families/{familyId}/grants/{request.auth.uid}` with `active == true`, and their operations on `entries` are strictly gated by their grant's boolean `permissions` (`canAddJama`, `canAddKharcha`, `canEditEntries`, `canDeleteEntries`).
3. `/invites/{inviteCode}` allows `get` only by verified users (never `list`) so invite codes cannot be enumerated or scraped. Claiming a grant at `/families/{familyId}/grants/{uid}` enforces server-side equality against the invite's `familyId`, `memberId`, `ownerUid`, and `permissions`, and requires the member document to be `active == true` **and** to still carry that exact `inviteCode`. A deactivated member or a rotated code therefore cannot be replayed.
3a. A granted member can read only its own `/members/{memberId}` document (matched through the grant's `memberId`). Every other member document exposes an `inviteCode`, so it stays owner-only.
3b. Cloud `/audit` records are owner-readable only; a granted member may append only its own `entry.*` / `agent.*` actions and can never forge `member.*`, `backup.import` or `budget.update` records.
4. Instant revocation: Deleting or deactivating a member's grant/member/invite immediately cuts off all Firestore reads and writes via `hasActiveGrant(familyId)`.
5. All document IDs (`familyId`, `entryId`, `memberId`, `archiveId`, `memberUid`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars; `inviteCode` must match `^[A-Z0-9\-]{4,32}$`.
6. All writes require verified Google authentication (`request.auth != null && request.auth.token.email_verified == true`), strict field allowlists (`hasAll` + `hasOnly`), and server timestamps (`request.time`).
7. No global admin exists: the rules carry no admin-override helper, so every clause is a direct owner or grant check. The family owner (`ownerUid == familyId`) is the only administrator of its own family.
8. An archive's `entries` list is validated as an envelope only: `entries is list`, `entriesCount == entries.size()` and at most 1000 entries. Security rules cannot iterate a list, so each entry's deep shape is enforced when it is written under `entries/{entryId}`, and an archive can only be written by the family owner (`isParentFamilyOwner`).
9. Reads of `/archives` and `/audit` require **both** raw view permissions (`canViewJama` and `canViewKharcha`), because an archive embeds both entry types.
10. A monthly archive holds at most 1000 entries (`entriesCount == entries.size()`).

## 1a. Client-side Data Lifecycle (what the app itself guarantees)
1. **Sign-out wipes the device**: `purgeCloudDerivedLocalState()` clears every cloud-derived localStorage key (entries,
   members, archives, month meta, budget, session, draft, sync queue, audit) and `purgeLocalFirestoreCache()` runs
   `terminate()` + `clearIndexedDbPersistence()` so the Firestore IndexedDB cache of the previous account cannot be
   read on a shared device.
2. **Guest ledger is uploaded once**: a signed-out ledger (entries, members, invites, archives, budget, month) is moved
   into the account exactly once, and only when that cloud family is still empty; afterwards the local copy is removed.
   If the account already holds data nothing is overwritten — the user is told to restore a JSON backup instead.
3. **Backup restore is non-destructive by default**: restoring a JSON backup upserts entries and members (existing
   documents only receive the editable fields, archives are never rewritten) and creates any invites. Cloud documents
   that the backup does not contain are kept, and are deleted only when the user explicitly opts in after the preview
   shows those counts. Rows dropped by validation or by a hard size cap fail loudly / are reported, never silently lost.
4. **One save at a time**: the manual entry form takes a submit lock, so a double tap or a slow network cannot create the
   same entry twice. A strongly similar existing entry produces a warning toast after the save.
5. **Free-text hygiene**: `sanitizeText()` strips angle brackets, bidi override marks (U+202A–U+202E, U+2066–U+2069,
   U+200E/200F, U+FEFF) and collapses whitespace, so a title cannot visually lie about its amount or hide text.
6. **Offline queue only replays cloud writes**: items queued while signed out are not stored (they would never flush);
   guest work travels through the one-time migration instead.
7. **Archive limits**: 1000 entries per monthly archive (matches the rules) and 60 archived months kept in the UI, so a
   busy month is no longer blocked and old months are not silently dropped after twelve.
8. **On-behalf entries are auditable, not blocked**: a granted member records an entry under a `memberName` of their
   choosing (a family ledger legitimately logs an expense on another member's behalf). The immutable audit record
   always attributes the action to the writing account's `uid` (`actor == request.auth.uid`), so attribution is
   traceable even when the display name is someone else's.
9. **Invite rate limiting is best-effort at the rules layer**: the `rate_limits/{uid}` throttle is written by the
   client and only bounds honest clients (~1 invite lookup/second). True abuse protection relies on invite-code
   entropy (8 chars from a 31-char alphabet) plus **Firebase App Check** and API-key referrer restrictions, which are
   deployment (Console) settings, not rule logic.

## 1b. Production Transport & Browser Hardening (Firebase Hosting headers)

`firebase.json` sends these on every response (`src/utils/deployConfig.test.ts` guards them):

1. `Content-Security-Policy` — `default-src 'self'`, no `unsafe-eval`, no `unsafe-inline` for scripts,
   `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests`. Allowed hosts are
   limited to what the app really uses: Google Fonts (styles + font files), Firebase Auth popups
   (`accounts.google.com`, `*.firebaseapp.com`, `apis.google.com`) and Firestore/Auth endpoints.
   `connect-src` also lists the font hosts because the service worker inherits the CSP and fetches fonts for its cache.
2. `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
3. `Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=(), usb=()` — voice entry and the QR
   scanner need camera/microphone; everything else is denied.
4. `Cross-Origin-Opener-Policy: same-origin-allow-popups` (keeps the Google sign-in popup working) and
   `Strict-Transport-Security`.
5. `index.html` contains no inline event handlers, so the policy needs no `script-src 'unsafe-inline'` escape hatch.

Local check: `npm run build && npm run serve:dist` serves `dist/` with exactly these headers on port 12001.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated write to `/families/{uid}/entries/{id}`
2. Unverified email write (`email_verified: false`) to `/families/{uid}`
3. Cross-tenant `list` on `/invites` (collection enumeration)
4. Privilege escalation in `/families/{familyId}/grants/{uid}` (member claiming `canDeleteEntries: true` when invite has `false`)
5. Revoked member (`active: false` or deleted grant) attempting to read/write `/families/{familyId}/entries`
6. Member with `canAddKharcha: false` attempting to create a `kharcha` entry
7. Member with `canEditEntries: false` attempting to update an entry
8. Member with `canDeleteEntries: false` attempting to delete an entry
9. Shadow field injection (`isAdmin: true`) on `FamilyEntry` or `FamilyGrant`
10. Oversized `title` (> 140 chars) or negative/zero `amount` on `FamilyEntry`
11. Client-forged `createdAt` timestamp (not `request.time`)
12. Path ID poisoning (> 128 chars or special characters) on any document ID
13. Archive with non-map entries (validation applies to all entries)
14. Member reading another member's document (inviteCode leak)
15. Re-claiming an invite for a deactivated member or after the code was rotated
16. Member appending a forged `member.*` / `backup.import` audit record
17. Reading `/archives` or `/audit` with only one of the two view permissions
