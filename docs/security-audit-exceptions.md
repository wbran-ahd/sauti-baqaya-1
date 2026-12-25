# Security audit exceptions — build/CLI-only advisories

خلاصہ (اردو): یہ دستاویز اُن 9 `moderate` ایڈوائزریز کا ریکارڈ ہے جو صرف **build/CLI ٹولنگ**
(`firebase-tools`, `vite-plugin-pwa`, `workbox-build` اور اُن کے transitive حصے) میں ہیں۔ یہ کوئی بھی براؤزر
bundle میں نہیں جاتیں — پروڈکشن ڈیپنڈنسی ٹری میں `0 critical / 0 high / 0 moderate` ہے۔
GitHub Dependabot کے **2 moderate alerts** (default branch) الگ سے سیکشن 7 میں درج ہیں — وہ بھی dev/build-only ہیں۔
اگلا جائزہ **2027-03-25**۔

| Field | Value |
|---|---|
| Status | **Accepted** (documented risk acceptance) |
| Scope | development / build / CLI dependencies only (§7 also covers the 2 GitHub Dependabot alerts) |
| Owner | repository maintainer (`wbran-ahd/sauti-baqaya-1`) |
| Last Verified | **2026-12-25** |
| Next Review Date | **2027-03-25** (90-day cadence, or earlier upon a non-breaking upstream forward fix) |
| Environment | Node `v24.22.3`, npm `12.2.2`, `main` @ `6c5fe81` (first verified at `be04eb5`) |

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
`devDependencies`. GitHub Dependabot's default-branch alerts (§7) surface the same advisories from the same
database; this section stays the source of truth for the package-level detail.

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

## 7. GitHub Dependabot moderate alerts (default branch)

GitHub reports **2 moderate Dependabot alerts** on the default branch. They are **not** a contradiction of the
`npm audit --omit=dev` baseline — the two tools answer different questions:

| | `npm audit --omit=dev` (production tree) | Dependabot alerts (default branch) |
|---|---|---|
| Scope | `dependencies` only | **every** manifest entry, `devDependencies` included |
| Result on `main` @ `6c5fe81` | **0 critical / 0 high / 0 moderate** | **2 moderate** |
| Ships to the browser | no vulnerable package at all | no — the packages are build/CLI-only |
| Gate | fail-closed CI job `audit` (critical/high) | GitHub Security tab, advisory only |

Verified 2026-12-25 on `main` @ `6c5fe81`, Node `v24.22.3`, npm `12.2.2`:

```text
$ npm audit --omit=dev          → found 0 vulnerabilities
$ npm audit --json | .metadata  → {info:0, low:0, moderate:9, high:0, critical:0, total:9}
```

### The advisories behind those alerts

All three come from the same GitHub Advisory Database that Dependabot uses, so the alert links resolve to these
advisory pages even where a per-alert number could not be read (see the note below).

| Advisory | Package | Affected range | Severity | Scope |
|---|---|---|---|---|
| [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | `glob` | `>=9.0.0 <13.0.7` | moderate | **devDependencies** — build/CLI only |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | `minimatch` | `>=7.0.0 <11.0.1` | moderate | **devDependencies** — build/CLI only |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | `minimatch` | `>=7.4.0 <=11.0.7` | moderate (CVSS 5.4) | **devDependencies** — build/CLI only |

Affected copies actually present in `package-lock.json`, every one flagged `"dev": true`:

| Package | Version | Lockfile path |
|---|---|---|
| `glob` | 10.5.0 | `node_modules/archiver-utils/node_modules/glob` → `firebase-tools` |
| `glob` | 10.5.0 | `node_modules/exegesis/node_modules/glob` → `firebase-tools` |
| `glob` | 11.1.0 | `node_modules/glob` → `workbox-build` (`vite-plugin-pwa`) |
| `minimatch` | 9.0.9 | `node_modules/archiver-utils/node_modules/minimatch` |
| `minimatch` | 9.0.9 | `node_modules/exegesis/node_modules/minimatch` |
| `minimatch` | 10.2.6 | `node_modules/glob/node_modules/minimatch` |

Unaffected copies (installed, but outside every advisory range): `glob@14.0.9`, `minimatch@11.0.23` (×2),
`minimatch@5.1.9` (×2), `minimatch@3.1.5`.

### Why runtime exposure is nil

1. **Not in `dependencies`.** `firebase-tools` and `vite-plugin-pwa` are `devDependencies`; every copy above is
   `"dev": true` in the lockfile, so `npm ci --omit=dev` never installs them into a production image.
2. **Not in the shipped bundle.** Checked against a clean `npm run build` of `main` @ `6c5fe81`:

   | Probe | Result |
   |---|---|
   | `find dist -path '*node_modules/glob*' -o -path '*node_modules/minimatch*'` | **0** |
   | `grep -roE '\bglob\b' dist` | **0** |
   | `grep -roE '\bminimatch\b' dist` | **0** |
   | `grep -rlE 'workbox-build|exegesis|archiver' dist` | **0** |

3. **Attack surface.** All three advisories are DoS / path-handling correctness issues in a glob matcher that only
   runs at build time (`workbox-build` precache globbing) or in the Firebase CLI (`archiver`/`exegesis` request
   handling of local commands). No request in the deployed PWA can reach them: the deployed artifact is static.
4. **No attacker-controlled input reaches either path** in this repo's workflows — the glob patterns come from
   `vite.config.ts`, not from user data.

### Upstream fix status (why `npm audit fix` is still not run)

`npm audit fix` offers only **downgrades across major versions**, which is why `--force` stays rejected:
`firebase-tools 16.0.1 → 13.11.2` and `vite-plugin-pwa 2.0.0 → 1.1.0`. Both would change deploy and PWA build
behaviour, so remediation belongs in a dedicated dependency PR with its own verification.

### Evidence gap — recorded honestly

The automation token used for this register lacks the `security_events` scope, so the per-alert numbers, states and
exact advisory→alert mapping could **not** be read:

```text
$ gh api "repos/wbran-ahd/sauti-baqaya-1/dependabot/alerts?state=open"
{"message":"Resource not accessible by integration"}   → HTTP 403
```

Status of that item: **NOT_INSPECTED**. Consequences, stated plainly:

- The **count** (2) comes from GitHub's own push/pull summary, which is authoritative for the number.
- The **advisory set** is taken from the GitHub Advisory Database via `npm audit` (three moderate advisories
  affecting six dev-only copies). Why Dependabot surfaces 2 rather than 3 alerts is **unresolved** — most likely
  per-manifest grouping rather than an extra advisory, but this must be confirmed, not assumed.
- To close the gap, someone with repository security access can run
  `gh api repos/{owner}/{repo}/dependabot/alerts?state=open` with a token holding `security_events`, or read
  <https://github.com/wbran-ahd/sauti-baqaya-1/security/dependabot>, then replace this paragraph with the exact
  alert numbers.

### Re-open criteria for this section

On top of §5, re-open immediately if:

1. Dependabot raises any of these alerts to **critical** or **high**.
2. A new alert lands on a package that **is** reachable at runtime (in `dependencies` or in `dist/`).
3. A **non-breaking** upstream patch moves `glob`/`minimatch` out of the affected ranges without a major downgrade
   of `firebase-tools` or `vite-plugin-pwa` — apply it and update this file rather than renewing the acceptance.
4. GitHub adds a fix version to an advisory that is currently unfixable.
5. **2027-03-25** passes without re-verification.

---

## 8. Change log

| Date | Change | By |
|---|---|---|
| 2026-12-25 | Initial register: 9 moderate build/CLI-only advisories accepted; baseline verified on `main` @ `be04eb5` | maintainer |
| 2026-12-25 | Section 7: GitHub Dependabot's 2 default-branch moderate alerts documented and distinguished from the `npm audit --omit=dev` 0/0/0 baseline; re-verified on `main` @ `6c5fe81` | maintainer |
