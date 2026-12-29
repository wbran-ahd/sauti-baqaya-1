# Runbook — P0-4 composite index IAM grant and fallback removal

| Field | Value |
|---|---|
| Status | **`PENDING_OWNER_ACTION`** — needs project IAM (owner) and a follow-up code PR |
| Owner | repository owner with `roles/owner` or `roles/resourcemanager.projectIamAdmin` on `family-ai-management` |
| Related | ADR [0002](../adr/0002-resolved-findings-and-firebase-invariants.md), `.github/workflows/deploy-rules.yml`, `src/hooks/useFamilyCloudSync.ts` |

## 1. Why this is open

The archives listener runs:

```ts
query(archivesCol, where("ownerUid", "==", familyId), orderBy("archivedAtMs", "desc"), limit(MAX_ARCHIVED_MONTHS))
```

That needs a composite index, declared in `firestore.indexes.json`:

```json
{
  "collectionGroup": "archives",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "ownerUid", "order": "ASCENDING" },
    { "fieldPath": "archivedAtMs", "order": "DESCENDING" }
  ]
}
```

`firebase.json` already references the file (`"firestore": { "rules": "firestore.rules", "indexes": "firestore.indexes.json" }`). The problem is the **deploy identity lacks `roles/datastore.indexAdmin`**, so the indexes step in `deploy-rules.yml` runs with `continue-on-error` and only warns. The app hides the gap with an **unbounded fallback listener** (`useFamilyCloudSync.ts`, `isMissingIndexError` branch), which works but re-downloads history and raises cost/latency.

## 2. Identify the deploy identity (no secrets printed)

- Open the latest **Deploy Firestore rules and indexes** run → step *Write service account key* prints a notice:
  `Rules deploy identity: project …, service account <SA_EMAIL>`.
- Or read only the email from the key file you already hold:
  ```bash
  node -e "console.log(require(process.argv[1]).client_email)" /secure/path/service-account.json
  ```
  Never `cat` the key file; never paste it into a PR or chat.

If the project deploys with `FIREBASE_TOKEN` instead of a service account, the grant applies to the **user account** behind that token (`--member="user:<email>"`).

## 3. Grant the least-privilege role (OWNER)

```bash
gcloud projects add-iam-policy-binding family-ai-management \
  --member="serviceAccount:<SA_EMAIL>" \
  --role="roles/datastore.indexAdmin"
```

Notes:

- `roles/datastore.indexAdmin` manages composite indexes only; do not grant `roles/datastore.owner` or `roles/owner`.
- If the project enforces IAM conditions, scope the binding to the `family-ai-management` project.

## 4. Confirm the index is READY

```bash
gcloud firestore indexes composite list --project family-ai-management
```

Expect the archives index with:

- collection group `archives`, query scope `COLLECTION`
- fields `ownerUid ASC`, `archivedAtMs DESC`
- **`STATE = READY`** (a new index can take minutes to hours on a real dataset)

Console equivalent (OWNER): **Firestore → Indexes → Composite** → confirm the same definition is `Enabled`.

## 5. Re-run the index deploy (OWNER)

Actions → **Deploy Firestore rules and indexes** → *Run workflow* (`workflow_dispatch`). The *Deploy Firestore indexes* step should now succeed instead of printing the `roles/datastore.indexAdmin` warning.

## 6. Follow-up code PR — remove the unbounded fallback

Do this **only after** step 4 is `READY` and step 5 is green. Acceptance criteria for that PR:

- [ ] Add a fallback-hit counter first (e.g. `fallbackArchivesReads` through the existing `observability`/sync-event path) and ship it; confirm **zero hits for 24 h**.
- [ ] Remove `unlimitedArchivesQuery`, `usedUnlimitedFallback`, and the `isMissingIndexError` branch from `useFamilyCloudSync.ts`; keep only the `orderBy + limit` query.
- [ ] On a genuine index error, fall back to the **non-fatal notice + retry** path (P0-5), never an unbounded read.
- [ ] Add a unit test that the index-serving query is built (extract a pure `buildArchivesQuery(collection, familyId)` helper if needed so it can be tested without the Firestore SDK).
- [ ] Deploy and watch Firestore for 24 h: no `failed-precondition` for the archives query.

## 7. Rollback

- If fallback removal causes `failed-precondition`: `git revert <sha>` and merge; the fallback listener returns on the next deploy.
- If the IAM grant is wrong: remove the binding with
  `gcloud projects remove-iam-policy-binding …` (owner), which does not delete an already-built index.

## 8. Exit criteria (`PENDING_OWNER_ACTION` → closed)

- [ ] IAM binding present for the deploy identity.
- [ ] `gcloud firestore indexes composite list` shows the archives index `READY`.
- [ ] Index deploy step green (no warning).
- [ ] Fallback removed, counter at zero, 24 h without `failed-precondition`.
