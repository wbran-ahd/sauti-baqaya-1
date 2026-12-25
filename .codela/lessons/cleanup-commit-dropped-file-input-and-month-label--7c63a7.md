<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Cleanup commit dropped file input and month-label save, failing browser tests [medium]

A cleanup commit left gallery upload with no file input (its ref sat on the manual-code text box) and stopped saving the month label locally; browser tests failed and deploy never ran.

## What went wrong
The commit message says a prior 'hygiene' commit dropped the small-screen invite-code input and its file picker, leaving gallery upload dead, and stopped persisting the month label. The Pages browser tests then failed and the deploy never ran. In the pre-fix QR scanner panel, the ref used to open the file picker was attached to the manual-code text input, with no file input element, so the gallery button had nothing to open. The fix added a hidden image file input bound to that ref. It also made the manual-code box a real form with a submit button. It also added back an effect in the app that writes the month key and label to local storage when no user is signed in. Cleanup that looks like tidying removed or rewired behaviour that the browser tests exercise.

## Why it matters
The broken build blocked the deploy, so nothing shipped until the behaviour was restored. Gallery QR upload was dead, and the month label was no longer saved locally for the signed-out case.

## Evidence
- Commit message: the hygiene commit 'dropped the small-screen invite-code input (and its file picker, which left gallery upload dead) and stopped persisting the month label, so the Pages browser tests failed and the deploy never ran.'
- Diff: ref={fileInputRef} was on the manual-code type="text" input; the fix moves it to a new hidden type="file" accept="image/*" input.
- Diff: the manual code entry becomes a form with a submit button, and the code is only passed on after trimming and a non-empty check.
- Diff: a new effect in App writes monthKey and label to the monthMeta storage key when there is no user.

## Applies when
- Tidying or refactoring the QR scanner panel, manual invite-code entry or gallery upload
- Removing effects that write to local storage, such as the month label, or components that look unused
- A ref is shared or reassigned between elements, such as one used to open a file picker
- The change is a cleanup that is not meant to alter behaviour but touches UI controls or saved state

## Does not apply when
- The feature is deliberately removed and the browser tests and flows that use it are updated in the same change
- The change does not touch input elements, refs or persisted local state

## Ways to fix
- Before deleting an input, effect or ref in a cleanup, search for what uses it, including the browser tests and the buttons that click through the ref.
- Keep a dedicated hidden file input for the gallery picker, and never point the picker's ref at another element such as the manual-code text box.
- Keep the manual invite-code entry reachable and submittable, with the empty-code error preserved.
- Keep the effect that saves the month label for signed-out use, or confirm that nothing reads it before removing it.
- Run the Pages browser tests locally after the cleanup, since a failure blocks the deploy.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does the diff keep a real file input behind the gallery picker's ref, the manual invite-code form, and the saved month label, with browser tests passing? (picker ref on a text box → no)
