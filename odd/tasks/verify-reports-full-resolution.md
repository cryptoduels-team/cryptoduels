# Feature: verify-reports full resolution (reconciliation 2026-10-07)

## Why this document exists

The 10 reports in `.pi/automations/verify-reports/*.md` are a **snapshot of the
2026-10-06 run**, generated BEFORE the remediation tracked in
`odd/tasks/verify-reports-remediation-2026-10.md` (shipped as the stacked PRs
#1399-#1409, all still open/unmerged). The report files were never regenerated,
so their `- [ ]` checkboxes do NOT reflect the current branch.

This document is the authoritative reconciliation of every reported finding
against the **current code** (`feat/engine-analysis-loop`), done 2026-10-07 with
code-level evidence.

## Method

Three read-only scouts classified every `- [ ]` finding against current code,
then the contested ones were re-verified by hand. `pnpm validate:skills` reports
`126 skills | 113 rules.yaml | 1578 rules | dead targets: 0 — consistent`.

## Verdict by report

| Report | Open findings (report) | Truly OPEN today | Notes |
|---|---|---|---|
| verify-backend | 17 | 0 | all FIXED or N/A (see below) |
| verify-blockchain | 0 | 0 | clean |
| verify-design | 8 | 2 | incremental-migration, deprecated-markers (rule decisions) |
| verify-devops | 17 | 4 | feature-flags, error-budget rule, sealed-variables, deployments-committed |
| verify-frontend | 21 | ~6 | core-web-vitals items, tanstack, pwa, agentation bump |
| verify-games | 1 | 0 | rule format fixed |
| verify-patterns | 17 | ~6 | pre-implementation NOT_IMPLs (zod-4, Result, looseObject) |
| verify-security | 20 | 4 | foundry lock-build, medusa, semgrep/certik CI, upgradeability-check |
| verify-testing | 23 | 1 | viem-mock-factory (2 SIWE test files) |
| verify-web3 | 9 | 2 | simulate-before-write (FIXED here), seed-interpreter decision |

### Confirmed FIXED (report stale; evidence verified)

`asynclocalstorage-injectable`, `vrf-recovery-readcontract`,
`one-handler-per-side-effect`, `queue-key-format`, `max-queue-size`,
`on-chain-induel-check`, `notify-after-redis-write`, `checksum-addresses`,
`serialize-once-broadcast`, `ioredis-resp3-legacy`, `health-gates`,
`polling-interval`, `rbf-10pct-bump`, `siwe-nonce-route-handler`,
`async-local-storage-context`, `xstate-v5`, `const-derived-types`,
`fee-addresses-immutable`, `config-game-analytics`, `config-metrics-naming`,
`config-histogram-buckets`, `config-bundle-script`, `config-port-env`,
`config-bind-all`, `no-3-equal-card-rows`, `live-activity-feed`,
`motion-tokens`, `csp-nonce-cache-poisoning`, `env-validation-zod`,
`zod-compile-ws`, `highs-only`, `ussync-external-store`, `queryclient-staletime`,
`redirect-uri`, `no-audience-skip`, `nonce-ttl`, `single-queryclient`,
`fake-timers-cleanup` (verified `afterEach`), 9 design version-rule targets.

### N/A — deliberate documented decisions (do not change code)

cacheComponents (PPR vs nonce-CSP + SRI), commercial security tooling replaced
by OSS, `never-pause-withdraw-cancel`, `multi-exec-atomicity` (Lua is canonical),
`trust-policy`, `otlp` (opt-in), `sarif-export`, `python-version`,
`reentrancy-detector`, plus all `verify-blockchain` N/A rows.

## Work done in this pass (commit series)

1. **DRIFT rule retargets** (rules.yaml contradicted real code):
   - `blockchain-game-security/config/game-sequence-validation` → real model is
     `PENDING→ACTIVE→RESOLVED/CANCELLED` enforced by `duels/duel-state-machine.ts`
     (`InvalidDuelTransitionError|DUEL_TRANSITIONS`).
   - `blockchain-game-security/config/ws-requestid-idempotency` → worker uses
     `correlationId` (`crypto.randomUUID`), not `requestId`.
   - `performance-load-testing/config-k6-sleep` → target was `tests/load/http-*.ts`
     (no such file); real file is `api-healthcheck.ts` and it now has `sleep(1)`.
   - `add-game/motion-version` → target `apps/web/package.json`, `motion@^13`
     (was root `package.json` with no range).
   - `usdc-erc20-approval-flows/simulate-before-write` → pattern now accepts the
     imperative `publicClient.simulateContract` used by the deposit hook.
2. **VIOLATION `usdc-erc20-approval-flows/simulate-before-write` FIXED**:
   `useDepositFlow.ts` now calls `publicClient.simulateContract` for the deposit
   before `writeDeposit`, so a revert (vault paused, amount out of range) is
   caught before the wallet prompt. New test proves a failed simulation never
   reaches `writeDeposit` (RED verified by reverting the hook only).

## Still OPEN (with the exact action) — next units

**Code**
- `viem-mock-factory` (testing): `auth/siwe.test.ts`, `auth/siwe.property.test.ts`
  still use raw `vi.mock('viem')`; migrate to the mock factories.
- `deploy-ronin/fork-run-no-reset`: `contracts/deploy/*.ts` lack `--is-fork` /
  `--reset` guardrails.
- `deploy-ronin/deployments-committed`: confirm `contracts/deployments/` is
  versioned (or add an explicit `.gitignore` decision).
- `core-web-vitals`: LCP preload/priority, `sizes` on `next/image`, dimensioned
  Suspense fallback, React `<Activity>`.
- `tanstack-query/queryOptions`, `tanstack-table` virtualization,
  `pwa-mobile-optimization` (userScalable, SW dev gate, push `tag`).
- `nextjs-rate-limiting-protection`: rule target file does not exist — retarget.
- `api-patterns/server-enforced-max-page`: confirm whether any server path
  accepts a client page size; if not, retarget the rule.

**CI / security**
- `self-security-audit`: `lock-build` in foundry invariant config, Medusa,
  Semgrep/Certik in CI, `slither-check-upgradeability`.

**Decision-required (pre-implementation NOT_IMPLs)**
Most remaining NOT_IMPLs are features the skills document but the product has not
scheduled: `zod-4` APIs (loose-record, overwrite, interface-recursive),
`error-handling-patterns` (Result type, cause-chain), `data-validation/looseObject`,
`money/usdc-formatter-es-ES`, `redesign-skill` (incremental-migration,
deprecated-markers), `deployment-strategies/config-feature-flags`,
`secrets-management/config-sealed-variables`, `rns-integration/rns-input-resolution`,
`game-result-verification/seed-interpreter` (plugin pattern vs dispatcher).

Per the remediation taxonomy each should be either implemented or marked
`severity: info` with a deliberate `note:`. That scope choice is a product
decision — recommended: do not implement speculative features; mark them `info`
with the reason, and keep them as roadmap instead of defects.

## Verification

- `pnpm --filter web exec vitest run src/wallet/hooks/useDepositFlow.test.ts` → 17 pass
- `pnpm --filter web exec tsc --noEmit` → clean
- `pnpm exec biome check` on touched files → clean
- `pnpm validate:skills` → consistent, 0 dead targets

## Second pass — 2026-10-08 (option 2: implement)

Re-checking the "still OPEN" list against real code corrected several entries
the reports had overstated:

- **`money/usdc-formatter-es-ES` was not a missing feature but a correctness
  bug + dead code.** The public `formatUsdcLocale` in
  `packages/shared/src/lib/format.ts` routed money through `parseFloat` (loses
  precision past `Number.MAX_SAFE_INTEGER`, and violates
  money-decimal-handling's own "never parseFloat on BigInt amounts" rule).
  `packages/shared/src/format.ts` was a second, unreachable copy (no `./format`
  export subpath) with the same bug, imported only by its own test.
- **`core-web-vitals` image items are N/A**: the landing hero is text/CSS
  (`HeroSection`, no `next/image`), so `sizes`/`priority` have no target yet.
- **`error-handling-patterns/cause-chain`** is a `type: pattern` rule (presence)
  and already matched; the report's "below threshold" was a semantic over-read.
- **Zod deprecated APIs are already clean** (no `.strict()`/`.passthrough()`/
  `.merge()`/`z.record(z.`); the only genuine Zod 4 idiom gap was one
  `.transform()` doing type-preserving normalization.

Implemented (commits):

- `5a8bbad8` `refactor(shared)`: `formatUsdcLocale` is exact (Intl over the
  BigInt part + string fraction, never parseFloat); deleted the dead duplicate
  `format.ts` + test. Tests: 465 shared pass incl. a >`MAX_SAFE_INTEGER` case.
- `e577a1d3` `chore(skills)`: retargeted the money rule to
  `packages/shared/src/lib/format.ts`.
- `ed9aa7e7` `refactor(worker)`: `stripOptionalQuotes` uses Zod 4 `.overwrite()`.

Native review: lineage `review-af16f76f975d2694` (medium, 1 lens, 6 files /
143 lines) → **approved**, authority burned; 4 informational advisories.

### What remains genuinely open (needs an architecture/product decision)

- `deployment-strategies/config-feature-flags` — new dependency choice: Vercel
  Flags (web-only, Edge Config) vs OpenFeature (CNCF, vendor-neutral, works in
  the Railway worker too) vs a home-grown typed env+override flag layer.
- `error-handling-patterns/result-type` — new dependency (`neverthrow`) or a
  home-grown `Result`; a repo-wide boundary convention, not a rule fix.
- `rns-integration/rns-input-resolution`, `game-result-verification/seed-interpreter`,
  `pwa-mobile-optimization`, `redesign-skill/incremental-migration` /
  `deprecated-markers`, `secrets-management/config-sealed-variables`,
  `deploy-ronin` fork guardrails / deployments, `self-security-audit` CI
  (foundry lock-build, Medusa, Semgrep/Certik, slither upgradeability).
- Repo rule: any new dependency requires the `evaluate-dependency` flow +
  ADR + `docs/dependencies.md`, so the flag/Result choices are ADR-gated.
