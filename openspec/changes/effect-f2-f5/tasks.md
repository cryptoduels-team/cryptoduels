# Tasks: Effect-TS F2 — Event Listener Resilience

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | 350–420 (seam GREEN ~130, property ~25, orchestration ~50, wiring ~30, bug-fixes ~20, extraction ~80, verification 0) |
| 400-line budget risk | High — listener.ts is 399 lines pre-wiring; extraction mandatory |
| Chained PRs recommended | No |
| Suggested split | Single PR (grill D1: one PR per phase) |
| Delivery strategy | single-pr (grill D1) |
| Chain strategy | size-exception (bar v2 gates enforce quality within single PR) |

Decision needed before apply: No
Chained PRs recommended: No
Chain strategy: size-exception
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Focused test command | Runtime harness | Rollback boundary |
|------|------|-----------|----------------------|-----------------|-------------------|
| WU1 | Seam primitives GREEN (R1–R6) | PR 1 | `vitest run effect-listener-resilience` | `N/A — unit tests only` | `effect-listener-resilience.ts` only |
| WU2 | Property tests GREEN (R1) | PR 1 | `vitest run effect-listener-resilience -t "property"` | `N/A — fast-check unit` | `effect-listener-resilience.test.ts` only |
| WU3 | Orchestration GREEN (R7) | PR 1 | `vitest run effect-listener-resilience` | `N/A — unit tests` | `effect-listener-resilience.ts` append |
| WU4 | Wire listener.ts (R8, 7 points) | PR 1 | `vitest run listener` | `N/A — existing suite` | `listener.ts` only |
| WU5 | Bug fixes #2/#3/#5 (R10) | PR 1 | `vitest run listener` | `N/A — existing suite` | `listener.ts` inline |
| WU6 | Extract recovery strategy (R9) | PR 1 | `vitest run listener && wc -l listener.ts` | `N/A — static check` | New file `listener-recovery-strategy.ts` |
| WU7 | Bar v2 gates | PR 1 | Full CI | `N/A — CI gates` | Verification only |

---

## WU1: Implement Seam Primitives GREEN (R1–R6)

**Spec**: R1 (Reconnect Schedule), R2 (Poll Timeout), R3 (Circuit Breaker), R4 (Atomic Checkpoint), R5 (Event Dedup), R6 (Reorg Handling)
**Tests**: 33 unit tests RED → GREEN (F2.1: 5, F2.2: 3, F2.3: 7, F2.4: 5, F2.5: 7, F2.6: 6)
**Est lines**: ~130 added to `effect-listener-resilience.ts` (stubs → real implementations)

- [ ] 1.1 Implement `buildReconnectSchedule(maxRetries, baseDelayMs, maxDelayMs)` — Effect Schedule with exponential backoff + jitter, capped at maxDelayMs, stops after maxRetries. Test: F2.1 (5 tests)
- [ ] 1.2 Implement `withTimeout(operation, timeoutMs, operationName)` — Effect.timeout wrapping, produces `ListenerTimeoutError` on expiry with operation name. Test: F2.2 (3 tests)
- [ ] 1.3 Implement CB state machine: `getListenerCBState` (WeakMap-backed), `recordListenerFailure`, `recordListenerSuccess`, `checkListenerCB`, `getListenerCircuitState` — states CLOSED→OPEN→HALF_OPEN→CLOSED, defaults failureThreshold=3, resetTimeoutMs=30s, halfOpenMax=1. Test: F2.3 (7 tests)
- [ ] 1.4 Implement atomic checkpoint: `makeCheckpointRef(initial?)`, `advanceCheckpointAtomic(ref, newBlock)`, `getCheckpoint(ref)` — Ref\<bigint\>, only advances when newBlock > current, defaults 0n. Test: F2.4 (5 tests)
- [ ] 1.5 Implement dedup: `eventKey(log)` (txHash:logIndex format), `deduplicateEvent(seenRef, key)` — Ref\<ReadonlySet\<string\>\>, returns true on first insert. Test: F2.5 (7 tests)
- [ ] 1.6 Implement reorg: `handleRemovedLogs(logs, currentCheckpoint)` — regresses to min(blockNumber-1) of removed logs, never below 0n. Test: F2.6 (6 tests)
- [ ] 1.7 Verify: `tsc --noEmit` exit 0, `vitest run effect-listener-resilience` exit 0, 33/33 GREEN

## WU2: Property Tests for Reconnect Schedule (R1)

**Spec**: R1 Scenario 6 (invariants across random inputs)
**Tests**: 2 fast-check RED → GREEN
**Est lines**: ~25 added to `effect-listener-resilience.test.ts`

- [ ] 2.1 Add fast-check property test: arbitrary maxRetries∈[1,20], baseDelayMs∈[100,5000], maxDelayMs∈[1000,60000] — schedule defined, pipeable, delays non-negative, iterations bounded
- [ ] 2.2 Add fast-check property test: maxDelayMs ≥ baseDelayMs invariant — no delay exceeds maxDelayMs
- [ ] 2.3 Verify: `vitest run effect-listener-resilience` exit 0, 35/35 GREEN (33 unit + 2 property)

## WU3: Implement Orchestration GREEN (R7)

**Spec**: R7 (Resilient Orchestration) — resilientPollCycle, resilientResubscribe
**Tests**: 2 scenarios validated via R1–R6 primitives + existing suite
**Est lines**: ~50 appended to `effect-listener-resilience.ts`

- [ ] 3.1 Implement `resilientPollCycle(deps, checkpointRef, cbRef, options?)` — composes CB check → timeout-wrapped fetch → process → atomic checkpoint advance → async persist side-effect
- [ ] 3.2 Implement `resilientResubscribe(deps, cbRef, options?)` — WS subscription with exponential backoff retry, returns unwatch on success or null on exhaustion
- [ ] 3.3 Verify: `tsc --noEmit` exit 0, seam total ~330 lines

## WU4: Wire listener.ts to Seam (R8, 7 Delegation Points)

**Spec**: R8 (Wiring — Delegation Without Semantic Change)
**Tests**: 24/24 existing listener tests GREEN
**Est lines**: ~30 modifications in `listener.ts`

- [ ] 4.1 Constructor: init `cbRef = getListenerCBState(this, {failureThreshold:3, resetTimeoutMs:30_000, halfOpenMax:1})`, `seenEvents = Ref.makeUnsafe(ReadonlySet<string>())`, `checkpointRef = makeCheckpointRef(this.lastProcessedBlock)`
- [ ] 4.2 `start()`: load checkpoint from ICheckpointStore → Ref via `advanceCheckpointAtomic`
- [ ] 4.3 `processLogs()`: replace EventDedup with `deduplicateEvent(this.seenEvents, eventKey(log))`, replace inline CB check with seam
- [ ] 4.4 `startWsSubscription()`: replace try/catch with `resilientResubscribe({subscribe, onError}, this.cbRef)`
- [ ] 4.5 Polling path: delegate to `resilientPollCycle(deps, checkpointRef, this.cbRef)`
- [ ] 4.6 Checkpoint advance: `await advanceCheckpointAtomic(this.checkpointRef, maxBlock)` + async persist side-effect `.catch(log)`
- [ ] 4.7 Verify: `vitest run listener` exit 0, 24/24 GREEN, 0 new skips

## WU5: Explicit Bug Fixes #2/#3/#5 (R10)

**Spec**: R10 Bug #2 (process.exit), #3 (fire-and-forget checkpoint), #5 (bridge cast)
**Tests**: 24/24 listener regression + F2.4 tests
**Est lines**: ~20 modifications in `listener.ts`

- [ ] 5.1 Bug #2 (L190–196): replace `setTimeout`+`process.exit(1)` in `replayMissedEvents` with `withTimeout(Effect.tryPromise(...), 120_000, 'replay-missed-events')` → `ListenerTimeoutError` → graceful log + continue
- [ ] 5.2 Bug #3 (L347): `checkpointStore.setLastProcessedBlock` already made fire-and-forget in WU4.6; verify no `await` on persist, Ref is source of truth
- [ ] 5.3 Bug #5 (L99, L283): remove `logs as unknown as Log[]` casts — seam types `PollDeps.fetchLogs` as `Promise<Log[]>` handles boundary
- [ ] 5.4 Verify: `vitest run listener` exit 0, 24/24 GREEN; anti-pattern grep for `process.exit` and `as any` in listener.ts → 0 occurrences

## WU6: Extract listener-recovery-strategy.ts (R9 Line Cap)

**Spec**: R9 (Extraction — Line Cap Compliance) + Design D1
**Tests**: 24/24 GREEN + `wc -l listener.ts` ≤ 400
**Est lines**: ~80 new file, ~-80 from listener.ts

- [ ] 6.1 Create `apps/worker/src/events/listener-recovery-strategy.ts` — extract `chooseRecoveryStrategy`, `getBlockNumberSafe`, `INCREMENTAL_THRESHOLD_SECONDS`, sweep orchestration (the for loop + fetchAndProcess delegation)
- [ ] 6.2 Update `listener.ts` imports to reference `listener-recovery-strategy.ts`
- [ ] 6.3 Verify: `tsc --noEmit` exit 0 (bootstrap.ts, tests/bdd-helpers.ts, listener-recovery-strategy-wiring.test.ts import resolution OK)
- [ ] 6.4 Verify: `wc -l apps/worker/src/events/listener.ts` ≤ 400
- [ ] 6.5 Verify: `vitest run listener` exit 0, 24/24 GREEN

## WU7: Bar v2 Gates — Final Verification

**Spec**: R11 (Code Quality Gates) + Grill D4
**Tests**: All gates must pass
**Est lines**: 0 (verification only)

- [ ] 7.1 `tsc --noEmit` exit 0
- [ ] 7.2 `vitest run` exit 0, 59 total (24 listener + 35 seam), 0 new skips
- [ ] 7.3 Mutation testing ≥80% on `effect-listener-resilience.ts` and `listener.ts`
- [ ] 7.4 Semgrep 0/0 (explicit targets on touched files)
- [ ] 7.5 `pnpm audit` exit 0
- [ ] 7.6 Anti-pattern grep 0 occurrences: `Promise.race`, `process.on.*SIGTERM`, `redis\.disconnect`, `fromBlock.*latest`, `as any`, `setTimeout.*process\.exit`, `EventDedup` in files touched by F2
- [ ] 7.7 DRY diff-scan clean (no clones detected in Engram)
- [ ] 7.8 ≥1 property test GREEN (fast-check reconnect schedule) — already verified in WU2
- [ ] 7.9 Evidence checklist: paste tsc output, test output, mutation report, semgrep output, audit output, grep output into PR description

---

## Dependency Graph

```
WU1 (seam primitives) ──→ WU3 (orchestration) ──→ WU4 (wiring) ──→ WU5 (bug fixes)
     │                                                          │
     └──→ WU2 (property tests)                                  └──→ WU6 (extraction) ──→ WU7 (gates)
```

WU1 and WU2 can run in parallel (different test targets). WU3 depends on WU1. WU4 depends on WU3. WU5 depends on WU4. WU6 depends on WU4 (wiring must be done before extraction). WU7 depends on all.
