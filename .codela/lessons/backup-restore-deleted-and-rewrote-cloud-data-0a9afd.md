<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Backup restore deleted and rewrote cloud data [high]

Restore overwrote cloud documents and deleted ones missing from the backup; it must upsert only rule-allowed fields, skip immutable archives, and make deletes opt-in.

## What went wrong
The old backup restore replaced cloud data with the backup's contents. It wrote whole documents over existing entries and members, including createdAt, which the rules keep immutable. It silently sliced oversize backups to a cap and then deleted the cloud rows the cap had dropped. It re-set archives that already existed, although the rules say archives can never be updated (allow update: if false), so the batch could fail. It could also fail a whole batch on invite codes owned by another member or family. The fix turned restore into an upsert: existing documents get updates limited to the fields the rules allow, new ones are created, and existing archive ids are read from the cloud first and skipped. Cloud documents absent from the backup are kept unless the user ticks an explicit delete checkbox, and that choice is recorded in the audit entry. Oversize backups are rejected with nothing written, every write path is chunked to the 500-write batch limit, and conflicting invite codes are skipped and counted. Backup and restore caps are data safety bounds, deliberately independent of how many months the UI keeps (MAX_BACKUP_ARCHIVES is not MAX_ARCHIVED_MONTHS), and export reads every archived month so a backup is not truncated to what the UI shows.

## Why it matters
Restoring a backup could erase or rewrite a family's real ledger in the cloud (entries, members, archives) without the user having asked for it. It could also fail partway because of immutable fields or other users' invite codes, leaving cloud and local data out of step.

## Evidence
- Commit message: restore no longer deletes or rewrites cloud data; documents absent from the backup are preserved unless an explicit opt-in checkbox is ticked, with counts shown in the preview.
- Commit message: the old code silently sliced oversize backups and then deleted the rows the cap had dropped; oversize backups are now rejected with { ok: false } and nothing is written.
- Diff comment: re-creating an older archive would hit `allow update: if false` and fail the whole batch, so existing archive ids are read with getDocs() and skipped.
- Diff: updates now send only the allowed fields so createdAt, createdAtMs and dateTime stay immutable; the old code used batch.set with a new createdAt over existing documents.
- Diff: every write path goes through chunkWrites() to respect the 500-write batch limit; invite codes owned by another member or family are skipped and counted.

## Applies when
- Changing backup import or restore code that writes to Firestore
- Adding any bulk write that overwrites existing documents, or deletes documents not present in an input file
- Writing to collections whose security rules forbid updating certain fields or whole documents

## Does not apply when
- Exporting a backup or reading it without writing to the cloud
- Ordinary single-entry create, edit or delete actions
- Deletes the user explicitly requested for a clearly shown set of records

## Ways to fix
- Treat restore as a merge: create missing documents, and for existing ones update only the fields the security rules permit.
- Do not rewrite immutable documents such as archives; read the real set of existing ids from the cloud, not just the live snapshot that may be capped, and skip those that exist.
- Never delete cloud data that is missing from the backup by default; make it an explicit opt-in, show counts in the preview, and record it in the audit log.
- Reject over-limit input loudly and write nothing, instead of silently truncating and then deleting what was cut.
- Send all writes in batches no larger than 500, and skip records that would collide with other owners' data instead of failing the batch.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does my diff leave cloud documents missing from the backup untouched unless an explicit opt-in delete is set, and skip immutable archives that already exist? (backup has A,B; cloud has A,B,C; no opt-in → C kept)
