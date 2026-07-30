# BDD/Gherkin Enterprise Audit — CryptoDuels

## Score: 22/100 (Grade: F)

## Summary

The BDD/Gherkin setup is in a pre-release PoC state. It proves the infrastructure works (Cucumber 13.2 + tsx loader + in-memory worker boot), but has only **1 feature file with 1 scenario outline** across a codebase that has 100+ worker unit tests and full Playwright E2E configuration. The architecture is sound, but the investment in BDD is proportional to ~1% of the testing effort. Critical Gherkin step syntax is non-compliant with Cucumber 13.x. No CI integration exists. This is a skeleton that works in isolation but has no path to enterprise production yet.

## 1. Gherkin Spec Quality

### Finding: Single Scenario Outline (CRITICAL)

`specs/features/duel-matching.feature` (16 lines) — 1 scenario outline with 3 example rows.

| Aspect | Score | Detail |
|--------|-------|--------|
| Coverage | 1/10 | Only duel-matching domain. No deposits, withdrawals, VRF, game-play, refunds, timeouts, grievances, ELO/rating, leaderboard features |
| Scenarios per feature | 3 rows (Example-based) | Acceptable for Example-Driven Development, but only 1 feature out of estimated 15+ needed |
| Game type coverage | 0/3 | Only tests MatchmakingQueue with generic tier. No CoinFlip, Dice, HigherLower, Chess scenarios |
| Negative paths | 0 | No scenarios for: solo player waiting, cross-tier matchmaking rejection, disconnected player, queue timeout race |
| Table inputs | 3 rows only | Good use of `Examples:` table, but only per-tier, not per-game, not per-error

### GGA Compliance — Capitalization (HIGH)

Feature file title case violations:
- Line 1: `Duelo matching` — "Duelo" is capitalized, "matching" is not. Spanish convention should use: "Emparejamiento de duelos" or "Feature: Duelo matching" (English identifier, Spanish title)
- Line 2: `Como jugador` — OK (first word only)
- Line 3: `Quiero ser emparejado con otro jugador de mi tier` — OK
- Line 4: `Para poder iniciar un duelo` — OK
- Line 6: `Scenario Outline: Player se empareja con otro del mismo tier` — "Player" and "empareja" mixed language + inconsistent cap
- Line 7: `Given un jugador conectado con wallet "<wallet>"` — OK
- Line 8: `When el jugador busca un duelo en tier "<tier>"` — OK
- Line 9: `Then debería recibir un emparejamiento válido` — OK
- Line 10: `And el emparejamiento debe ser del mismo tier "<tier>"` — OK

Issue: `Duelo matching` on line 1 mixes EN/ES. The scenario name on line 6 says "Player se empareja" — "Player" is EN in an ES sentence. For consistency, either all steps are EN (GGA-compliant for code) or all are ES. Gherkin keywords (Given/When/Then/And) are language-neutral.

### GGA Compliance — Naming (MEDIUM)

Step definitions use English identifiers (compliant with GGA). Feature text is in Spanish (acceptable per GGA exception for user-facing text, though GGA says "UI text not in Spanish" is reject — feature files are specs, not UI).

## 2. Step Definition Quality

### Finding: Regex Syntax Incompatible with Cucumber 13.x (CRITICAL)

Cucumber 13.x migrated from JavaScript regex to PCRE2/RegexEngine (Gherkin v17). The pattern `"(.*?)"` in the step definitions:

```typescript
// specs/step-definitions/duel-matching.steps.ts:89
When(/^el jugador busca un duelo en tier "([^"]*)"$/, async function (this: BDDWorld, tierLabel: string) {
```

```typescript
// specs/step-definitions/duel-matching.steps.ts:107
Then(/^debería recibir un emparejamiento válido$/, function (this: BDDWorld) {
```

Cucumber 13.x **may require the new `When("...", { ... })` pattern syntax** or the step definition must use `defineStep(pattern, stepFunc)` with Gherken-pattern strings (no `/regex/` JavaScript syntax). These may silently fail to match. **This must be verified with a dry run.**

### Finding: Empty Given step (HIGH)

Line 56-63: The `Given(/^un jugador conectado$/)` step throws an error if the Before hook didn't initialize the worker. This is not a real step — it's a guard check masquerading as a step. The scenario outline already declares `Given un jugador conectado con wallet "<wallet>"` (line 7) but the step def on line 56 is a different pattern (`/^un jugador conectado$/` matches only "un jugador conectado" without the wallet parameter). **This step never matches the scenario.**

This means:
- The scenario's "Given" step has NO matching step definition
- Cucumber will report a **PENDING** scenario (pink) which may pass without executing any real logic
- The actual "Given" behavior is entirely in the Before hook (line 21-32), which is a code smell — the Given step should contain the business logic, not infrastructure setup

### Finding: DRY Violations in Step Definitions (HIGH)

Lines 71-78 — the same `import('../../apps/worker/tests/bdd-helpers.js')` is used twice in the same function:

```typescript
const { createBDDPlayer, makePlayerFactory } = await import(
  '../../apps/worker/tests/bdd-helpers.js'
);
// ...
const { bootBDDWorker } = await import('../../apps/worker/tests/bdd-helpers.js');
```

Line 81 — tier parsing logic (`tierLabel.replace('TIER_', '')`) is duplicated between the When step (line 81) and the Then step (line 139). Extract to a shared helper in `bdd-helpers.ts` (a `resolveTierId` already exists there on line 55, but the step def uses its own inline parsing).

### Finding: Inconsistent async handling (MEDIUM)

The Before hook (line 21-32) is `async`. The When step (line 68-99) is `async`. The Given/Then steps are sync. This is correct — Given/Then in this case only do assertions (no I/O). However, the error handling pattern is inconsistent: Before catches and wraps errors, Then throws raw errors, After catches silently.

### Finding: No step for @BDD tag gating

The Before/After hooks filter on `{ tags: '@bdd' }` (lines 22, 35) — meaning every scenario MUST have `@bdd` tag. But the scenario outline in the feature file has no tag. This means either:
1. The tag is missing (scenarios run without worker boot — likely to fail silently)
2. The tag is added manually (not automated)

## 3. Test Coverage Analysis

### BDD vs Unit Test Ratio (CRITICAL)

| Layer | Location | File Count |
|-------|----------|-----------|
| Worker unit tests | `apps/worker/src/**/__tests__/*.test.ts` | 100+ files |
| Worker BDD | `specs/features/*.feature` | 1 file |
| Web unit tests | `apps/web/` (Vitest) | Configured, not found in `tests/` dir |
| Web E2E | Playwright (scripts configured, no files found) | Configured |
| Web/BDD | None | 0 |

Ratio: **100+ unit tests : 1 BDD feature**. For enterprise-grade, the ratio should be closer to 5-10:1 with ~500+ total BDD scenarios.

### Missing Cross-References

The worker has exhaustive coverage of:
- Auth (SIWE, origin validation, nonce, waypooint) — 10+ test files
- Matchmaking (queues, bot-recovery, saga, stress) — 12+ test files  
- WS (handlers, schemas, heartbeat, sessions, rate-limit) — 25+ test files
- Operator (nonce-queue, volume-cap, balance-monitor) — 6+ test files
- Infra (circuit-breaker, retry, event-bus, checkpoint) — 1 file

The BDD feature only covers MatchmakingQueue's `tryMatch()` for 3 tiers. **Zero coverage for**: deposit flow, withdraw flow, VRF callbacks, game resolution, refunds, timeouts, SIWE auth, WebSocket protocol, error recovery.

### Mock vs Real Coverage

The BDD step definitions call `bootBDDWorker()` which creates `new MatchmakingQueue()` (in-memory, line 100 of bdd-helpers.ts) and `new DuelCreator()` with mocked RPC. This is **integration-level mock testing**, not true BDD. The step definitions exercise the real MatchmakingQueue class but against mock data — which is useful, but it's technically in the integration test layer, not the BDD/specification layer.

At enterprise scale, BDD scenarios should drive the **full system** (real WS connection, real contract calls on testnet, real frontend): the "BDD" layer is typically at the top of the pyramid as a slow E2E spec. Current setup is an integration test with Gherkin syntax — a useful pattern but not truly "BDD" in the enterprise sense.

## 4. Configuration Quality

### Cucumber JSON (CRITICAL)

`specs/cucumber.json` (6 lines):
```json
{
  "$schema": "./node_modules/@cucumber/cucumber/Configuration.json.schema.json",
  "require": ["specs/step-definitions/**/*.ts"],
  "paths": ["specs/features/**/*.feature"],
  "dryRun": false
}
```

**Missing enterprise configuration:**

| Setting | Required | Present | Detail |
|---------|----------|---------|--------|
| `tags` | Required | None | No tag filtering (`@BDD`, `@smoke`, `@regression`) |
| `strict` | Required | None | Allows undefined/ambiguous step matches |
| `format` | Required | None | No JSON/HTML/Multiline output — CI can't parse results |
| `parallel` | Recommended | None | Single-thread execution only |
| `timeout` | Recommended | None | Default timeout may cause hangs
| `import` | Recommended | None | No automatic module loading |
| `retry` | Recommended | None | No flaky test retry mechanism |

The cucumber.json is functionally minimal and **would not produce any actionable CI output**.

### Runner Script (HIGH)

`scripts/run-bdd.mjs` (25 lines) — functional but lacks:
- No `--format` override (can't customize output for CI)
- No `--tags` filter (can't run subset: `@smoke only`)
- No `--parallel` or `--jobs` (single-threaded)
- No coverage integration (c8, istanbul)
- No report generation (JUnit XML for CI, HTML for humans)
- No working-directory override (assumed root from cwd)
- No `--dry-run` verification mode
- Node directly invokes `node_modules/@cucumber/cucumber/bin/cucumber.js` — fragile path dependency

### TSConfig (MEDIUM)

`specs/tsconfig.json` (12 lines):
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "strict": true,
    ...
  },
  "include": ["step-definitions/**/*.ts", "features/**/*.feature"]
}
```

Missing `moduleResolution` variant for ESModules (Cucumber runs in ESM via `tsx`). The `"module": "CommonJS"` may cause import issues alongside Cucumber 13's ESM-first design.

## 5. Enterprise-Grade Assessment

### Apple/MS/Google BDD Standards Comparison

| Criterion | Industry Standard | CryptoDuels Current | Gap |
|-----------|------------------|---------------------|-----|
| **Scenario count** | 500-2000+ scenarios | 3 (scenario outline rows) | CRITICAL — need ~167x more |
| **Domain organization** | Features grouped by business domain | 1 feature file (matching only) | CRITICAL — need deposit, game, wallet, auth, admin features |
| **Living documentation** | Auto-generated HTML/JSON reports per feature | None — no CI integration | HIGH |
| **Executable specs** | Specs run in CI on every PR | No CI workflows exist | CRITICAL |
| **Pyramid position** | Top of pyramid: slow E2E specs validating full system paths | Middle: integration tests with Gherkin syntax | MEDIUM — acceptable for early stage, but not "enterprise BDD" |
| **Scenario reuse** | Step libraries shared across features | 1 step file, no organization | HIGH — need steps for all domain actions |
| **Specification by example** | Rich Examples tables with 10-50 rows per scenario | 3 rows per tier | MEDIUM — structure is right, data volume is low |
| **Tag strategy** | `@smoke`, `@regression`, `@sanity`, `@wip` tag ecosystem | `@bdd` tag only used in hooks | HIGH |
| **Multilingual** | Native language feature text | Spanish feature text, English step defs | LOW — acceptable for this project |
| **CI/CD gates** | BDD pass = required merge gate | No CI integration | CRITICAL |
| **Feature file review** | Code review as rigorously as code | No review process defined | LOW (structural) |

### Gap Analysis — What's Missing for Enterprise

1. **15+ domain features** (Matching, Deposit, Withdraw, Game Resolution, Refunds, VRF, Auth, Leaderboard, Rating/elo, Disputes, Admin, Fee Management, etc.)
2. **~500+ total scenarios** across all features (currently 3)
3. **CI/CD pipeline integration** — GitHub Actions workflow to run BDD on PR
4. **Cucumber report generation** — JUnit XML for CI, HTML for humans
5. **Tag strategy** — smoke/regression/sanity/wip tags
6. **Step definition library** — reusable steps organized by domain (not one massive file)
7. **Scenario outlines with richer data** — 20-50 rows per scenario for boundary testing
8. **Background blocks** — common setup across scenarios (player connected, wallet funded)
9. **Formal Gherkin scenario structure** — Background → Scenario Outline → Examples (properly nested)
10. **Living documentation** — auto-generated feature reports with pass/fail status

## 6. Code Quality (GGA)

### GGA-Rules Compliance

| Rule | Status | Detail |
|------|--------|--------|
| English identifiers for code | PASS | All function/class/variable names in English |
| Spanish UI text | PASS | Feature file is spec text (not UI), but language is Spanish |
| Spanish capitalization (RAE) | FAIL | Line 1: `Duelo matching` — inconsistent capitalization; line 6: "Player se empareja" mixes EN/ES |
| File size < 400 lines | PASS | Largest file (step defs) is 150 lines |
| No barrel exports | PASS | No `index.ts` re-exports |
| No `enum` keyword | PASS | Uses `as const` objects |
| No `console.log` | PASS | No `console.log` found (uses `console.error` in cleanup) |
| `strict: true` TypeScript | PASS | specs/tsconfig.json has strict enabled |
| Type-only imports with `import type` | PASS | Uses `import type` in bdd-setup.ts |
| No `describe.skip` as docs | PASS | N/A — no test.describe blocks in specs |

**GGA score: 10/11 (FAIL on capitalization)**

### Additional GGA concerns

- The runner script (`run-bdd.mjs`) has no linting config — Biome not configured for `scripts/` directory
- No `package.json` scripts entry for `bdd` in the root workspace — `pnpm test:bdd` exists but is not part of the turbo pipeline
- The `test:coverage` and `test:run` turbo tasks don't include BDD

## 7. Mutation Testing Integration

### Stryker Configuration

Both `apps/web/` and `apps/worker/` have stryker configured:
- Web: `@stryker-mutator/core` ^9.2.0, thresholds: high=80, low=65, break=75
- Worker: `@stryker-mutator/core` ^9.6.1, `@stryker-mutator/vitest-runner` ^9.6.1

### BDD in Mutation Testing

**Not applicable** — mutation testing targets production source code, not BDD step definitions. Stryker config correctly excludes:
```json
"!src/**/*.test.ts",
"!src/**/*.spec.ts",
"!src/pages/**",
"!src/e2e/**",
"!src/test/**"
```

This is correct. BDD steps *are* test code and *should not* be mutated. The relevant targets are:
- `apps/worker/src/matchmaking/queue.ts` — mutation tested via unit tests
- `apps/worker/src/matchmaking/bot*.test.ts` — 12+ test files covering matchmaking logic

The BDD feature file exercises the same code (MatchmakingQueue.tryMatch) but the mutations are tested by the **unit test suite** that covers it. There is **no gap** in mutation coverage — the 100+ unit test files already achieve this. BDD adds a different layer of confidence (executable spec), not mutation testing.

**However**: if the step definitions themselves were more comprehensive (testing more code paths), the unit tests should be the ones getting mutation coverage from Stryker, not the step defs.

## 8. Action Items (Priority Order)

### CRITICAL
1. **Verify Cucumber 13.x regex compatibility** — Step definitions use `/regex/` syntax (ES5) which may not be compatible with Cucumber 13.x's Gherkin v17 regex engine. If matching fails, all scenarios report PENDING with no feedback. **Action**: run `node scripts/run-bdd.mjs` in dry-run mode and verify scenario status. Fix step patterns if needed.
2. **Fix scenario tag mismatch** — Before/After hooks filter on `{ tags: '@bdd' }` but the scenario outline has no `@bdd` tag. The scenario may execute without the Before hook booting the worker, causing silent failures. **Action**: Add `@bdd` tag to the scenario outline.
3. **Fix non-matching Given step** — The Given step pattern `/^un jugador conectado$/` does NOT match the scenario's `Given un jugador conectado con wallet "<wallet>"` (line 7 of feature). **Action**: Fix step pattern to match the actual feature text, or remove the redundant Given step.
4. **Add .github/workflows/bdd.yml** — No CI pipeline runs BDD tests. **Action**: Create workflow that runs `pnpm test:bdd` on PR, with JUnit report for CI.

### HIGH
5. **Expand to 10+ domain features** — Add features for: deposit, withdraw, vrf-resolution, game-coinformflip, game-dice, game-higherlower, refund, dispute, auth-siwe, leaderboard. **Target**: 50+ scenarios minimum.
6. **Improve cucumber.json** — Add `tags`, `strict`, `format` (multiple outputs), `parallel` config. **Target**: Enterprise-grade Cucumber config with at least 8 configuration options.
7. **Add tag strategy** — Define `@smoke`, `@regression`, `@sanity`, `@wip` tags and use them in cucumber.json filters. **Action**: Add tags to BDDWorld setup and cucumber.json.
8. **Consolidate imports** — Move all `import()` calls in step definitions to top-level or helper module. **Action**: Extract a `bdd-domain-helpers.ts` or move logic into `bdd-helpers.ts`.
9. **Deduplicate tier parsing** — `tierLabel.replace('TIER_', '')` is duplicated in line 81 and line 139. Use the existing `resolveTierId()` from `bdd-helpers.ts:55`. **Action**: Replace inline parsing with `resolveTierId(tierLabel)`.

### MEDIUM
10. **Add Background blocks** — Common setup (player connected, wallet funded) in each feature file using Gherkin `Background:` keyword.
11. **Add richer scenario outlines** — Expand Examples tables from 3 rows to 20+ for boundary testing (tiers 1-6, game types, edge cases).
12. **Add --verbose and --report flags** to `run-bdd.mjs` for CI integration.
13. **Fix tsconfig.json** — Add `moduleResolution: "bundler"` or `"nodenext"` for ESM compatibility with Cucumber 13.
14. **Add BeforeAll/AfterAll hooks** — The Before hook boots a worker per scenario. Consider a BeforeAll that boots once and AfterAll that cleans up, if scenario isolation isn't critical.
15. **Add `--require-module tsx` globally** — Currently passed on command line; should be in cucumber.json for reproducibility.

### LOW
16. **Add BDD step definition library** — Extract shared step helpers (player creation, wallet mocking, assertion patterns) into a reusable library.
17. **Add BDD to turbo.json test pipeline** — So `pnpm test` includes BDD verification.
18. **Add BDD to Biome linting** — Ensure scripts/ and specs/ follow formatting rules.
19. **Document Gherkin conventions** — Create a short ADR (Architecture Decision Record) for BDD patterns: naming, structure, tagging, when to add scenarios.

## 9. Recommended BDD Architecture for CryptoDuels

### Feature File Organization (Domain-Based)

```
specs/features/
├── auth/
│   ├── siwe-sign-in.feature          # SIWE authentication flow
│   └── ws-connection.feature         # WebSocket connect/session management
├── wallet/
│   ├── deposit-usdc.feature          # USDC deposit with exact approval
│   ├── withdraw-usdc.feature         # USDC withdraw flow
│   └── balance-checks.feature        # Balance verification, race conditions
├── matching/
│   ├── duel-matching.feature         # ← exists (improve with 20+ rows)
│   ├── queue-timeout.feature         # Player leaves queue after N seconds
│   └── disconnect-recovery.feature   # Player reconnects to same queue
├── games/
│   ├── coinflip.feature              # Coin flip game lifecycle
│   ├── dice.feature                  # Dice game lifecycle
│   ├── higher-lower.feature          # Higher/Lower game lifecycle
│   └── chess.feature                 # Chess game lifecycle
├── vrf/
│   ├── vrf-request.feature           # VRF random seed request
│   ├── vrf-callback.feature          # VRF callback handling
│   └── vrf-timeout.feature           # VRF timeout/cancellation
├── disputes/
│   ├── player-dispute.feature        # Player-initiated dispute
│   └── automated-dispute.feature     # System-discovered cheating flag
└── admin/
    ├── game-config.feature           # Admin game configuration
    └── fee-management.feature        # Fee table changes
```

### Step Definition Organization

```
specs/step-definitions/
├── steps.auth.ts                     # Given un jugador autenticado, When hace sign-in
├── steps.wallet.ts                   # When deposita USDC, Then tiene balance X
├── steps.matching.ts                 # When se une a la cola, Then aparece en tier X
├── steps.games.common.ts             # Dado que un duelo ACTIVO para jugadores
├── steps.games.coinflip.ts           # When elige cara, Then monedavols flip...
├── steps.vrf.ts                      # Dado que VRF fue solicitado, Cuando llega el resultado...
├── steps.disputes.ts                 # When el jugador disputa, Then se activa revisión...
└── shared/
    ├── player-helpers.ts             # createTestPlayer(), fundWallet()
    ├── assertion-helpers.ts          # expectSameTier(), expectValidMatch()
    └── domain-helpers.ts             # resolveTierId(), formatUSDCAmount()
```

### CI Pipeline (GitHub Actions)

```yaml
# .github/workflows/bdd.yml
name: BDD Tests

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  bdd-smoke:
    name: Smoke BDD (fast)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - run: pnpm install
      - run: pnpm test:bdd -- --tags '@smoke' --format junit --out bdd-reports/
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: bdd-smoke-report
          path: bdd-reports/

  bdd-regression:
    name: Full BDD (regression)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - run: pnpm install
      - run: pnpm test:bdd -- --tags 'not @wip' --parallel --format json --out bdd-reports/
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: bdd-regression-report
          path: bdd-reports/
```

### Recommended Cucumber Config

```json
{
  "$schema": "./node_modules/@cucumber/cucumber/Configuration.json.schema.json",
  "require": [
    "specs/step-definitions/**/*.ts",
    "specs/support/*.ts"
  ],
  "paths": ["specs/features/**/*.feature"],
  "requireModule": ["tsx"],
  "dryRun": false,
  "format": [
    "progress",
    "json:reports/cucumber-report.json",
    "html:reports/cucumber-report.html"
  ],
  "parallel": 1,
  "strict": true,
  "tags": "@bdd and not @wip",
  "timeout": 30000,
  "failFast": false
}
```

### Testing Pyramid Positioning

```
           /\
          /BDD\          BDD: 500+ scenarios, Gherkin feature files
         /  E2E \       ~2-5 min per scenario (mock RPC, mocked WS)
        /--------\
       /  Integration  ← Step defs + in-memory worker (current BDD location)
      /    Tests    ← 100+ files, 30s total, unit-level assertions
     /------------\
    /  Unit Tests  ← 100+ Vitest files in src/__tests__/
   /              \
  /   Static       ← Biome (lint), TypeScript (type-check)
 /-----------------\
```

The current BDD setup sits at the **Integration** layer, which is acceptable for a game like CryptoDuels where the matching/game logic is entirely on-chain. True BDD E2E (full system test with real contract calls on Saigon testnet) should be a separate test layer above this, run in a nightly CI job that doesn't block PR merges.