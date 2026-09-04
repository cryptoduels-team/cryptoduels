# Operator Resilience Specification

## Purpose

Harden the operator wallet write path with Effect-TS resilience primitives. A pure-function seam (`effect-operator-resilience.ts`) provides typed error classification, retry schedules, timeout wrappers, gas enforcement, and pre-send simulation. Four in-place class hardening passes wire the seam into `clients.ts`, `balance-monitor.ts`, `nonce-queue.ts`, and `volume-cap.ts`. 23 RED tests define the behavioral contract; no API signatures change. Blast radius: 1 caller per class.

## Scope

- New capability: 7 pure Effect functions in `effect-operator-resilience.ts` (seam)
- Modified: `clients.ts` (B1 wiring), `balance-monitor.ts` (G2 retry+timeout), `nonce-queue.ts` (G4 retry+logging), `volume-cap.ts` (G3 atomic Lua)
- No changes: `rbf.ts`, `tx-limiter.ts`, `nonce-persist.ts`, `abi.ts`
- Excluded: `ws/saga/*` (F4), `infra/circuit-breaker.ts` (F4), key rotation (G5→F5)

## Requirements

### R1: Operator Retry Schedule

The system SHALL build an Effect `Schedule` via `buildOperatorRetrySchedule(maxRetries, baseDelayMs, maxDelayMs)` using `Schedule.recurs(n)` + `addDelay(Metadata.attempt)`. The schedule SHALL produce exponential backoff with jitter, bounded by the three parameters. Effect 4.0.0-rc.112: `Schedule.recurs` NOT `Schedule.forever`/`Schedule.recurrence`; `addDelay(Metadata.attempt)` returns `Effect<Duration>`.

**RED tests**: A8 (2 property tests — fast-check, ≥1 required per D4)

#### Scenario: Schedule is defined and pipeable

- GIVEN `buildOperatorRetrySchedule(5, 1000, 30_000)`
- WHEN the schedule is created
- THEN it is defined and `typeof schedule.pipe` is `'function'`

#### Scenario: Schedule respects maxRetries bound for all N (property)

- GIVEN arbitrary `maxRetries ∈ [1,10]`, `baseDelayMs ∈ [100,2000]`
- WHEN `buildOperatorRetrySchedule(maxRetries, baseDelayMs, 30_000)` is called
- THEN the schedule is defined and pipeable

### R2: Per-Attempt Timeout

The system SHALL wrap async operations with `withOperatorTimeout(effect, ms, method)` producing `OperatorTimeoutError` on expiry, carrying the method name and timeoutMs.

**RED tests**: A5 (2 tests)

#### Scenario: Timeout error on slow operation

- GIVEN `withOperatorTimeout(Effect.sleep(60_000), 100, 'createDuel')`
- WHEN the operation exceeds the timeout
- THEN the Effect fails with `OperatorTimeoutError` carrying `method='createDuel'` and `timeoutMs=100`

#### Scenario: Value returned within timeout

- GIVEN `withOperatorTimeout(Effect.succeed('0xhash'), 5000, 'resolveDuel')`
- WHEN the operation completes within timeout
- THEN the result is `'0xhash'`

### R3: Gas Floor + Cap Enforcement

The system SHALL provide `enforceOperatorGasCaps(params)` that floors `maxPriorityFeePerGas` at `GAS_FLOOR_PRIORITY_FEE` (20 gwei) and caps `maxFeePerGas` at `GAS_FEE_CAP` (200 gwei) per Ronin L2 post-migration.

**RED tests**: A6 (4 tests)

#### Scenario: Floor applied to low priority fee

- GIVEN `maxPriorityFeePerGas: parseGwei('5'), maxFeePerGas: parseGwei('100')`
- WHEN `enforceOperatorGasCaps` is called
- THEN `maxPriorityFeePerGas` ≥ `GAS_FLOOR_PRIORITY_FEE`

#### Scenario: Cap applied to high fee

- GIVEN `maxPriorityFeePerGas: parseGwei('30'), maxFeePerGas: parseGwei('500')`
- WHEN `enforceOperatorGasCaps` is called
- THEN `maxFeePerGas` ≤ `GAS_FEE_CAP`

#### Scenario: Values within bounds pass through unchanged

- GIVEN `maxPriorityFeePerGas: parseGwei('25'), maxFeePerGas: parseGwei('100')`
- WHEN `enforceOperatorGasCaps` is called
- THEN both values are unchanged

#### Scenario: Both floor and cap applied simultaneously

- GIVEN `maxPriorityFeePerGas: parseGwei('1'), maxFeePerGas: parseGwei('1000')`
- WHEN `enforceOperatorGasCaps` is called
- THEN `maxPriorityFeePerGas` equals `GAS_FLOOR_PRIORITY_FEE` and `maxFeePerGas` equals `GAS_FEE_CAP`

### R4: Typed Error Classification

The system SHALL classify errors via `isDeterministicRevert(error)` (matches `execution reverted`/`call revert exception`/`insufficient funds` → true) and `isTransientOperatorError(error)` (matches `ECONNRESET`/`ETIMEDOUT`/`rate limit`/`nonce too low`/`replacement underpriced` → true). Unknown errors are NOT transient (conservative).

**RED tests**: A7 (4 tests)

#### Scenario: Deterministic revert identified

- GIVEN `Error('execution reverted: owner only')`
- WHEN `isDeterministicRevert` is called
- THEN it returns `true`

#### Scenario: Transient error not classified as deterministic

- GIVEN `Error('ECONNRESET')`
- WHEN `isDeterministicRevert` is called
- THEN it returns `false`

#### Scenario: Transient error identified

- GIVEN `Error('ECONNRESET')`
- WHEN `isTransientOperatorError` is called
- THEN it returns `true`

#### Scenario: Deterministic revert not classified as transient

- GIVEN `Error('execution reverted: paused')`
- WHEN `isTransientOperatorError` is called
- THEN it returns `false`

### R5: Pre-Send Simulation

The system SHALL provide `simulatePreSend(simulationEffect, sendEffect, method, contractAddress)` that runs `eth_call` dry-run before real send. On revert → `OperatorSimulationError` with `contractAddress` and `method` fields. On success → passes simulation result to send effect. Simulation uses viem `publicClient.call()` → `ContractFunctionExecutionError` with `revertData`.

**RED tests**: A1 (2 tests) + A2 (1 test)

#### Scenario: Simulation revert blocks real send

- GIVEN `simulationEffect` that fails with `Error('execution reverted: Vault is paused')`
- WHEN `simulatePreSend(simulationRevert, sendEffect, 'createDuel', VAULT)` is run
- THEN `sendEffect` is NEVER called and the Effect fails

#### Scenario: OperatorSimulationError carries contract metadata

- GIVEN a simulation revert
- WHEN `simulatePreSend` fails
- THEN the error is `instanceof OperatorSimulationError` with `contractAddress=VAULT` and `method='createDuel'`

#### Scenario: Successful simulation passes through to send

- GIVEN `simulationEffect` that succeeds with `{ gasEstimate: 100_000n }`
- WHEN `simulatePreSend(simulationOk, sendEffect, 'createDuel', VAULT)` is run
- THEN `sendEffect` is called once with the simulation result and returns the tx hash

### R6: Resilient Transaction Send

The system SHALL provide `sendOperatorTransaction(sendEffect, method)` that composes `Effect.retry` with `isTransientOperatorError` guard and `withOperatorTimeout`. Deterministic reverts → `OperatorDeterministicRevertError` (fail-fast, 0 retries). Transient errors → `OperatorTransientRpcError` with `method` and `attempts` fields after max retries.

**RED tests**: A3 (2 tests) + A4 (1 test)

#### Scenario: Transient failure retried, succeeds on attempt N

- GIVEN a send effect that fails with `ECONNRESET` twice, then succeeds
- WHEN `sendOperatorTransaction(sendEffect, 'createDuel')` is run
- THEN the result is the tx hash and `sendFn` was called 3 times

#### Scenario: Transient error after max retries surfaces typed error

- GIVEN a send effect that always fails with `rate limit exceeded`
- WHEN `sendOperatorTransaction(sendEffect, 'resolveDuel')` is run
- THEN the Effect fails with `OperatorTransientRpcError` carrying `method='resolveDuel'` and `attempts ≥ 1`

#### Scenario: Deterministic revert fails fast with zero retries

- GIVEN a send effect that fails with `execution reverted: insufficient balance`
- WHEN `sendOperatorTransaction(sendEffect, 'createDuel')` is run
- THEN `sendFn` is called exactly 1 time and the error is `OperatorDeterministicRevertError`

### R7: Clients Seam Wiring (B1)

The system SHALL wire `sendOperatorTransaction` in `clients.ts` to delegate to the effect-operator-resilience seam. The wrapper SHALL pass deterministic reverts to `OperatorDeterministicRevertError` and transient failures to `OperatorTransientRpcError`. The `throw new Error('NotYetImplemented')` stub SHALL be removed.

**RED tests**: B1 (2 tests) + B2 (1 regression)

#### Scenario: Deterministic revert routes through seam

- GIVEN a deterministic revert `Effect.fail(Error('execution reverted: DUEL_ALREADY_EXISTS'))`
- WHEN `clientSend(sendEffect, 'createDuel')` is called
- THEN the result rejects with `_tag: 'OperatorDeterministicRevertError'`

#### Scenario: Transient failure routes through seam

- GIVEN a transient failure `Effect.fail(Error('connection reset'))`
- WHEN `clientSend(sendEffect, 'createDuel')` is called
- THEN the result rejects with `_tag: 'OperatorTransientRpcError'`

#### Scenario: wrapWithResilience is importable (regression)

- WHEN `wrapWithResilience` is imported from `effect-rpc-layer.ts`
- THEN it is a function

### R8: Balance Monitor Resilience (G2)

The system SHALL wrap `publicClient.getBalance()` inside `OperatorBalanceMonitor.check()` with `Effect.tryPromise` + `buildOperatorRetrySchedule` + `Effect.timeout`. On failure → status with `operatorRon: 0n`. Class API unchanged — `check()` returns `Promise<BalanceStatus>`.

**RED tests**: C1 (2 tests) + C2 (2 tests)

#### Scenario: getBalance retries on transient RPC failure

- GIVEN a client that fails 2 times then succeeds on 3rd call
- WHEN `monitor.check()` is called
- THEN `getBalance` is called 3 times

#### Scenario: Persistent failure returns error status after retries

- GIVEN a client that always fails (10 failures)
- WHEN `monitor.check()` is called
- THEN `getBalance` is called 3 times and `result.operatorRon` is `0n`

#### Scenario: Timeout resolves with error status

- GIVEN a client that hangs for 60s
- WHEN `monitor.check()` is called
- THEN the result has `tier` and `checkedAt` properties and `operatorRon: 0n`

#### Scenario: Multiple sequential failures do not corrupt monitor state

- GIVEN a client that always fails
- WHEN 3 concurrent `monitor.check()` calls are made
- THEN all 3 return status objects with the same `tier` value

### R9: Nonce Queue Sync Resilience (G4)

The system SHALL wrap `publicClient.getTransactionCount()` inside `NonceQueue.sync()` with `Effect.tryPromise` + `buildOperatorRetrySchedule(3, 500, 10_000)` + `Effect.timeout(Duration.millis(15_000))`. Class signature stays `async sync(): Promise<void>`.

**RED tests**: D1 (2 tests) + D2 (1 test)

#### Scenario: sync retries getTransactionCount on transient failure

- GIVEN a client that fails 3 times then succeeds on 4th call
- WHEN `queue.sync()` is called
- THEN `getTransactionCount` is called 4 times and sync succeeds

#### Scenario: sync throws after max retries exhausted

- GIVEN a client that always fails with `ECONNRESET`
- WHEN `queue.sync()` is called
- THEN `getTransactionCount` is called 3 times and the error propagates

#### Scenario: sync timeout does not corrupt queue state

- GIVEN a queue with `currentNonce` set from prior sync
- WHEN `getTransactionCount` hangs and sync times out
- THEN `queue.isAccepting` remains `true`

### R10: Nonce Queue Structured Logging (P3 fix)

The system SHALL replace the two silent `.catch(() => {})` at `nonce-queue.ts:141` and `nonce-queue.ts:149` with structured `logger.error` calls including `action`, `error`, and `id` fields.

**RED tests**: D3 (2 tests)

#### Scenario: Sync failure logs structured JSON

- GIVEN a client where `getTransactionCount` always fails
- WHEN `queue.sync()` throws
- THEN `console.error` (or logger.error) is called with structured JSON

#### Scenario: Retry failure in processNext logs structured JSON

- GIVEN a queue with a failing tx and a failing sync
- WHEN `queue.enqueue('failing-tx', execute)` throws
- THEN `console.error` (or logger.error) is called with structured JSON on retry failure

### R11: Volume Cap Atomic Lua Script (G3)

The system SHALL replace separate `redis.incr(key)` + `redis.expire(key, ttl)` with `redis.eval(LUA_SCRIPT, 1, key, ttl)` where `LUA_SCRIPT` contains `INCR` and `EXPIRE`/`PEXPIRE` atomically. On `eval` failure → fall back to in-memory counter (E3 regression). The `LUA_SCRIPT` constant MUST contain both `INCR` and `EXPIRE`/`PEXPIRE` commands.

**RED tests**: E1 (2 tests) + E2 (3 tests) + E3 (1 regression)

#### Scenario: eval called exactly once

- GIVEN a `VolumeCap` with mock Redis
- WHEN `checkAndIncrement()` is called
- THEN `eval` is called exactly 1 time

#### Scenario: incr and expire never called directly

- GIVEN a `VolumeCap` with mock Redis
- WHEN `checkAndIncrement()` is called
- THEN `incr` and `expire` are never called

#### Scenario: eval script contains INCR and EXPIRE

- GIVEN a `VolumeCap` with mock Redis
- WHEN `checkAndIncrement()` is called
- THEN the eval script contains both `INCR` and `EXPIRE` (or `PEXPIRE`)

#### Scenario: Crash window eliminated — no key without TTL

- GIVEN a mock where `eval` fails with `ECONNRESET`
- WHEN `checkAndIncrement()` is called
- THEN `redis.ttl(COUNTER_KEY)` returns `-2` (key does not exist)

#### Scenario: eval mock simulates INCR+TTL for downstream

- GIVEN a mock `eval` that simulates atomic INCR+EXPIRE
- WHEN `checkAndIncrement()` is called
- THEN the result has `allowed: true` and `redis.ttl(COUNTER_KEY)` > 0

#### Scenario: eval failure falls back to in-memory (regression #4193)

- GIVEN a Redis client where `eval` throws `ECONNREFUSED`
- WHEN `checkAndIncrement()` is called
- THEN the result has an `allowed` property (graceful degradation)

### R12: Anti-Pattern Grep (D4 bar)

The system SHALL have zero occurrences of the D4 anti-patterns in all files touched by this change: `Promise.race` timeouts, `process.on('SIGTERM'` → `once`, `redis.disconnect` → `quit`, `fromBlock latest` → checkpoint, `TODO`, `FIXME`, `console.log`, `as any`.

**No dedicated RED tests** — enforced by grep gate.

#### Scenario: Anti-pattern grep clean on touched files

- GIVEN files: `effect-operator-resilience.ts`, `clients.ts`, `balance-monitor.ts`, `nonce-queue.ts`, `volume-cap.ts`
- WHEN anti-pattern grep runs
- THEN 0 occurrences

### R13: Quality Gates (D4 bar)

The system SHALL pass all bar v2 gates: `tsc --noEmit` 0 errors, `pnpm --filter worker test` 0 failures, mutation score ≥ 80% (blocking), ≥ 1 property test per new Effect pipeline (A8 provides 2), 0 pre-existing bugs unfixed (P3 fixed in this change). P4 (Stryker-disabled branch in nonce-persist) is a verification item for P10/P11, not a blocking requirement.

**No dedicated RED tests** — enforced by CI pipeline.

#### Scenario: TypeScript compilation clean

- GIVEN the implemented seam and wiring
- WHEN `tsc --noEmit` is executed
- THEN exit code is 0

#### Scenario: Mutation score ≥ 80%

- GIVEN `effect-operator-resilience.ts` and wired files
- WHEN Stryker mutation testing is executed
- THEN the mutation score is ≥ 80%

#### Scenario: Existing tests pass with zero regressions

- GIVEN all pre-existing operator tests (non-resilience)
- WHEN the full test suite is executed
- THEN 0 failures, 0 new skips

## Traceability Matrix

| Req | Scenarios | RED Tests | Grill |
|---|---|---|---|
| R1 Retry Schedule | 2 | A8 (2 property) | A8, D4 |
| R2 Per-Attempt Timeout | 2 | A5 (2) | A5 |
| R3 Gas Floor+Cap | 4 | A6 (4) | A6 |
| R4 Error Classification | 4 | A7 (4) | A7 |
| R5 Pre-Send Simulation | 3 | A1 (2) + A2 (1) | G1 |
| R6 Resilient Tx Send | 3 | A3 (2) + A4 (1) | G1 |
| R7 Clients Wiring | 3 | B1 (2) + B2 (1) | B1 |
| R8 Balance Monitor | 4 | C1 (2) + C2 (2) | G2 |
| R9 Nonce Sync Retry | 3 | D1 (2) + D2 (1) | G4 |
| R10 Nonce Logging | 2 | D3 (2) | P3, G4 |
| R11 Volume Cap Lua | 6 | E1 (2) + E2 (3) + E3 (1) | G3 |
| R12 Anti-Pattern Grep | 1 | grep gate | D4 |
| R13 Quality Gates | 3 | CI pipeline | D4 |

**Total**: 13 requirements, 40 scenarios, 23 RED tests (official) + 11 regression = 34 tests. Excluded: key rotation (G5 → F5), saga (F4).
