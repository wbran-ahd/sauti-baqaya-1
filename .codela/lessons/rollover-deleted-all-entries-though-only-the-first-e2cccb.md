<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Rollover deleted all entries though only the first 500 were archived [high]

Monthly rollover must delete exactly the entries it archived. The ids to delete once came from all entries while archiving was capped at 500, so the overflow was lost. Today oldIds comes from archiveEntries, and a month with more than 500 entries is blocked with no ids to delete.

## What went wrong
The monthly rollover plan (buildMonthlyRolloverPlan in src/utils/rollover.ts) built its list of ids to delete from every input entry, but only the first 500 entries (MAX_ARCHIVE_ENTRIES) were ever archived. performMonthlyArchiveAndRollover then deleted every entry, so entries beyond the 500th were deleted without being archived. The fix derived the delete ids from the archived entries only. The delete set and the archive set came from two different lists, and the cap applied to only one of them. In the current code, archiveEntries is built from every current entry; the month's stale opening entry (id ending in -open) is excluded. oldIds is archiveEntries.map((item) => item.id). When the count is over MAX_ARCHIVE_ENTRIES, the plan returns blocked: true with oldIds: [] rather than archiving a truncated subset. The mistake to avoid is building the delete list from a different or larger collection than the one actually archived. That includes reintroducing a slice or cap on the archive without the same limit on oldIds, or returning a non-empty oldIds from a blocked plan.

## Why it matters
Deleting records that were never archived is a data-loss bug in a ledger rollover: entries beyond the cap were removed with no archived copy. The commit labels it a data-loss fix.

## Evidence
- Commit message: oldIds was input.entries.map(e => e.id), so performMonthlyArchiveAndRollover deleted every entry even though only the first 500 were archived; entries 501+ were deleted without being archived.
- Diff: oldIds changed to archiveEntries.map((item) => item.id).
- Tests added pin oldIds equal to the archived ids, entriesCount matching, the under-500 case and the zero-entries case; an existing 620-entry test was updated to expect oldIds.length of 500.
- Current src/utils/rollover.ts: archiveEntries maps all currentEntries, with no slice, and oldIds = archiveEntries.map((item) => item.id). When overCap (more than MAX_ARCHIVE_ENTRIES), the plan returns blocked: true with oldIds: [] and carryAmount: 0.

## Applies when
- Code archives, exports, or moves a capped or truncated subset of records and then deletes records afterward
- A delete list and an archive list are built separately in the same plan
- Changing how buildMonthlyRolloverPlan builds archiveEntries, oldIds, or the over-cap (MAX_ARCHIVE_ENTRIES) blocked path

## Does not apply when
- Everything being deleted is archived with no cap or truncation
- The deletion is unrelated to any archive or copy step

## Ways to fix
- Build the delete id list from the exact collection that was archived, after any cap or slicing, so deletion can never cover more than was saved.
- Keep records beyond the cap active rather than deleting them. The current code does this by blocking the whole rollover when there are more than MAX_ARCHIVE_ENTRIES entries and returning empty oldIds.
- Add tests with more entries than the cap that assert the delete ids equal the archived ids (or are empty when blocked), plus under-cap and empty cases.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does this change derive the ids to delete from the same collection that is archived, with any cap applied to both, so overflow entries are never deleted unarchived?
