<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Member QR welcome screen had no exit for a signed-in owner [low]

The ?mode=member welcome screen disables the header and shows no sign-in button, so a signed-in owner had no way back to the ledger.

## What went wrong
Opening the app with ?mode=member showed the QR/invite welcome card. The header is disabled on that screen and the card had no Google button, so a signed-in owner had no control that led back to the ledger. The fix added a plain text link on the card. It removes the mode query parameter from the URL, sets the member-onboarding state to false and shows a toast. The diff renders the link only when the current user is not revoked. The layout was otherwise left alone. A later refactor split App.tsx into hooks. App.tsx now gets isMemberOnboardingUrl, isCurrentUserRevoked and handleOpenAdminMode from the useMemberSession hook. The state setter and the exit logic live in that hook, not inline in App.tsx.

## Why it matters
The commit message says the owner saw the card with no way back to the ledger. A screen with its header disabled and no other navigation leaves a signed-in user stuck on it.

## Evidence
- Commit message: a signed-in owner who opened ?mode=member saw the QR/invite welcome card with no Google button and no way back to the ledger; the header is disabled on that screen.
- Diff adds a handler that deletes the mode search parameter, updates the URL with history.replaceState, calls setIsMemberOnboardingUrl(false) and shows a toast.
- Diff adds a text link on the welcome card, rendered only when the current user is not revoked.

## Applies when
- Adding or changing a screen or mode that hides or disables the header or main navigation
- Gating screens on a URL parameter such as mode=member where the viewer may already be signed in with another role
- Adding a standalone welcome or onboarding card that has no sign-in or navigation controls

## Does not apply when
- The screen still shows the normal header or another visible way to navigate
- The screen is only reachable by people who have no other role in the app

## Ways to fix
- When a screen disables the header, give every viewer who can reach it a visible way back, including a signed-in owner or admin who arrived through a member-only link.
- Leave a mode-specific screen by clearing the URL parameter that selects it and resetting the matching state together, so the URL and the UI agree. Today that is the handleOpenAdminMode exit from useMemberSession.
- Add the exit as a small control and leave the existing layout alone.
- Check how the exit behaves for each user state the screen already branches on, such as revoked users.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does every screen I changed that hides the header still show a visible exit back to the main view for a signed-in owner or admin who arrived via a mode URL parameter?
