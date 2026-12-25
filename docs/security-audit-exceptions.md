# Security audit exceptions — build/CLI-only advisories

خلاصہ (اردو): یہ دستاویز اُن 9 `moderate` ایڈوائزریز کا ریکارڈ ہے جو صرف **build/CLI ٹولنگ**
(`firebase-tools`, `vite-plugin-pwa`, `workbox-build` اور اُن کے transitive حصے) میں ہیں۔ یہ کوئی بھی براؤزر
bundle میں نہیں جاتیں — پروڈکشن ڈیپنڈنسی ٹری میں `0 critical / 0 high / 0 moderate` ہے۔ اگلا جائزہ **2027-03-25**۔

| Field | Value |
|---|---|
| Status | **Accepted** (documented risk acceptance) |
| Scope | development / build / CLI dependencies only |
| Owner | repository maintainer (`wbran-ahd/sauti-baqaya-1`) |
| Last Verified | **2026-12-25** |
| Next Review Date | **2027-03-25** (90-day cadence, or earlier upon a non-breaking upstream forward fix) |
| Environment | Node `v24.22.3`, npm `12.2.2`, `main` @ `be04eb5` |

---

## 1. Verified baseline

Both commands were run on `main` @ `be04eb5` on 2026-12-25.

| Command | Result |
|---|---|
| `npm audit --omit=dev` | `found 0 vulnerabilities` — **0 critical / 0 high / 0 moderate** |
| `npm audit` (full tree) | **0 critical / 0 high / 9 moderate** (`metadata.vulnerabilities = {critical:0, high:0, moderate:9}`) |

`metadata.vulnerabilities` from `npm audit --json` (full):

```json
{ "info": 0, "low": 0, "moderate": 9, "high": 0, "critical": 0, "total": 9 }
```

**A fail-closed CI gate is already active.** `.github/workflows/ci.yml` → job `audit` runs
`npm audit --omit=dev --json` and exits non-zero when the production tree contains any `critical` or `high`
advisory. It also exits non-zero when the audit output is unusable (`if (!data.metadata) { … process.exit(1) }`),
so a broken or empty audit can never be mistaken for a clean one:

```yaml
npm audit --omit=dev --json > audit-prod.json || true
node -e '
  const data = JSON.parse(fs.readFileSync("audit-prod.json", "utf8"));
  if (!data.metadata) { console.error("audit output unusable"); process.exit(1); }
  const v = data.metadata.vulnerabilities || {};
  if ((v.critical || 0) > 0 || (v.high || 0) > 0) process.exit(1);
'
```

This exception register therefore covers **moderate findings in the development/build tree only** — the class of
finding the gate deliberately does not fail on.

---

## 2. What is being accepted

Nine packages report `moderate`. They collapse to **three GHSA advisories**, all reached through two direct
`devDependencies`.

| Package | Direct? | Affected range | Chain to root cause |
|---|---|---|---|
| `firebase-tools` | **direct (dev)** `^16.0.1` | `>=13.11.3` | via `archiver`, `exegesis` |
| `vite-plugin-pwa` | **direct (dev)** `^2.0.0` | `>=1.2.0` | via `workbox-build` |
| `workbox-build` | transitive | `>=7.4.0` | via `glob` |
| `exegesis` | transitive | `>=4.1.2` | via `glob` |
| `archiver` | transitive | `7.0.0 - 7.0.1` | via `archiver-utils`, `zip-stream` |
| `archiver-utils` | transitive | `>=5.0.1` | via `glob` |
| `zip-stream` | transitive | `6.0.0 - 6.0.1` | via `archiver-utils` |
| `glob` | transitive | `9.0.0 - 13.0.7` | root cause |
| `minimatch` | transitive | `7.0.0 - 11.0.7` | root cause |

### The three root advisories

| GHSA | Severity | Package / range | Summary |
|---|---|---|---|
| [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | moderate | `glob >=9.0.0 <13.0.7` | AbortSignal cancellation bypass allows post-timeout filesystem traversal |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | moderate | `minimatch >=7.0.0 <11.0.1` | potential denial of service via globparts amplification |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | moderate (CVSS 5.4) | `minimatch >=7.4.0 <=11.0.7` | `minimatch.escape()` output matches more or less than the literal input |

---

## 3. Why the runtime impact is zero

| Evidence | Command | Result |
|---|---|---|
| Not in the production dependency tree | `npm audit --omit=dev` | `found 0 vulnerabilities` |
| Both direct entries are dev-only | `package.json` | `firebase-tools`, `vite-plugin-pwa` live under `devDependencies` |
| Nothing in `src/` imports them | `grep -rn "firebase-tools\|vite-plugin-pwa\|workbox-build" src/ index.html vite.config.ts` | only `vite.config.ts:7 import {VitePWA} from 'vite-plugin-pwa'` — a **build-time plugin** |
| No build-tool code in the shipped bundle | `grep -rl node_modules/{glob,minimatch}/ dist` · `grep -roE "\bglob\b" dist` | `0` files · `0` occurrences (a raw `grep glob` hit is only the `globalThis` substring inside `vendor-firebase`) |
| Advisory-bearing packages absent from `dist/` | `grep -rl <pkg> dist` for `archiver`, `zip-stream`, `exegesis`, `minimatch`, `firebase-tools`, `workbox-build` | `0` files each |

`dist/` does contain `workbox-*.js` and `sw.js`, but those are the **service-worker runtime**
(`workbox-window` / `workbox-routing` etc. pulled in by the generated SW), not the `workbox-build`
package whose `glob` dependency carries the advisory.

`firebase-tools` is the CLI used by `npm run test:rules` and the deploy workflow; it never executes inside the
browser, and it is not part of the Hosting bundle.

Net effect on users' browsers: **none**. The advisories describe filesystem-traversal and denial-of-service
behaviour in a Node glob/matcher used by developer tooling; the exploitable input would have to be a path or
pattern supplied to the build/CLI itself.

---

## 4. Residual risk and compensating controls

| Risk | Assessment |
|---|---|
| Crafted glob pattern reaches the build | Build inputs are repository files only; no untrusted paths are fed to `glob`/`minimatch` from user data. |
| CI runner compromise via these advisories | CI already executes the repository's own build/test code on pull requests; these moderates add no capability the runner does not already grant. |
| A moderate is silently promoted to high/critical upstream | The `audit` gate fails on `high`/`critical` in the **production** tree, and this document's review cadence catches dev-tree escalation. |
| A dev dependency leaks into the prod bundle later | Caught by the same `npm audit --omit=dev` gate plus the `dist` greps above, which are cheap to repeat. |

---

## 5. Re-open criteria

Re-open this exception (fix or escalate immediately) if **any** of the following becomes true:

1. A `critical` or `high` advisory appears in the **production** tree (`npm audit --omit=dev` ≠ 0) — CI will fail the PR, and it must not be bypassed.
2. Any of the nine packages above becomes reachable from shipped browser code (i.e. appears in `dependencies` or in `dist/`).
3. A **non-breaking** upstream forward fix ships (`npm audit fix` without `--force`, or a transitive range bump that keeps `firebase-tools` / `vite-plugin-pwa` major versions intact) — then apply it and update this file instead of renewing the exception.
4. Upstream raises any of GHSA-3g3m-2fjr-6pw4 / GHSA-g3hv-75wg-m249 / GHSA-c859-jr93-m5j4 to `high` or `critical`.
5. The review date **2027-03-25** passes without re-verification.

Note: `npm audit fix --force` is deliberately **not** used, because it would move `firebase-tools` /
`vite-plugin-pwa` across major versions and change deploy and PWA build behaviour. Remediation belongs in a
dedicated dependency PR with its own verification, not in a security sweep.

---

## 6. How to re-verify (copy-paste)

```bash
# production tree — must stay 0/0/0
npm audit --omit=dev

# full tree — expected today: 0 critical, 0 high, 9 moderate
npm audit

# package-level detail for this register
npm audit --json > /tmp/audit-full.json
node -e 'const a=require("/tmp/audit-full.json");console.log(a.metadata.vulnerabilities)'

# prove no build-tool code ships to browsers
grep -rlE "node_modules/(glob|minimatch)/" dist | wc -l    # expect 0
grep -roE "\bglob\b" dist | wc -l                          # expect 0
```

---

## 7. Change log

| Date | Change | By |
|---|---|---|
| 2026-12-25 | Initial register: 9 moderate build/CLI-only advisories accepted; baseline verified on `main` @ `be04eb5` | maintainer |
