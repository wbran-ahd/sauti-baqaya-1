<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Session loss must not purge the offline sync queue [high]

Clearing local state when the signed-in user disappears also deleted queued offline writes; keep the queue on expired or revoked sessions, purge only on sign-out or account switch.

## What went wrong
The cleanup that removes the previous account's data from localStorage ran whenever the signed-in user became null. It also deleted the offline sync queue, so a session that expired or was revoked wiped edits made offline before they could be flushed. The fix gives the purge a keepSyncQueue option. The auth listener and the ledger store pass it when the user disappears unexpectedly. An explicit sign-out still purges fully, and a switch to a different account purges everything, including the previous account's queued writes.

## Why it matters
Family members who edit the ledger offline and then have their session expire would silently lose those entries. This is real data loss. Never purging, on the other hand, would expose one account's queued writes to the next person on a shared device.

## Evidence
- Commit message M2: keep the offline sync queue when a session expires or is revoked; still purge fully on explicit sign-out and on account switch.
- purgeCloudDerivedLocalState gained keepSyncQueue (default false); the removal of the sync queue key is now conditional on it.
- useAuthSession now calls purgeCloudDerivedLocalState(true) when the user goes null and a full purge when the uid changes to a different account.
- The code comment says edits made while offline would be discarded before they could ever be flushed, and that queued writes flush when the same account signs back in.

## Applies when
- Changing sign-out, session-expiry or auth-state handlers that clear localStorage
- Adding new cloud-derived local keys to the purge
- Touching the offline sync queue lifecycle

## Does not apply when
- The user explicitly signs out
- A different account signs in on the same device
- Code that never touches the local purge or the sync queue

## Ways to fix
- Tell apart an explicit sign-out, an unexpected session loss (expired or revoked) and an account switch, and give each its own purge behaviour.
- On unexpected session loss, keep the queued offline writes so they can flush when the same account signs back in.
- On explicit sign-out and on account switch, purge everything including the queue, so a shared device does not expose or replay the previous account's data.
- When adding another auth-state handler that purges, apply the same distinction there, since the purge is called from more than one place.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: When the user becomes null without an explicit sign-out, does the purge keep the offline sync queue, while sign-out and account switch still clear it? (token expired → queue kept)
