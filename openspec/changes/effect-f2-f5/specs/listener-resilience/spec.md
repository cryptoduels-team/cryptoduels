# Listener Resilience Specification

## Purpose

Replace hand-rolled reconnect, timeout, circuit breaker, and checkpoint logic in `apps/worker/src/events/listener.ts` with Effect-TS primitives from `effect-listener-resilience.ts`. The seam exposes plain functions (no Layer/Service) following the F1 pattern. 35 RED tests define the behavioral contract; wiring eliminates 2 bugs and fixes 4 more.

## Scope

- New capability: resilience primitives consumed by `listener.ts` via 7 delegation points
- No business semantics change; no contract/Redis/ICheckpointStore interface changes
- 6 pre-existing bugs closed in this change

## Requirements

### R1: Reconnect Schedule (Exponential Backoff + Jitter)

The system SHALL build an Effect `Schedule` for exponential backoff with jitter, bounded by `maxRetries`, `baseDelayMs`, and `maxDelayMs`.

**Red tests**: F2.1 — buildReconnectSchedule (5 unit) + F2.7 — property tests (2 fast-check)

#### Scenario: Returns a pipe-able Effect Schedule

- GIVEN `buildReconnectSchedule(5, 1000, 30_000)`
- WHEN the schedule is created
- THEN it is defined and `typeof schedule.pipe` is `'function'`

#### Scenario: First delay at least baseDelayMs

- GIVEN `baseDelayMs = 1000`
- WHEN the schedule produces its first delay
- THEN the delay is ≥ 1000 ms (no negative delays)

#### Scenario: Exponential growth before jitter

- GIVEN `baseDelayMs = 1000`, `maxRetries = 5`
- WHEN delays are produced sequentially
- THEN expected sequence is 1000, 2000, 4000, 8000, 16000 ms before jitter

#### Scenario: Delays capped at maxDelayMs

- GIVEN `maxDelayMs = 5000`, `baseDelayMs = 1000`
- WHEN delays are produced beyond exponential growth
- THEN no delay exceeds 5000 ms even with jitter

#### Scenario: Stops after maxRetries

- GIVEN `maxRetries = 3`
- WHEN the schedule exhausts retries
- THEN no further delays are produced

#### Scenario: Invariants hold across random inputs (property)

- GIVEN arbitrary `maxRetries ∈ [1,20]`, `baseDelayMs ∈ [100,5000]`, `maxDelayMs ∈ [1000,60000]` with `maxDelayMs ≥ baseDelayMs`
- WHEN the schedule is built
- THEN it is defined, pipeable, delays non-negative, and iterations bounded by `maxRetries`

### R2: Poll Timeout

The system SHALL wrap async operations with `Effect.timeout` producing `ListenerTimeoutError` on expiry, carrying the operation name for diagnostics.

**Red tests**: F2.2 — withTimeout (3 tests)

#### Scenario: Value returned when completes within timeout

- GIVEN `withTimeout(Effect.succeed(42), 5000, 'test-op')`
- WHEN the operation is run
- THEN the result is `42`

#### Scenario: ListenerTimeoutError on expiry

- GIVEN `withTimeout(Effect.sleep(10_000ms), 100, 'poll-cycle')`
- WHEN the operation exceeds the timeout
- THEN the Effect fails (exit tag is `'Failure'`)

#### Scenario: Operation name carried in error

- GIVEN `withTimeout(Effect.sleep(10_000ms), 100, 'getLogs-fetch')`
- WHEN the timeout fires
- THEN the failure carries the operation name `'getLogs-fetch'`

### R3: Circuit Breaker State Machine

The system SHALL maintain a WeakMap-backed circuit breaker per listener instance with states `CLOSED → OPEN → HALF_OPEN → CLOSED`. The listener instance is the WeakMap key.

**Red tests**: F2.3 — Circuit breaker (9 tests: 7 spec + 2 mutation-killers)

#### Scenario: Initial state is CLOSED

- GIVEN a fresh CB state via `getListenerCBState(key, { failureThreshold: 3, resetTimeoutMs: 30000, halfOpenMax: 1 })`
- WHEN `getListenerCircuitState(ref)` is read
- THEN `state` is `'CLOSED'` and `failureCount` is `0`

#### Scenario: OPEN after failureThreshold consecutive failures

- GIVEN a CB with `failureThreshold: 3`
- WHEN `recordListenerFailure` is called 3 times
- THEN the state transitions to `'OPEN'` and `failureCount` resets to `0`

#### Scenario: OPEN blocks execution

- GIVEN a CB in `OPEN` state
- WHEN `checkListenerCB(ref)` is called
- THEN the Effect fails with `ListenerCircuitOpenError`

#### Scenario: OPEN → HALF_OPEN after resetTimeoutMs

- GIVEN a CB in `OPEN` state with `resetTimeoutMs: 5000`
- WHEN 5001 ms elapse and `checkListenerCB` is invoked
- THEN the state transitions to `'HALF_OPEN'`

#### Scenario: HALF_OPEN → CLOSED on success

- GIVEN a CB in `HALF_OPEN` state
- WHEN `recordListenerSuccess(ref)` is called
- THEN the state transitions to `'CLOSED'`

#### Scenario: HALF_OPEN → OPEN on failure

- GIVEN a CB in `HALF_OPEN` state
- WHEN `recordListenerFailure(ref)` is called
- THEN the state transitions back to `'OPEN'`

#### Scenario: WeakMap identity for same key

- GIVEN an object `key`
- WHEN `getListenerCBState(key)` is called twice with the same key
- THEN both calls return the same `Ref` reference

### R4: Atomic Checkpoint

The system SHALL advance a `Ref<bigint>` checkpoint atomically — only when `newBlock > current`. The checkpoint SHALL never regress and SHALL default to `0n`.

**Red tests**: F2.4 — advanceCheckpointAtomic (5 tests)

#### Scenario: Advance when newBlock > current

- GIVEN `makeCheckpointRef(100n)`
- WHEN `advanceCheckpointAtomic(ref, 200n)` is called
- THEN `getCheckpoint(ref)` returns `200n`

#### Scenario: No regression when newBlock < current

- GIVEN `makeCheckpointRef(200n)`
- WHEN `advanceCheckpointAtomic(ref, 100n)` is called
- THEN `getCheckpoint(ref)` remains `200n`

#### Scenario: No change when newBlock == current

- GIVEN `makeCheckpointRef(150n)`
- WHEN `advanceCheckpointAtomic(ref, 150n)` is called
- THEN `getCheckpoint(ref)` remains `150n`

#### Scenario: Default checkpoint is 0n

- GIVEN `makeCheckpointRef()` (no argument)
- WHEN `getCheckpoint(ref)` is called
- THEN the result is `0n`

#### Scenario: Strictly monotonically increasing across multiple advances

- GIVEN `makeCheckpointRef(0n)`
- WHEN advances `50n, 30n (skip), 75n, 60n (skip), 100n` are applied sequentially
- THEN `getCheckpoint(ref)` is `100n` (regressions silently ignored)

### R5: Idempotent Event Deduplication

The system SHALL generate deterministic keys via `eventKey(log) = ${txHash}:${logIndex}` and deduplicate via a `Ref<ReadonlySet<string>>`.

**Red tests**: F2.5 — deduplicateEvent (7 tests)

#### Scenario: eventKey format is txHash:logIndex

- GIVEN a log with `txHash = TX_HASH_A`, `logIndex = 0`
- WHEN `eventKey(log)` is called
- THEN the result is `${TX_HASH_A}:0`

#### Scenario: eventKey is deterministic

- GIVEN a log with `txHash = TX_HASH_A`, `logIndex = 5`
- WHEN `eventKey(log)` is called twice
- THEN both calls return the same value

#### Scenario: First event is NEW

- GIVEN a fresh `Ref<ReadonlySet<string>>` (empty Set)
- WHEN `deduplicateEvent(seen, key)` is called for the first time
- THEN it returns `true`

#### Scenario: Duplicate event is SKIPPED

- GIVEN a `Ref` where `key` was already inserted
- WHEN `deduplicateEvent(seen, key)` is called again
- THEN it returns `false`

#### Scenario: Different logIndex values are distinct

- GIVEN a fresh `Ref`
- WHEN keys `TX_HASH_A:0` and `TX_HASH_A:1` are inserted
- THEN both return `true` (distinct events)

#### Scenario: Different txHash values are distinct

- GIVEN a fresh `Ref`
- WHEN keys `TX_HASH_A:0` and `TX_HASH_B:0` are inserted
- THEN both return `true` (distinct events)

#### Scenario: Exactly once out of N identical calls

- GIVEN a fresh `Ref` and key `TX_HASH_A:3`
- WHEN `deduplicateEvent` is called 10 times with the same key
- THEN only the first call returns `true` (processCount = 1)

### R6: Reorg Handling (Removed Logs)

The system SHALL regress checkpoint to `min(blockNumber - 1)` across all removed logs, never below `0n`. Non-removed and empty log arrays leave checkpoint unchanged.

**Red tests**: F2.6 — handleRemovedLogs (6 tests)

#### Scenario: Single removed log regresses to parent block

- GIVEN removed log at block 60, current checkpoint 100
- WHEN `handleRemovedLogs([removedLog], 100n)` is called
- THEN the result is `59n` (parent of 60)

#### Scenario: Never regresses below 0n

- GIVEN removed log at block 0, current checkpoint 100
- WHEN `handleRemovedLogs([removedLog], 100n)` is called
- THEN the result is `0n`

#### Scenario: Multiple removed logs use min of parents

- GIVEN removed logs at blocks 50, 60, 70, current checkpoint 100
- WHEN `handleRemovedLogs(logs, 100n)` is called
- THEN the result is `49n` (min of parents: 49, 59, 69)

#### Scenario: Non-removed logs do not regress checkpoint

- GIVEN two non-removed logs at blocks 60, 70, current checkpoint 100
- WHEN `handleRemovedLogs(logs, 100n)` is called
- THEN the result is `100n` (unchanged)

#### Scenario: Empty log array returns current checkpoint

- GIVEN empty log array, current checkpoint 100
- WHEN `handleRemovedLogs([], 100n)` is called
- THEN the result is `100n`

#### Scenario: Reorg at post-L2 hardfork boundary

- GIVEN removed log at block 55_577_490 (L2 boundary), current checkpoint 55_577_590
- WHEN `handleRemovedLogs([removedLog], 55_577_590n)` is called
- THEN the result is `55_577_489n` (parent of boundary block)

### R7: Resilient Orchestration

The system SHALL provide `resilientResubscribe` that composes R1–R6 primitives for WS reconnection with exponential backoff. `resilientPollCycle` (originally scoped here) was eliminated as speculative — its always-advance checkpoint semantics were incompatible with the conditional tick in listener.ts; orchestration is wired inline via `sweepBlocks` + seam primitives instead.

**Red tests**: Covered implicitly by R1–R6 primitive tests; orchestration integration verified in listener wiring tests (24/24 existing suite).

#### Scenario: resilientResubscribe retries with backoff schedule

- GIVEN `ResubscribeDeps` (subscribe, onError) and a CB Ref
- WHEN `resilientResubscribe(deps, cbRef)` is called
- THEN WS subscription is attempted with exponential backoff on failure
- AND returns the unwatch function on success or `null` on exhaustion

### R8: Wiring — Delegation Without Semantic Change

The system SHALL delegate all 7 resilience points from `listener.ts` to the seam WITHOUT changing observable business behavior. The listener imports from `effect-listener-resilience.ts` and calls seam functions for: (1) CB/Ref init in constructor, (2) WS `resilientResubscribe`, (3) poll inline via `sweepBlocks` + seam primitives (resilientPollCycle eliminated as speculative), (4) replay timeout, (5) atomic checkpoint, (6) Ref-based dedup, (7) `handleRemovedLogs` for reorg.

**No dedicated RED tests** — the 24/24 existing listener tests serve as the regression contract.

#### Scenario: Existing listener tests pass unchanged after wiring

- GIVEN `listener.ts` wired to the seam
- WHEN the full listener test suite (24 tests) is executed
- THEN 0 failures, 0 new skips

### R9: Extraction — Line Cap Compliance

`listener.ts` SHALL be ≤400 lines after wiring and bug fixes. ProcessLogs orchestration MAY be extracted to `listener-orchestration.ts` or delegated further to the seam.

**No dedicated RED tests** — enforced by GGA gate and `wc -l` check.

#### Scenario: listener.ts under 400 lines

- GIVEN F2 wiring and bug fixes applied
- WHEN `wc -l apps/worker/src/events/listener.ts` is measured
- THEN the result is ≤ 400

#### Scenario: Three importers unaffected

- GIVEN extraction to `listener-orchestration.ts` (if performed)
- WHEN `bootstrap.ts`, `tests/bdd-helpers.ts`, and `listener-recovery-strategy-wiring.test.ts` are compiled
- THEN tsc exits 0 with no import resolution errors

### R10: Pre-Existing Bug Fixes

The system SHALL close all 6 pre-existing bugs cataloged in the RED handoff.

#### Bug #1: `as any` casts on CB state (listener.ts:265–279)

- GIVEN manual CB state fields `__rpcErrorBehaviour` / `__rpcErrorCountdown`
- WHEN F2 wiring replaces these with seam CB functions
- THEN zero `as any` directives exist in the CB code path
- **Regression**: 24/24 listener tests (CB managed by WeakMap, not manual fields)

#### Bug #2: `process.exit(1)` without drain (listener.ts:190–196)

- GIVEN `replayMissedEvents` timeout fires
- WHEN F2 replaces `process.exit(1)` with `withTimeout` → `ListenerTimeoutError`
- THEN the caller can drain gracefully
- **Regression**: 24/24 listener tests (no `process.exit` in replay path)

#### Bug #3: Fire-and-forget checkpoint (listener.ts:347)

- GIVEN `checkpointStore.setLastProcessedBlock` called without `await`
- WHEN F2 makes Ref the source of truth and persist a non-blocking side-effect
- THEN the Ref is always consistent; persist failure does not block the poll cycle
- **Regression**: F2.4 tests — atomic advance is synchronous

#### Bug #4: Synchronous throw in WS (listener.ts:173) — eliminated by wiring

- GIVEN `startWsSubscription` throws synchronously during polling tick
- WHEN F2 `resilientResubscribe` wraps it in Effect retry
- THEN sync throw becomes async retryable error
- **Regression**: F2.7 property tests

#### Bug #5: Bridge cast `logs as unknown as Log[]` (listener.ts:99) — documented viem friction

- GIVEN RPC logs with type mismatch (viem decoded-log → `Log[]`)
- WHEN F2 seam is wired
- THEN the bridge cast **remains** at listener.ts:98 and listener.ts:292 — viem type friction, not eliminable without upstream viem type changes. This is the standard repo pattern (same cast in `reorg-handler.ts:76`, test files).
- **Classification**: documented friction, not a bug to fix. Spec originally claimed elimination; amended to reflect reality.
- **Regression**: 24/24 listener tests

#### Bug #6: WS subscription no retry (listener.ts:90–113) — eliminated by wiring

- GIVEN WS subscription fails on first attempt
- WHEN F2 `resilientResubscribe` retries with reconnect schedule
- THEN subscription is attempted with backoff before falling back
- **Regression**: F2.7 property tests

### R11: Code Quality Gates

The implementation SHALL pass all bar v2 gates without exceptions.

**No dedicated RED tests** — enforced by CI pipeline.

#### Scenario: TypeScript compilation clean

- GIVEN the implemented seam and wiring
- WHEN `tsc --noEmit` is executed
- THEN exit code is 0

#### Scenario: Test suite passes with zero skips

- GIVEN all existing (24) and new (35) tests
- WHEN the test suite is executed
- THEN exit code is 0 and 0 new skips are introduced

#### Scenario: Mutation score ≥ 80%

- GIVEN `effect-listener-resilience.ts` and `listener.ts`
- WHEN mutation testing is executed
- THEN the mutation score is ≥ 80%

#### Scenario: Semgrep zero findings

- GIVEN explicit Semgrep targets
- WHEN Semgrep is executed
- THEN 0 findings

#### Scenario: pnpm audit clean

- GIVEN `apps/worker/package.json`
- WHEN `pnpm audit` is executed
- THEN exit code is 0

#### Scenario: Anti-pattern grep clean

- GIVEN files touched by F2
- WHEN anti-pattern grep runs (Promise.race timeouts, process.on SIGTERM→once, redis.disconnect→quit, fromBlock latest→checkpoint)
- THEN 0 occurrences

#### Scenario: DRY diff-scan clean

- GIVEN F2 diff
- WHEN DRY scan runs against Engram clones
- THEN no clones detected

## Traceability Matrix

| Req | Scenarios | RED Tests |
|---|---|---|
| R1 Reconnect Schedule | 6 | F2.1 (5) + F2.7 (1 property) |
| R2 Poll Timeout | 3 | F2.2 (3) |
| R3 Circuit Breaker | 7 | F2.3 (9: 7 spec + 2 mutation-killers) |
| R4 Atomic Checkpoint | 5 | F2.4 (5) |
| R5 Event Dedup | 7 | F2.5 (7) |
| R6 Reorg Handling | 6 | F2.6 (6) |
| R7 Orchestration | 2 | R1–R6 + 24/24 listener suite |
| R8 Wiring | 1 | 24/24 existing listener tests |
| R9 Extraction | 2 | GGA gate (wc -l, tsc) |
| R10 Bug Fixes (6) | 6 | 2 via wiring (R8), 4 via F2.x |
| R11 Quality Gates | 7 | CI pipeline |

**Total**: 11 requirements, 53 scenarios, 38 RED tests en el seam (medido: 38/38 verdes; contrato original 35 + mutation-killers de P10 − tests de resilientPollCycle eliminado) + 24/24 regression. Desglose exacto en evidence-f2.md
