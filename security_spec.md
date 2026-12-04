# Security Specification — Sauti Baqaya

## 1. Data Invariants
1. Every `/families/{familyId}` document belongs strictly to `ownerUid == familyId` (verified admin/owner).
2. Invited family members can access `/families/{familyId}` ONLY if they hold an active grant document at `/families/{familyId}/grants/{request.auth.uid}` with `active == true`, and their operations on `entries` are strictly gated by their grant's boolean `permissions` (`canAddJama`, `canAddKharcha`, `canEditEntries`, `canDeleteEntries`).
3. `/invites/{inviteCode}` allows `get` only by verified users (never `list`) so invite codes cannot be enumerated or scraped. Claiming a grant at `/families/{familyId}/grants/{uid}` enforces server-side equality against the invite's `familyId`, `memberId`, `ownerUid`, and `permissions`.
4. Instant revocation: Deleting or deactivating a member's grant/member/invite immediately cuts off all Firestore reads and writes via `hasActiveGrant(familyId)`.
5. All document IDs (`familyId`, `entryId`, `memberId`, `archiveId`, `memberUid`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars; `inviteCode` must match `^[A-Z0-9\-]{4,32}$`.
6. All writes require verified Google authentication (`request.auth != null && request.auth.token.email_verified == true`), strict field allowlists (`hasAll` + `hasOnly`), and server timestamps (`request.time`).
7. No global admin exists: `isAdmin()` always returns `false`. The family owner (`ownerUid == familyId`) is the only administrator.
8. Archive entries validation applies to ALL entries in the list, not just the first one.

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
