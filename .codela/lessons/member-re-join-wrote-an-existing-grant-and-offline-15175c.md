<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Member re-join wrote an existing grant, and offline member changes skipped invites and grants [medium]

A member's setDoc on an existing grant is an update that only the owner may do; offline member changes must also queue invite and grant writes.

## What went wrong
The fix shows two gaps. (1) When a member joined from a new device, the join code called setDoc on the grant doc keyed by their uid. If that grant already existed, setDoc became an update, which per the code comment only the owner may perform. The fix reads the grant first. It creates the grant only when missing, reuses an active grant and its stored permissions, and for a deactivated grant deletes and re-creates it. That delete and re-create is caught, and the member is treated as revoked if it fails. (2) Offline member add, permission change, toggle and delete queued only the members doc. The invite and grant docs stayed stale after reconnect. The fix queues invite and grant writes too. Grant replay finds grants by memberId, because the owner's device does not know the member's Firebase uid. A failed queue item also got a backoff deadline, so it retries later rather than in a tight loop.

## Why it matters
Without the fix, a member re-joining on a second device could be refused at the grant write. Offline owner edits (permission changes, deactivation, deletion) never reached the invite or grant docs. A removed or restricted member could keep stale access, or a new member's invite would not exist.

## Evidence
- Commit comment in useMemberSession: re-joining from a new device must not write an existing grant, because setDoc would become an update, which only the owner may perform.
- Commit comment in the queue replay: grants are keyed by the member's Firebase uid, which the owner's device does not know, so replay resolves them by memberId.
- Commit message: offline queue now carries invite and grant writes for member add, permissions, toggle and delete, with exponential backoff retry.
- Commit message: reuse an existing active grant instead of updating it, and revive a deactivated grant only while the member is still active.

## Applies when
- Code writes to a Firestore doc that may already exist, using setDoc, under rules that treat updates differently from creates or by role
- Code changes members, permissions, active state or invite codes while offline or through the sync queue
- Code adds a queue collection whose doc ids the writing device cannot know

## Does not apply when
- The write is made by the owner, who may update grants and invites
- The doc is always created fresh and no rule distinguishes create from update
- The change is unrelated to member invites, grants or the offline queue

## Ways to fix
- Before a member-side write to a doc keyed by their own uid, read it first. Create it only if missing, reuse it if active, and handle the deactivated case explicitly with a failure path that shows access as revoked.
- Whenever an owner action changes a member's state, update every doc that mirrors it (member, invite, grant) in both the online and the offline path.
- For queued writes to docs whose ids the device does not hold, resolve them by a field the device does know, such as memberId.
- Retry failed queued items with a backoff deadline rather than immediately and repeatedly.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does a member-side setDoc on a grant first read it, and do offline member edits also queue invite and grant writes? (grant already exists → no setDoc)
