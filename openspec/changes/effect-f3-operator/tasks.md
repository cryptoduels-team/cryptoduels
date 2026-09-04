# Tasks: Effect-TS F3 — Operator Wallet Resilience

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~225 net (seam GREEN ~60, wiring ~120, P3 fixes ~5, tests ~40) |
| 400-line budget risk | Low |
| Chained PRs recommended | No |
| Suggested split | Single PR |
| Delivery strategy | ask-on-risk |
| Chain strategy | pending |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: pending
400-line budget risk: Low

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| WU1 | Seam primitives GREEN (R1–R6) | PR 1 | `vitest run effect-operator-resilience` | N/A — unit tests only | `effect-operator-resilience.ts` only |
| WU2 | Property tests GREEN (R1) | PR 1 | `vitest run effect-operator-resilience -t "property"` | N/A — fast-check unit | `effect-operator-resilience.test.ts` only |
| WU3 | Wire clients.ts (R7) | PR 1 | `vitest run clients.resilience` | N/A — unit tests | `clients.ts` only |
| WU4 | Wire balance-monitor.ts (R8) | PR 1 | `vitest run balance-monitor.resilience` | N/A — unit tests | `balance-monitor.ts` only |
| WU5 | Wire nonce-queue.ts (R9+R10) | PR 1 | `vitest run nonce-queue.resilience` | N/A — unit tests | `nonce-queue.ts` only |
| WU6 | Wire volume-cap.ts (R11) | PR 1 | `vitest run volume-cap.resilience` | N/A — unit tests | `volume-cap.ts` only |
| WU7 | Bar v2 gates — final verification | PR 1 | Full CI suite | N/A — CI gates | Verification only |

---

## WU1: Implement Seam Primitives GREEN (R1–R6)

**Spec**: R1 (Retry Schedule), R2 (Timeout), R3 (Gas Floor+Cap), R4 (Error Classification), R5 (Pre-Send Simulation), R6 (Resilient Tx Send)
**Tests**: 18 unit tests RED → GREEN (A1:2, A2:1, A3:2, A4:1, A5:2, A6:4, A7:4, A8:2)
**Est lines**: ~60 added to `effect-operator-resilience.ts` (stubs → real implementations)
**Design**: D1 (retry schedule), D2 (timeout), D3 (simulatePreSend), D4 (error classifiers)

- [x] 1.1 Implement `buildOperatorRetrySchedule(maxRetries, baseDelayMs, maxDelayMs)` — `Schedule.recurs(n)` + `addDelay(Metadata.attempt)` with exponential backoff + jitter. **R1** → **A8** (2 property tests) → **D1** (F2 pattern from `effect-listener-resilience.ts:80-88`)
- [x] 1.2 Implement `withOperatorTimeout(operation, timeoutMs, operationName)` — `Effect.timeout` + catch `TimeoutError._tag` → `OperatorTimeoutError({ method, timeoutMs, attempts: 0 })`. **R2** → **A5** (2 tests) → **D2** (per-attempt, not global)
- [x] 1.3 Implement `enforceOperatorGasCaps(params)` — floor `maxPriorityFeePerGas` at `GAS_FLOOR_PRIORITY_FEE` (20 gwei), cap `maxFeePerGas` at `GAS_FEE_CAP` (200 gwei). **R3** → **A6** (4 tests) → **D3** (delegates to `rbf.enforceGasCaps` then floors priority)
- [x] 1.4 Implement `isDeterministicRevert(error)` — match `execution reverted` / `call revert exception` / `insufficient funds` / `ContractFunctionExecutionError` → true. Implement `isTransientOperatorError(error)` — NOT deterministic AND match `ECONNRESET` / `ETIMEDOUT` / `rate limit` / `nonce too low` / `replacement underpriced` / `-32005` / `-32009` / `timeout` / `socket hang up` → true. Unknown = NOT transient. **R4** → **A7** (4 tests) → **D4** (exact rules)
- [x] 1.5 Implement `simulatePreSend(simulateEffect, sendEffect, method, contractAddress)` — run simulation via `Effect.catchCause`, check for `execution reverted` / `ContractFunctionExecutionError` → `OperatorSimulationError({ method, revertData, contractAddress })`. On success → pipe simulation result into sendEffect. **R5** → **A1** (2 tests) + **A2** (1 test) → **D3** (pure seam, caller builds simulation Effect)
- [x] 1.6 Implement `sendOperatorTransaction(sendEffect, method)` — `Effect.retry(schedule, while: isTransientOperatorError)` + `catchCause` (deterministic → `OperatorDeterministicRevertError`, transient after max retries → `OperatorTransientRpcError`) + `withOperatorTimeout` per-attempt. **R6** → **A3** (2 tests) + **A4** (1 test) → **D2+D4** (composition)
- [x] 1.7 Verify: `tsc --noEmit` exit 0, `vitest run effect-operator-resilience` exit 0, 18/18 GREEN

## WU2: Property Tests for Retry Schedule (R1)

**Spec**: R1 Scenario 6 (invariants across random inputs)
**Tests**: 2 fast-check RED → GREEN
**Est lines**: ~20 added to `effect-operator-resilience.test.ts`
**Design**: D1 (Schedule.recurs guarantees bounded iteration)

- [x] 2.1 Add fast-check property test: arbitrary `maxRetries ∈ [1,10]`, `baseDelayMs ∈ [100,2000]` — schedule defined, `typeof schedule.pipe === 'function'`. **R1** → **A8** → **D1**
- [x] 2.2 Add fast-check property test: schedule pipeable for arbitrary params within bounds. **R1** → **A8** → **D1**
- [x] 2.3 Verify: `vitest run effect-operator-resilience` exit 0, 20/20 GREEN (18 unit + 2 property)

## WU3: Wire clients.ts to Seam (R7)

**Spec**: R7 (Clients Seam Wiring — B1)
**Tests**: 3 tests RED → GREEN (B1:2, B2:1)
**Est lines**: ~12 modifications in `clients.ts`
**Design**: D8 (delegate to seam, remove NotYetImplemented stub)

- [x] 3.1 Remove `throw new Error('NotYetImplemented')` stub. Wire `sendOperatorTransaction` to delegate to `sendOperatorTransaction` from `effect-operator-resilience.ts`. Import the seam function. Type the wrapper per D8. **R7** → **B1** (2 tests) + **B2** (1 regression: `wrapWithResilience` importable) → **D8**
- [x] 3.2 Verify: `vitest run clients.resilience` exit 0, 3/3 GREEN

## WU4: Wire balance-monitor.ts (R8)

**Spec**: R8 (Balance Monitor Resilience — G2)
**Tests**: 4 tests RED → GREEN (C1:2, C2:2)
**Est lines**: ~30 modifications in `balance-monitor.ts`
**Design**: D7 (Effect.tryPromise + retry + timeout, class API unchanged)

- [x] 4.1 Wrap `this.publicClient.getBalance(...)` inside `check()` with `Effect.tryPromise` + `buildOperatorRetrySchedule(3, 500, 10_000)` + `Effect.timeout(Duration.millis(5_000))`. Run via `Effect.runPromiseExit(...)`. On `Failure` → return status with `operatorRon: 0n`. Class API unchanged — `check()` returns `Promise<BalanceStatus>`. **R8** → **C1** (2 tests: retry on transient, persistent failure) + **C2** (2 tests: timeout, concurrent calls) → **D7**
- [x] 4.2 Verify: `vitest run balance-monitor.resilience` exit 0, 4/4 GREEN

## WU5: Wire nonce-queue.ts (R9+R10) — Retry + P3 Fix

**Spec**: R9 (Nonce Queue Sync Resilience — G4), R10 (Nonce Queue Structured Logging — P3 fix)
**Tests**: 5 tests RED → GREEN (D1:2, D2:1, D3:2)
**Est lines**: ~35 modifications in `nonce-queue.ts`
**Design**: D5 (Effect.tryPromise + retry + timeout, fail-closed), D9 (replace `.catch(() => {})`)

- [x] 5.1 Wrap `this.publicClient.getTransactionCount(...)` inside `sync()` with `Effect.tryPromise` + `buildOperatorRetrySchedule(3, 500, 10_000)` + `Effect.timeout(Duration.millis(15_000))`. Run via `Effect.runPromise(...)`. Signature stays `async sync(): Promise<void>`. **R9** → **D1** (2 tests: retry, max retries) + **D2** (1 test: timeout preserves state) → **D5**
- [x] 5.2 Replace `.catch(() => {})` at L141 with `logger.error('nonce:sync_retry_failed', { id: item.id, error: String(err) })`. Replace `.catch(() => {})` at L149 with `logger.error('nonce:sync_after_nonce_error_failed', { id: item.id, error: String(err) })`. **R10** → **D3** (2 tests: structured JSON on sync failure and processNext retry failure) → **D9** (P3 pre-existing fix)
- [x] 5.3 Verify: `vitest run nonce-queue.resilience` exit 0, 5/5 GREEN

## WU6: Wire volume-cap.ts — Atomic Lua Script (R11)

**Spec**: R11 (Volume Cap Atomic Lua Script — G3)
**Tests**: 6 tests RED → GREEN (E1:2, E2:3, E3:1 regression)
**Est lines**: ~35 modifications in `volume-cap.ts`
**Design**: D6 (Lua INCR+EXPIRE, `withJitter` on TTL, in-memory fallback)

- [x] 6.1 Replace `this.redis.incr(COUNTER_KEY)` + `this.redis.expire(COUNTER_KEY, ...)` with `this.redis.eval(LUA_SCRIPT, 1, COUNTER_KEY, withJitter(TTL_SECONDS))`. Define `LUA_SCRIPT` constant containing `INCR` and `EXPIRE`. On `eval` failure → fall back to in-memory `Map<string, number>` counter with `setTimeout` TTL. **R11** → **E1** (2 tests: eval once, incr/expire never called) + **E2** (3 tests: script content, crash window, mock simulates INCR+TTL) + **E3** (1 regression: eval failure → in-memory) → **D6**
- [x] 6.2 Verify: `vitest run volume-cap.resilience` exit 0, 6/6 GREEN

## WU7: Bar v2 Gates — Final Verification

**Spec**: R12 (Anti-Pattern Grep — D4 bar), R13 (Quality Gates — D4 bar)
**Tests**: All gates must pass
**Est lines**: 0 (verification only)
**Design**: Grill D4 (mutation ≥80%, property test, anti-pattern grep 0, 0 pre-existing bugs)

- [ ] 7.1 `tsc --noEmit` exit 0
- [ ] 7.2 `pnpm --filter worker test` exit 0, 0 failures, 0 new skips
- [ ] 7.3 Mutation testing: Stryker diff-scoped `apps/worker/src/operator` ≥80% (timeout 5 min — if exceeds: SKIPPED + tech-debt Engram, document patrón #4847)
- [ ] 7.4 Semgrep `apps/worker` 0/0 (target único directorio — gotcha #4852)
- [ ] 7.5 `pnpm audit` exit 0
- [ ] 7.6 DRY diff-scan clean (`pnpm test:dry:diff`)
- [ ] 7.7 Anti-pattern grep 0 occurrences in files touched by F3: `Promise.race`, `process.on.*SIGTERM`, `redis\.disconnect`, `fromBlock.*latest` — per R12 and Grill D4
- [ ] 7.8 LSP 0 errors, 0 `@ts-ignore`/`as any` without justification
- [ ] 7.9 ≥1 property test GREEN (fast-check retry schedule) — already verified in WU2
- [ ] 7.10 Evidence checklist: paste tsc output, test output, mutation report, semgrep output, audit output, grep output into PR description

---

## Dependency Graph

```
WU1 (seam primitives) ──→ WU3 (clients wiring) ──→ WU7 (gates)
     │
     ├──→ WU2 (property tests)
     │
     ├──→ WU4 (balance-monitor wiring)
     │
     ├──→ WU5 (nonce-queue wiring + P3 fix)
     │
     └──→ WU6 (volume-cap Lua wiring)
```

WU1 is the foundation — all wiring WUs (WU3–WU6) depend on it. WU2 depends on WU1 (needs the schedule implemented). WU3–WU6 are independent of each other (different files). WU7 depends on all.
