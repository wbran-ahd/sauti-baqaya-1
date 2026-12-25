<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Firestore rules let members read other members' invite codes, archives and audit logs [high]

Firestore rules let any active grant read every member doc (with inviteCode), archives and audit with only one view permission, and claim stale invite codes.

## What went wrong
The Firestore rules were too permissive. Any granted member could get any member document, and every member document exposes that member's inviteCode. Archive and audit reads required only one raw view permission (jama or kharcha), although archives embed both entry types and audit records carry entry titles and member names. Members could create audit records of any action, including forged member, backup or budget records. A member claim was checked against the invite doc but not against the member's current invite code or active status, so a rotated code or a deactivated member could still be claimed from a previously shared QR. The archive entry cap in the rules was 500 while the client's cap was 1000, so the two disagreed.

## Why it matters
A family member with limited permissions could learn other members' invite codes and join as them, read ledger data they were not allowed to see, and write misleading audit history. Family financial data and the join flow are the sensitive parts of this app.

## Evidence
- Commit message: member gets limited to own member document (no inviteCode leaks); archive and audit reads require both raw view permissions; claims must match the current invite code and an active member; members may only append their own entry.*/agent.* audit records; archive cap aligned with the client (1000).
- Diff: members get changed from hasActiveGrant to isOwnMemberDoc; grantHasAnyViewPermission replaced by grantHasBothViewPermissions; audit reads made owner/admin only.
- Diff: new isValidClaimableMember checks the member exists, is active, belongs to the owner and has inviteCode equal to the claimed code; audit create restricted to an action allowlist for granted members.
- Diff: archive entriesCount and entries.size() limits changed from 500 to 1000.

## Applies when
- Editing firestore.rules for members, invites, archives, audit or grants
- Adding a new collection or field that holds secrets such as invite codes or permission data
- Changing client limits (entries per archive, archived months) that the rules also enforce
- Adding audit or log writes that a non-owner member can perform

## Does not apply when
- Changes that do not touch security rules or what a granted member can read or write
- Purely client-side UI changes that do not alter data access

## Ways to fix
- Scope member reads to the document the grant was issued for, and keep documents that contain secrets such as invite codes owner/admin-only.
- Require every raw-entry view permission when a document embeds multiple entry types; do not accept a single permission when the data holds both.
- Validate a claim against the live member record (active, same owner, current invite code) as well as the invite doc, so rotating a code or deactivating a member invalidates old QR codes.
- Restrict what non-owners may append to append-only logs with an explicit action allowlist.
- Keep numeric caps in the rules the same as the client's caps whenever either side changes.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Do the rules limit member reads to the member's own doc and check a claim's invite code against the active member's current code? (rotated code → claim denied)
