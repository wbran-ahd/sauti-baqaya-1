<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Cloud backup restore silently dropped entries past a fixed cap and wrote documents one at a time [high]

Backup import to Firestore sliced entries to 200 and members to 50, silently losing the rest; restore must write everything in chunks of at most 500 per batch.

## What went wrong
The backup import wrote restored data to the cloud with one setDoc call per document, and cut the lists with slice(0, 200) for entries and slice(0, 50) for members. A backup with more records than that was only partly restored to the cloud, with no error. The fix removed the slices, split entries into chunks of 500 (the Firestore writeBatch limit), committed one batch per chunk, and used a single batch each for members and archives, on the assumption that those lists are small. It also added a toast telling the user the cloud sync did not finish but the data is still local and they can retry. The same commit added an already-archived check and an idempotency key so the month rollover cannot advance a month that was already saved. A later refactor split App.tsx into hooks: the backup import (handleConfirmBackupImport) now comes from the useBackupTransfer hook and the rollover flow from the useMonthlyRollover hook, both called from App.tsx. The 500-write limit (MAX_ATOMIC_ROLLOVER_WRITES) and rolloverIdempotencyKey live in src/utils/rollover.ts.

## Why it matters
This is a family ledger app, and restoring a backup is how people recover their financial records. If a restore quietly keeps only the first 200 entries, the rest of the ledger is missing from the cloud copy and nobody is told. A restore that fails halfway with no message is just as bad. Running a month rollover twice would archive or advance the same month again.

## Evidence
- Removed code: `for (const item of restored.entries.slice(0, 200))` and `restored.members.slice(0, 50)`, each with a sequential `await setDoc(...)`.
- Added code: entries split with `entryBatchSize = 500`, one `writeBatch(db)` per chunk, then `await batch.commit()`.
- The catch block for the failed restore sync gained a toast saying the cloud sync did not complete, that all data is still available locally, and that the user can retry.
- Rollover now blocks over-cap months instead of partially applying them, and logs a new audit action `archive.rollover.blocked`.
- Both the automatic and the manual rollover now check `archivedMonths` for the closing month and pass `rolloverIdempotencyKey(...)`.
- The commit message mentions explicit 500-write-batch handling for backup import and monthly rollover, idempotency keys and best-effort revert on failure.

## Applies when
- Code writes many Firestore documents in one operation, such as backup restore, import or month rollover (now in the useBackupTransfer and useMonthlyRollover hooks and src/utils/rollover.ts).
- A list is truncated with slice or a hard-coded cap before being written to storage.
- A user-triggered or automatic action that advances or archives a month could run twice for the same month.

## Does not apply when
- Writing a handful of documents whose count is bounded by design and well under the batch limit.
- Local-only state changes that never touch Firestore.
- Pure UI changes such as the confirmation modal's markup or styling.

## Ways to fix
- Never cap restored data with a fixed slice; write all of it, and reject the file with a clear message if it exceeds a limit you deliberately choose.
- Split large writes into chunks of at most 500 operations per writeBatch and commit each chunk, instead of one write per document.
- Do not assume the member or archive lists stay small; chunk them with the same helper as entries.
- On any failed cloud write, tell the user plainly what did and did not sync and that retrying is safe.
- Guard rollover and similar one-time transitions with an already-done check and a stable idempotency key so repeats do nothing.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does this change write every restored record in chunks of at most 500 per writeBatch, with no slice or fixed cap truncating entries, members or archives before the write?
