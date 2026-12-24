<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Do not call list methods that Firestore rules lack (e.g. .all()) in security rules [high]

Firestore rules called a nonexistent data.entries.all() on the archive create rule, so every archive create was rejected; use only rule functions that exist and test the rule.

## What went wrong
The archive create rule in the Firestore security rules called data.entries.all(...) to check that every entry had certain keys. That function does not exist in Firestore security rules. The emulator rejected every archive create with "Function not found error: Name: [all]. for 'create'". The fix removed the call and kept only the envelope checks the rules can express: the entries value is a list, its size is at most 500, and entriesCount equals the list size. Per-entry shape was left to the validation done when each entry is created under the family entries path, and the commit notes the archive is written only by the family owner. The replacement line also left a redundant condition that checks nothing more than the checks already in place, and it does not add real validation.

## Why it matters
A rule that uses an unknown function fails the whole operation, not just the check. Here every archive create was denied, so archives could not be written at all. The mistake was only caught by running the emulator, and the fix added the first rule test for archive create.

## Evidence
- Commit message: firestore.rules:204 called data.entries.all(...), a function that does not exist in Firestore security rules.
- The emulator rejected every archive create with "Function not found error: Name: [all]. for 'create'".
- The fix replaced the call with list + count == entriesCount + 500-size cap checks.
- The commit added an archive-create test: owner succeeds, entriesCount mismatch fails, non-owner fails.
- The replacement line left a redundant condition (entries is list and size >= 0) that adds no real validation.

## Applies when
- Editing firestore.rules and adding validation for list or map contents in a create or update rule
- Writing a rule that uses a method or helper you have not confirmed exists in Firestore security rules

## Does not apply when
- Changes to application code that validates entries outside the security rules
- Rule checks that use only functions already known to work, such as size(), is list, or hasAll on a map's keys

## Ways to fix
- Before using a method on a list or map in a rule, confirm it exists in the Firestore rules language; do not assume JavaScript-style helpers like all() are available.
- Run the rule against the emulator with a test for the allowed case and the denied cases, so an unknown function shows up as a failure before it ships.
- If per-element validation cannot be expressed in the rule, keep the envelope checks in the rule and rely on validation where each item is created, and say so in a comment.
- Do not leave filler conditions that look like validation but check nothing extra; remove or replace them with real checks.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does every function used in the changed firestore.rules exist in Firestore rules and have an emulator test? (a rule calling list.all() fails every create)
