<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Demo invite codes shipped in source were seeded as live family invites [high]

Invite codes shipped in source and seeded as real invite docs let anyone with the repo join a family; issue random per-family codes, and keep update rules separate from create-only checks.

## What went wrong
Demo member invite codes that lived in the shipped ledger source (a small guessable space, about 9,000 values for the old random format) were written into the live invites collection when a family was first seeded. Anyone who could read the repo could therefore join a family. New members also got a code with only four random digits. Separately, the Firestore rules reused the create-only validators for updates. Those validators demanded createdAt == request.time, so every entry edit and every member permission update was rejected. The member-permission sync also rewrote createdAt, which the update rules do not accept. The fix issues a random code per family from a crypto source, rotates legacy demo codes on load, splits the validators into field checks (shared) and create-only wrappers, and adds an emulator test suite for the rules.

## Why it matters
The first problem was a real access leak: a stranger could join a family's private ledger using a code found in the source. The second broke core features: editing entries and updating member permissions always failed for users. Without rule tests neither problem was caught before release.

## Evidence
- Commit message: demo invite codes shipped in ledger.ts were seeded as live /invites docs, so anyone with the repo could join a family.
- Commit message: entry edits and member permission updates always failed because create-only validators demanded createdAt == request.time.
- Diff: the old member invite code was SB-FAM- plus a 4-digit random number; it is replaced by an 8-character code drawn from crypto.getRandomValues.
- Diff: the member permission sync no longer writes createdAt, because the rules accept only the old value on update.
- Diff: the commit adds an emulator test suite for the rules, covering the invalid payloads and the invite-claim paths.

## Applies when
- Code seeds or provisions invite codes, tokens or access grants as real records in a shared backend
- Example or demo data in the source tree contains credentials, codes or ids that grant access
- Firestore rules or other validators are shared between create and update paths and include server-time or immutability checks
- Code rewrites fields on an existing document that the update rules require to stay unchanged

## Does not apply when
- Demo codes are used only in a local or emulator environment and are never written to a deployed backend
- Validators have no create-only conditions such as createdAt == request.time
- The change is unrelated to access codes or security rules

## Ways to fix
- Never write codes or ids that ship in source into the live backend; generate an unguessable random code per family or member at provisioning time, using a cryptographic random source.
- Rotate or remove already-provisioned legacy demo codes so old leaked values stop granting access.
- Split rule validators into shared field checks and create-only wrappers, so update rules reuse the field checks and enforce immutability separately.
- Make client update writes leave immutable fields such as createdAt untouched.
- Cover create, update and invite-claim paths in rules tests against the emulator, including invalid payloads.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Do invite codes come from a random generator at provisioning time, and do update rules avoid create-only checks like createdAt == request.time? (edit entry → accepted)
