<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Monthly rollover must be idempotent and reconcile interrupted runs [high]

Rollover used timestamped archive ids and treated an existing archive as finished, so retries duplicated data or left archived entries in the active ledger; use deterministic ids and check leftovers.

## What went wrong
The rollover built the archive id from the month key plus a timestamp, and the opening entry id from that archive id, so a retry after a partial failure created a new archive and a second carry-forward entry. The retry check treated any existing archive for the month as proof the rollover had finished and only advanced the month, so a run that stopped after saving the archive but before deleting the archived entries was never completed. Writes also overwrote existing archive and opening documents with setDoc. A stale opening entry left in the ledger could be archived and counted in the closing month's totals. The fix derives both ids from the month key alone, skips writes when the archive or opening entry already exists, excludes the opening entry from the entries being archived, and re-runs the rollover when any archived entry is still in the active ledger.

## Why it matters
A family's monthly ledger could end up with duplicate archives, doubled carry-forward balances, or old entries left in the new month. Totals and balances would be wrong and an interrupted rollover would never be finished.

## Evidence
- Commit message: "Make rollover archive/opening ids deterministic, reconcile interrupted rollovers, and exclude stale opening entries on retry"
- Diff: archive id changed from `${monthKey}-${now}` to the sanitized month key, and opening id to `${base}-open`
- Diff: new hasPendingArchivedEntries check, so an existing archive only skips the rollover when none of its entries remain in the active ledger
- Diff: saveArchive, saveEntry and commitAtomic now call getDoc and skip writing documents that already exist
- Diff: the plan filters out the opening entry id before building archive entries and totals

## Applies when
- Changing the monthly archive and rollover flow or its retry and auto-run checks
- Writing multi-step cloud operations (save archive, save opening entry, delete old entries, advance month) that can stop partway
- Generating ids for documents that a retry may write again

## Does not apply when
- Creating ordinary ledger entries where each save is meant to be a new record
- Changes that do not touch rollover, archives or their ids

## Ways to fix
- Derive ids for archives and carry-forward entries from stable inputs such as the month key, never from the current time or a random value, so a retry targets the same documents.
- Do not treat the existence of the archive alone as completion; also confirm the archived entries are gone from the active ledger and finish the remaining steps if they are not.
- When retrying, keep already saved immutable archive and opening documents instead of overwriting them, and exclude any stale opening entry from the month being archived and its totals.
- Keep the delete step tied to exactly the entries that were archived.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: If the rollover is interrupted after saving the archive and re-run, does it reuse the same archive and opening ids and still delete leftover entries? (retry → one archive)
