# ADR 0001 — Quality gates and static analysis

| Field | Value |
|---|---|
| Status | **Accepted** |
| Date | 2026-12-29 |
| Verified on | `main` @ `b02de2b`, Node `v24.22.3`, npm `12.2.2` |
| Related | P1-1 (static-analysis decision), P1-4 (a11y gate), P1-5 (bundle budget), P1-7 (property tests + coverage), P2-1 (dependency governance) |
| Supersedes | none |

**خلاصہ (اردو):** `tsc --noEmit` اس ریپو کا واحد type checker ہے؛ ESLint فی الوقت صرف `scripts/*.mjs` (اور Firestore rules plugin) پر چلتا ہے، کیونکہ typescript-eslint ابھی اس ریپو کے TypeScript 7 (native) کمپائلر کو تسلیم نہیں کرتا۔ اس کے علاوہ چار لازمی گیٹ ہیں: **bundle budget**، **axe (WCAG 2.1 A/AA)**، **deterministic property tests**، اور **coverage floors**۔ نیچے ہر فیصلہ، مسترد متبادل، اور enforcement point درج ہے۔

## 1. Context

- The app is a Vite + React 19 PWA written in strict TypeScript (`tsconfig.json` → `"strict": true`), deployed to Firebase Hosting on every push to `main`.
- `package.json` uses **TypeScript `^7.0.2`** (the native Go compiler). `npm run lint` is `tsc --noEmit && eslint . --max-warnings=0`, but `eslint.config.mjs` ignores `**/*.ts` and `**/*.tsx`, so ESLint currently covers only `scripts/*.mjs` (plus the Firestore-rules plugin). There is **no type-aware lint rule** on application code.
- The production bundle is dominated by `vendor-firebase` (~720 kB). Without a budget, a single import can silently grow the first-load payload.
- The app stores money and family data; parsing, CSV export, monthly rollover and backup/restore are data-integrity critical and were the source of past production incidents (see `.codela/lessons/`).
- CI already re-runs on `push: [main]`, not just on pull requests, and the hosting deploy only builds (it does not run tests), so the merge result must be re-verified on `main`.

## 2. Decision

### D1 — `tsc --noEmit` is the only type checker; type-aware ESLint is deferred

`npm run lint` keeps running `tsc --noEmit` over the whole repo, then ESLint over the non-TS files. We do **not** enable `typescript-eslint` against the TypeScript 7 native compiler now.

- **Why:** the parser/rule set has not been validated against this compiler version; enabling it today would add unsupported tooling and likely false positives, not real coverage. `tsc` already enforces `strict` across `src/`.
- **Revisit when:** `typescript-eslint` publishes support for the compiler version in `package.json` and a spike shows a seeded defect being caught with acceptable speed on this repo. That spike is the follow-up item; it is not silently assumed to work.
- **Accepted risk:** no rule-based checks for `no-floating-promises`, `no-explicit-any`, etc. Reviewers cover this manually; `tsc` catches type errors.

### D2 — Bundle-size budget is a hard build gate

`npm run build` is `vite build && node scripts/check-bundle-budget.mjs`. The budget script fails the build (non-zero exit) when any ceiling is crossed:

| Asset | Ceiling |
|---|---|
| index chunk | **215 kB** |
| `vendor-firebase` chunk | **760 kB** |
| largest raw CSS | **55 kB** |
| precache entries | **32** |

Ceilings are overridable per run via `BUDGET_MAX_INDEX_KB`, `BUDGET_MAX_VENDOR_FIREBASE_KB`, `BUDGET_MAX_CSS_KB`, `BUDGET_MAX_PRECACHE` — used to prove the gate fails (`BUDGET_MAX_INDEX_KB=1 npm run budget`). Measured baseline on `b02de2b`: index **204.8**, vendor **720.7**, CSS **47.8**, precache **29**. Raising a ceiling requires a recorded exception in the PR, never a silent edit.

### D3 — Dependency governance is explicit, not implicit

- Dependabot runs weekly (`.github/dependabot.yml`): Firebase packages travel in one group, patch/minor bumps in one group, majors individually.
- **`@types/node` major bumps are ignored on purpose.** The deployed runtime is Node 24 (`.nvmrc`); 25.x/26.x types describe APIs the runtime does not have. Minors/patches inside 24.x still arrive. The reason lives in a comment in the config, next to the rule.
- `overrides` pin `glob ^14.0.9` and `minimatch ^11.0.30`. They stay because `archiver-utils`, `exegesis` and `workbox-build` still pull vulnerable glob ranges upstream. Removing them requires an `npm audit` diff proving the transitive tree is clean.
- CI job **Production dependency audit** fails on any `critical`/`high` in the production tree (`npm audit --omit=dev`), and also fails if audit output is unusable. Development/build-only `moderate` advisories are a documented risk acceptance in [`docs/security-audit-exceptions.md`](../security-audit-exceptions.md) (next review **2027-03-25**).

### D4 — Accessibility is a merge-blocking gate (WCAG 2.1 A/AA)

- `@axe-core/playwright` runs `test/e2e/a11y.spec.ts` with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` over **8 scans**: home (1280×800 and 390×844), جمع / خرچ / بقایا panels, members / audit / sync-timeline modals. It also asserts `dir=rtl`, `lang=ur`, focus-in, Escape close and focus restore.
- **`serious` and `critical` fail the gate; `moderate`/`minor` are logged**, so the gate is honest but not blocked by cosmetic advisories. The gate was proven non-swallowing by seeding a `slate-400` regression (5 failures) and restoring it.
- Enforcement: `npm run test:a11y` in the dedicated CI job **Accessibility (axe-core WCAG 2.1 A/AA)**, and the spec is part of `test:e2e`, which the required **Playwright (chromium)** job runs.

### D5 — Deterministic property tests plus coverage floors

- `fast-check@5.0.1` (dev-only) with a **fixed seed `20261229`** and explicit `numRuns` in five suites: `propertyAmount`, `propertyCsv`, `propertyRollover`, `propertyMonth`, `propertyBackup`. Same cases on every machine and every CI run — no flake, and a counterexample is reproducible.
- `npm run test:coverage` = Node's built-in test coverage with **`--test-coverage-lines=89 --test-coverage-branches=78 --test-coverage-functions=88`**. Measured on `b02de2b`: **90.50 / 80.11 / 89.63**. Negative proof: `--test-coverage-lines=99` exits **1** with `"90.50% line coverage does not meet threshold of 99%"`.
- **No include/exclude filters.** Coverage counts every module the unit suite loads (the logic layer, `src/utils`). UI components are gated by Playwright + axe instead, not hidden from a percentage.
- Enforcement: the coverage command replaced the plain unit-test step inside the required CI job **Lint, unit tests and build**, so a coverage drop blocks merge.

## 3. Enforcement points

| Gate | Command | Enforced in | Merge-blocking |
|---|---|---|---|
| Type check | `npx tsc --noEmit` (inside `npm run lint`) | CI `check` job | yes |
| ESLint (scripts) | `eslint . --max-warnings=0` | CI `check` job | yes |
| Unit + coverage floors | `npm run test:coverage` | CI `check` job | yes |
| Bundle budget | `npm run build` | CI `check` job | yes |
| Accessibility | `npm run test:a11y` | dedicated a11y job **and** required Playwright job (via `test:e2e`) | yes |
| E2E | `npm run test:e2e` | CI Playwright job | yes |
| Firestore rules | `npm run test:rules` | CI rules job + `deploy-rules` pre-deploy gate | yes |
| Production audit | `npm audit --omit=dev` | CI audit job | yes |
| Tracked-fix guard | `npm run verify:fixes` | local / release checklist (not wired into CI) | no |

## 4. Alternatives considered

- **Vitest / Jest instead of `node:test` + `tsx`.** Rejected: the suite already runs on Node's built-in runner with zero extra runtime config, and `tsx` gives TS support without a bundler step. Adding Vitest would duplicate a working harness.
- **`c8` / `nyc` for coverage.** Rejected: Node 24's built-in coverage already reports lines/branches/functions and enforces thresholds; one less dependency to audit.
- **`typescript-eslint` now.** Deferred (D1) because it is unsupported against the current compiler; a spike is the precondition.
- **Raising the bundle ceilings to fit new imports.** Rejected as a default; the gate exists to force a refactor or a recorded exception.
- **Failing axe on `moderate` too.** Rejected: it would block releases on cosmetic findings and train people to bypass the gate; `serious`/`critical` is the WCAG-aligned bar for this app.

## 5. Consequences

- **Positive:** every merge is re-verified on `main`; regressions in money math, CSV export, rollover and backup are caught by properties, not by luck; payload growth and a11y regressions cannot land silently.
- **Negative / accepted:** no type-aware lint on application code (D1); the coverage percentage is scoped to the logic layer and must not be read as app-wide coverage (D5); a legitimate large feature may need a recorded budget exception.
- **Follow-ups:** P1-1 spike for type-aware linting; P2-2 opt-in telemetry (owner approves destination); P2-4 PR preview channels (owner enables secrets).
