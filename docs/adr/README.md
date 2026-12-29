# Architecture Decision Records (ADR)

**خلاصہ (اردو):** یہ فولڈر پروجیکٹ کے اہم تکنیکی فیصلوں کا ریکارڈ ہے — ہر ADR میں سیاق، فیصلہ، مسترد شدہ متبادل، اور یہ کہ فیصلہ **کہاں نافذ** ہوتا ہے، درج ہے۔ مقصد یہ ہے کہ کوئی نیا ریویور طے شدہ بات دوبارہ نہ چھیڑے اور کوئی گیٹ خاموشی سے نہ ہٹائے۔

An ADR records **why** a decision was made and **where it is enforced**. Keep each one short; when a decision changes, add a new ADR and mark the old one `Superseded by NNNN` instead of rewriting history.

## Index

| ADR | Title | Status | Date | Related work |
|---|---|---|---|---|
| [0001](0001-quality-gates-and-static-analysis.md) | Quality gates and static analysis | Accepted | 2026-12-29 | P1-1, P1-4, P1-5, P1-7, P2-1 |
| [0002](0002-resolved-findings-and-firebase-invariants.md) | Resolved findings and Firebase invariants | Accepted | 2026-12-29 | P0-1, P0-2, P0-3, P0-4, P0-5, P1-2, P3-1 |

## Conventions

- One decision per file, named `NNNN-kebab-title.md`.
- `Status` is one of `Proposed`, `Accepted`, `Superseded by NNNN`, `Deprecated`.
- Never delete an ADR; supersede it.
- Every factual claim points at a command, a file, or a test that proves it. Unverified items are labelled `NOT VERIFIED` with the reason.
- Owner-only actions are labelled `PENDING_OWNER_ACTION` and linked to a runbook under [`docs/runbooks/`](../runbooks/).
