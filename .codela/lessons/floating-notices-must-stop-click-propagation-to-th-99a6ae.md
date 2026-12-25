<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Floating notices must stop click propagation to the root close-panel handler [low]

The root div's onClick closes the open ledger panel on any unstopped click; new floating notices or overlays must call stopPropagation or dismissing them closes the panel.

## What went wrong
The app shell has a root div whose onClick handler (handleCloseCard) closes the active tab on any click that is not stopped as it bubbles up. The ledger card, footer and every modal stop propagation, but the two role=alert floating notices (Firebase config notice and cloud-error notice) did not. Pressing the dismiss button on either notice therefore bubbled to the root and also closed the ledger panel open underneath. The fix added an onClick that calls stopPropagation on both notice containers, matching the pattern used elsewhere in the shell.

## Why it matters
Users who dismiss a warning lose the ledger panel they were working in, so a routine dismissal of a config or cloud error notice unexpectedly changes what they see and may interrupt entry or review.

## Evidence
- Commit message: the root div onClick closes activeTab on any click not stopped on its way up; the two role=alert notices did not stop propagation, so pressing ✕ also dismissed the ledger panel.
- Diff adds onClick={(e) => e.stopPropagation()} to both the config notice and cloud-error notice containers.
- Regression test in Playwright opens the ledger panel, dismisses the config notice, asserts the panel is still open; it fails on the previous commit and passes after the fix.

## Applies when
- Adding a new floating notice, toast, banner, popover or overlay rendered inside the app shell beneath the root click-to-close handler
- Editing the notice containers or the root close handler in the main app component
- Adding clickable elements outside the ledger card, footer or modals

## Does not apply when
- The element is rendered inside a container that already stops propagation, such as the ledger card, footer or a modal
- The element is intentionally meant to close the open panel when clicked
- Changes that do not add interactive UI under the root click handler

## Ways to fix
- Give every new floating or fixed-position interactive container the same stop-propagation click handler the rest of the shell uses, so clicks on it don't reach the root close handler.
- When adding an overlay, check how the root click handler decides to close the panel and confirm the new element is covered.
- Cover the interaction with a browser-level test that opens the panel, interacts with the new element and asserts the panel is still open, since the repo has no DOM unit-test harness.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does every new floating notice or overlay outside the card, footer and modals stop click propagation to the root close handler? (click ✕ on notice → panel stays open)
