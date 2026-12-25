<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Reload-once guard for stale chunks must not be reset on every successful lazy load [medium]

Lazy-load retry reloads the page once on a missing chunk; clearing the sessionStorage flag after each success allowed repeated reloads, so keep it set for the tab.

## What went wrong
The lazy-import wrapper reloads the page when a chunk fails to load (for example after a new deploy leaves an old tab pointing at missing chunks) and records a flag in sessionStorage so it only reloads once. But after every successful chunk load, it cleared that flag. Any later chunk failure in the same tab could therefore trigger another reload, so the reload was not limited to once per tab. The fix removes the reset and only ever sets the flag, so the reload happens at most once per tab and further failures go to the ErrorBoundary. The reload is also limited to when the browser reports it is online.

## Why it matters
A reload guard that is cleared on success can let a tab reload repeatedly instead of showing the error screen. Users on an old tab after a deploy may see the page keep refreshing and lose their place, rather than getting a clear error.

## Evidence
- Commit message: "reload for a missing chunk at most once per tab"
- Diff removes writeReloadFlag(false) after a successful import and makes writeReloadFlag only set the flag
- Updated comment says the page reloads only once per tab when online, otherwise the error goes to ErrorBoundary

## Applies when
- Code reloads the page automatically in response to a failed dynamic import or chunk load
- A sessionStorage or similar flag is used to prevent repeated automatic reloads
- Changing when such a loop-guard flag is cleared

## Does not apply when
- Ordinary lazy imports with no automatic reload
- Retrying the import itself without reloading the page
- Reload flags that are meant to be per-attempt rather than per-tab

## Ways to fix
- Treat the reload guard as a once-per-tab limit: set it when reloading and do not clear it after a successful load.
- Let any failure after the guard is set propagate to the ErrorBoundary instead of reloading again.
- Keep the online check so an offline tab does not reload into a failing page.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does the automatic reload on a failed chunk load set its sessionStorage flag and never clear it after later successful loads? (load ok, then fail twice → one reload)
