<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Clear ?mode=member from the URL when leaving member onboarding [medium]

The ?mode=member query parameter stays in the address bar after join, exit or leave unless removed; resetting the in-memory onboarding flag alone is not enough.

## What went wrong
The app shows the QR welcome screen for a ?mode=member link. After a QR join, exiting the member session to admin mode, or leaving the family, the parameter stayed in the address bar. A refresh therefore brought the QR welcome screen back. Opening admin mode was the only place that stripped the parameter, and it did so with inline code. The fix moved that into one shared helper. The helper deletes the mode parameter and calls history.replaceState, so the page does not reload and the UI does not change. It is now called from both QR join paths, exit-member-session, leave-family and open-admin-mode. Exit and leave also now reset the onboarding-URL flag, which the join paths already did. A later refactor split App.tsx into hooks. App.tsx now gets isMemberOnboardingUrl, handleQrDecoded, handleExitMemberSession, handleLeaveFamily and handleOpenAdminMode from the useMemberSession hook. The onboarding-URL state setter and these exit paths live in that hook, not inline in App.tsx.

## Why it matters
Screen state that comes from the URL survives a refresh even after the in-memory state has changed. Someone who has joined, left, or switched back to admin mode sees the QR welcome screen again after refreshing, which does not match the state they just set.

## Evidence
- Commit message: a joined member session, the admin-mode exit and leaving the family all kept the member query parameter in the address bar, so a refresh brought the QR welcome screen back.
- Diff: new clearMemberModeQueryParam helper deletes the mode search param and calls window.history.replaceState without reloading.
- Diff: the helper is called after both successful QR join paths, in handleExitMemberSession, in the leave-family handler and in handleOpenAdminMode, which previously did this inline.
- Diff: setIsMemberOnboardingUrl(false) added to the exit-member-session and leave-family handlers.

## Applies when
- Adding or changing a flow that moves the user out of the ?mode=member onboarding state, such as joining, leaving, exiting a member session or switching to admin mode (handled in the useMemberSession hook used by src/App.tsx)
- Adding a new place that sets the in-memory onboarding-URL flag to false
- Any screen whose visibility is derived from a URL query parameter at load time

## Does not apply when
- Changes that do not touch the member-link onboarding state or the mode query parameter
- Purely visual changes to the welcome screen

## Ways to fix
- Whenever code leaves the member-onboarding state, remove the mode query parameter from the address bar as well as resetting the in-memory flag.
- Reuse the single shared helper that strips the parameter with history.replaceState instead of writing the URL logic inline again.
- Strip the parameter without a page reload and without changing the UI, as the existing helper does.
- When adding a new exit path from member onboarding (in or alongside the useMemberSession hook), call the shared helper and reset the onboarding-URL flag there too.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does every path that leaves member onboarding, including any new exit or join path, both reset the onboarding-URL flag and call the shared helper that removes ?mode=member via history.replaceState? (join, exit, leave → all call it)
