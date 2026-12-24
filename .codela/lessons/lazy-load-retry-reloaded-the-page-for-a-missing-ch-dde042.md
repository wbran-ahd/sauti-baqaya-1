<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Lazy-load retry reloaded the page for a missing chunk even while offline [low]

The lazy-load retry reloaded the page on any chunk import failure; it now reloads only when navigator.onLine is true and the reload flag isn't set.

## What went wrong
The lazy-import retry wrapper catches a failed dynamic import and, if the reload flag was not already set, sets it and reloads the page. The fix commit, 'don't reload for a missing chunk while offline', added a window.navigator.onLine check to that condition. Before it, a chunk failure while the browser reported itself offline still triggered a reload, so the reload guard did not consider connectivity.

## Why it matters
The team had to fix this after the fact. A reload triggered by a chunk failure while the browser reports being offline is an action the user did not ask for and is not what the retry was meant to do. Any change to the retry's reload condition has to keep connectivity in mind.

## Evidence
- Commit message: 'fix: don't reload for a missing chunk while offline'.
- Diff: the condition in the catch block of lazyWithRetry changed from `typeof window !== "undefined" && !readReloadFlag()` to also require `window.navigator.onLine`.
- The reload path still calls writeReloadFlag() and window.location.reload() only when that combined condition holds.

## Applies when
- Editing the lazy-load retry wrapper or any code that reloads the page after a failed dynamic import.
- Adding a new automatic reload or retry that fires from an error handler in the browser.

## Does not apply when
- The failure is not a failed lazy import and no automatic page reload is involved.
- Code that only reads connectivity for display and never decides on a reload.

## Ways to fix
- Gate the automatic reload on the browser reporting it is online, in addition to the existing reload-flag check.
- When changing the retry condition, keep both guards: the connectivity check and the reload-flag check.
- Do not trigger a reload from the chunk-failure handler when the browser reports it is offline.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does my diff keep navigator.onLine as a required condition before any page reload after a failed dynamic import, alongside the reload-flag check? (online true, flag unset → reload; offline → no reload)
