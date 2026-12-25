<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# First-run Firestore queries ran before the family document existed, so rules rejected them [high]

Firestore subcollection rules resolve the parent families/{uid} via get(); queries before that doc exists are rejected, so create it first or let owner rules use familyId.

## What went wrong
The first-run cloud sync ran queries on entries, members and archives for a family before its families/{uid} document existed. The commit message and the code comment say subcollection rules resolve the parent through get(), so a query on a family without its document is rejected. That rejection threw inside the sync's try block, so the whole first-run initialisation, including moving a guest ledger up and creating the family document, was skipped. The fix checks the family snapshot first and creates the document (or uploads the guest ledger) before any subcollection query, and runs those queries only when the document already exists. It also changes archive and audit read rules, plus the grants list rule, to use an owner check based on familyId itself rather than one that needs the parent document.

## Why it matters
A brand-new signed-in owner could end up with no family document and no guest ledger migration, so cloud sync never started for them. Their local data would not reach the cloud account.

## Evidence
- PR title: create families/{uid} before first-run queries
- Code comment: every subcollection rule resolves the parent through get(), so a subcollection query on a family without its document is rejected and the whole first-run initialisation used to be skipped
- Rules comment: a first-run query would otherwise fail with an evaluation error before families/{uid} has been created
- Old code ran three getDocs queries before deciding whether to create the family document or upload the guest ledger

## Applies when
- Code queries or lists Firestore subcollections for a family or user that may not have its parent document yet
- Editing Firestore rules for subcollections that look up the parent document with get()
- Changing first-run, sign-in or guest-ledger migration order in cloud sync

## Does not apply when
- The parent document is already guaranteed to exist before any subcollection access
- Rules for a subcollection do not depend on reading the parent document

## Ways to fix
- On first run, read the parent family document and create it (or upload the guest ledger, which creates it) before running any subcollection query.
- Run subcollection existence queries only when the parent document is known to exist.
- Where the owner is identifiable from the path id itself, write the owner rule on that id so reads do not need the parent document.
- Test first-run sync for a brand-new account against the Firestore emulator and its rules, not only with pre-seeded data.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does first-run sync create or confirm the families/{uid} document before any entries, members or archives query? (new account with no family doc → create doc, then query)
