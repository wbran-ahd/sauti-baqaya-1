<!-- Managed by Codela (usecodela.com). Edits here are replaced on the next update; remove a lesson from the Codela dashboard instead. -->

# Firestore failures rethrown into render crashed the whole app [high]

Firestore write or listen errors were rethrown into React render, unmounting the whole app; classify them into a non-fatal notice with retry, and never wipe local ledger on reload.

## What went wrong
The error reporter called a handler that always threw, caught the throw and stored it in state, and the component rethrew it during render. Any single Firestore write or snapshot-listener failure (offline, permission denied, quota, conflict) therefore reached the error boundary and replaced the whole app with an error screen. That screen's only button cleared the local offline ledger keys from localStorage and reloaded, so a transient cloud failure pushed users toward erasing their offline entries, members and saved months. The fix turned the handler into a classifier that returns a short Urdu message and a retryable flag, shows a dismissible notice, and re-subscribes snapshot listeners through a counter when the user retries. The error screen now offers a plain reload that keeps local data and puts the data wipe behind a separate confirmation. A later refactor split App.tsx into hooks. App.tsx now gets cloudErrorNotice, setCloudErrorNotice, cloudSyncNonce (the retry counter), reportFirestoreError and retryCloudSync from the useCloudErrorNotice hook (src/hooks/useCloudErrorNotice). The classifier classifyFirestoreError still lives in src/firebase.ts, and the reload and confirmed reset buttons are in src/components/ErrorBoundary.tsx.

## Why it matters
Users keep a family ledger, often with poor connectivity. A brief network drop or a permission error made the app disappear and the recovery path deleted their offline records, which risks real financial data loss.

## Evidence
- Commit message: any Firestore write or listen failure now shows a classified Urdu notice with a retry path instead of unmounting the whole app.
- Diff removes the fatalError state and the render-time throw, and replaces handleFirestoreError (which threw) with classifyFirestoreError that returns message and retryable.
- Diff changes the error screen so reload no longer removes the local entries and members keys; the reset is a separate button behind a confirm dialog.
- Diff adds a sync counter to the snapshot subscription effect dependencies so retry re-attaches the listeners.

## Applies when
- Adding or changing handling of Firestore write or snapshot-listener errors in the UI, including the useCloudErrorNotice hook and classifyFirestoreError
- Editing the error boundary or its recovery buttons
- Any recovery action that touches the locally stored offline ledger

## Does not apply when
- Genuine programming errors in render code that should reach the error boundary
- Server-side or rules code that is not part of the client error path

## Ways to fix
- Handle Firestore errors by classifying them (offline, permission, auth expired, quota, conflict, unknown) and showing a small non-blocking notice, not by throwing into render or setting fatal state.
- Offer a retry only where retrying can help, and make retry re-attach the listeners rather than reload the page.
- Keep the error screen's default action a plain reload that preserves local storage; put any data-erasing reset behind a separate, clearly labelled, confirmed action.
- Still log the full error details for diagnosis.

## Check before you finish
Answer from your diff; if the answer is no, fix it first: Does my diff keep Firestore write and listener errors out of render, handling them via classifyFirestoreError into a dismissible notice, with the error screen's default reload leaving localStorage intact? (offline → non-fatal notice)
