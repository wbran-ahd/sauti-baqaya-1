<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Archive listener downloaded full history on every open; bound reads and ship the index [medium]

Each archive document embeds a whole month of entries, so an unbounded archives listener re-downloaded all history; limit to newest months and deploy the composite index with a fallback.

## What went wrong
The family archives listener queried only by ownerUid with no ordering or limit. Each archive document embeds every entry of its month, so every app open re-downloaded the family's complete history, and the UI only shows the newest months. The fix orders by archivedAtMs descending and limits to the maximum shown months. That query needs a composite index (ownerUid + archivedAtMs), so the index was added to the indexes file and the rules deploy workflow was changed to also deploy indexes. Because a freshly deployed index can still be building, the listener falls back to the old unbounded query on a failed-precondition missing-index error instead of dropping archives. The same change also parsed Firestore documents into typed values instead of any casts.

## Why it matters
Users reopening the app pay for downloading and processing every past month on each start, which grows with history (slower loads, more Firestore reads). A bounded query without a deployed index would instead fail and show no archives at all.

## Evidence
- Commit message: bound archive reads, add indexes; code comment says an unbounded listener re-downloaded the family's complete history on every app open.
- Diff adds orderBy("archivedAtMs", "desc") and limit(MAX_ARCHIVED_MONTHS) to the archives query.
- firestore.indexes.json went from empty to a composite index on archives (ownerUid ascending, archivedAtMs descending).
- verify-fixes adds a check that the rules workflow also deploys firestore:indexes.
- Fallback to the unbounded query when the error is failed-precondition mentioning an index, because a new index may still be building.

## Applies when
- Adding or changing a Firestore listener or query over archives or other documents that embed large amounts of data
- Adding orderBy together with a where on another field, which needs a composite index
- Changing what the deploy workflow ships for Firestore rules or indexes

## Does not apply when
- Queries on small collections that are already bounded by a limit and need no composite index
- Single-field equality queries that need no new index

## Ways to fix
- Bound listeners over archive documents to the newest months the UI can actually show, ordering by the archive timestamp and applying a limit.
- Whenever a query adds ordering on a different field than its filter, add the matching composite index to the indexes file and make sure the deploy workflow publishes indexes, not just rules.
- Handle the window while an index is still building by falling back to a broader read once on a missing-index error, rather than showing nothing, and keep the fallback to a single attempt.
- Parse snapshot documents into typed values through small conversion helpers instead of any casts.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does every archive query that orders by another field have limit(), a matching entry in the indexes file deployed by the workflow, and a one-time missing-index fallback?
