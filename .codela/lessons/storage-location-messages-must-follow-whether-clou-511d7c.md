<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Storage-location messages must follow whether cloud storage is actually in use [low]

With the placeholder Firebase config the app keeps everything in localStorage; text saying data is saved in the cloud must follow IS_FIREBASE_CONFIGURED, and toasts also canWriteCloud.

## What went wrong
With the placeholder Firebase config the app keeps everything in localStorage, but the ledger UI still promised cloud storage. The new-month hint said the previous record would be archived in the cloud, the archive section header said 'saved cloud record', and both rollover toasts said the month was saved in the cloud. The wording was fixed and never depended on the configuration. The fix made each string follow IS_FIREBASE_CONFIGURED. The rollover toast also requires the hook's own canWriteCloud (signed in and email verified) before it mentions the cloud, and otherwise says the month is saved on this device.

## Why it matters
In local-only mode the ledger told users their records were saved in the cloud, so the screen misstated where their data was kept.

## Evidence
- Commit message: with the placeholder Firebase config the app keeps everything in localStorage, yet the ledger still promised cloud storage.
- Three places were affected: the new-month hint in LedgerDetailCard, the archive section header, and both rollover toasts.
- The fix gates each string on IS_FIREBASE_CONFIGURED; the rollover toast also requires canWriteCloud.
- The useBackupTransfer partial-sync toast was left alone because it sits inside the signed-in and email-verified block, and useAuthSession never sets a user when Firebase is not configured.

## Applies when
- Adding or editing user-facing text (labels, hints, toasts, headers) that says where data is saved, archived, synced or backed up
- Writing a message in code that can run when Firebase is not configured or the user cannot write to the cloud

## Does not apply when
- The message is only reachable inside a block that already requires a signed-in, email-verified user, which is only set when Firebase is configured
- The text does not mention where data is stored

## Ways to fix
- Pick storage wording from IS_FIREBASE_CONFIGURED, and from the hook's canWriteCloud when the message is about an action that just happened.
- Use the local wording already used in the app (saved on this device) instead of cloud wording when cloud storage is not in use.
- When adding a storage message, check whether it can appear in local-only mode before leaving the cloud wording fixed.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does every new message that says data is saved in the cloud depend on IS_FIREBASE_CONFIGURED (and canWriteCloud for toasts), with local wording otherwise? (no Firebase config → 'on this device')
