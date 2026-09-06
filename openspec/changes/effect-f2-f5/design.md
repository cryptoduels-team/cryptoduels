# Design: Effect-TS F2 — Event Listener Resilience

## Technical Approach

Replace 7 hand-rolled resilience patterns in `listener.ts` with Effect-TS primitives from `effect-listener-resilience.ts`. The seam exposes plain functions + WeakMap (no Layer/Service), following the proven F1 pattern from `effect-rpc-layer.ts`. Ref is the atomic checkpoint source of truth; `ICheckpointStore.setLastProcessedBlock` becomes a non-blocking async side-effect. Extraction to `listener-recovery-strategy.ts` keeps `listener.ts` ≤400 lines.

## Architecture Decisions

### D1: Extraction Strategy

| Option | Tradeoff | Decision |
|--------|----------|----------|
| Extract `chooseRecoveryStrategy` + sweep orchestration to `listener-recovery-strategy.ts` | Separates pure recovery logic from class lifecycle; listener.ts drops ~80 lines | **Chosen** |
| Extract `processLogs` body to orchestration module | Breaks class encapsulation; processLogs accesses `this` state heavily | Rejected |
| No extraction — inline everything | Exceeds 400-line GGA cap after wiring | Rejected |

**Rationale**: `chooseRecoveryStrategy` is a pure function already exported. `sweepBlocks` orchestration (the `for` loop + `fetchAndProcess` delegation) is a self-contained unit that can be extracted with `getBlockNumberSafe` and `INCREMENTAL_THRESHOLD_SECONDS`. The class retains `start()`, `stop()`, `startWsSubscription()`, `startPolling()`, `switchToPolling()`, `tryReconnectWs()`, and the wiring seam calls. Estimated listener.ts post-wiring: ~320 lines.

### D2: Checkpoint Truth Resolution

| Option | Tradeoff | Decision |
|--------|----------|----------|
| Ref = source of truth, persist = fire-and-forget | Consistent in-process state; persist failure logged + retried on next advance | **Chosen** |
| ICheckpointStore = source of truth | Dual truth causes divergence under race conditions | Rejected |
| Synchronous persist | Blocks poll cycle; Redis failure stalls the entire listener | Rejected |

**Contract**: After `advanceCheckpointAtomic(checkpointRef, newBlock)`, fire `checkpointStore.setLastProcessedBlock(newBlock).catch(...)` asynchronously. On persist failure: log warning, next `advanceCheckpointAtomic` call automatically retries because Ref already holds the correct value. The Redis Lua script (`SET-if-greater`) ensures idempotent catch-up.

### D3: Circuit Breaker Defaults

| Parameter | F1 (RPC) | F2 (Listener) | Rationale |
|-----------|----------|----------------|-----------|
| failureThreshold | 5 | 3 | Listener failures are rarer but more severe |
| resetTimeoutMs | 30s | 30s | Same recovery window |
| halfOpenMax | 2 | 1 | Single probe before closing; listener is single-consumer |

Per-instance via `WeakMap<EventListener, Ref<ListenerCBState>>`. Key = `this` in constructor.

### D4: Bug Resolution — Wiring vs Explicit Fix

| Bug | Mechanism | Test |
|-----|-----------|------|
| #1 `as any` CB state (L265-279) | **Eliminated by wiring** — seam replaces inline `__rpcErrorBehaviour` fields; BDD test double props remain as test-only bookkeeping (not production code) | 24/24 listener suite |
| #2 `process.exit(1)` (L190-196) | **Explicit fix** — replace `setTimeout`+`process.exit` with `withTimeout` → `ListenerTimeoutError` | 24/24 listener suite |
| #3 Fire-and-forget checkpoint (L347) | **Explicit fix** — Ref is source of truth; persist is async side-effect | F2.4 tests |
| #4 Sync throw in WS (L173) | **Eliminated by wiring** — `resilientResubscribe` wraps `startWsSubscription` in Effect retry | F2.7 property tests |
| #5 Bridge cast `logs as unknown as Log[]` (L99, L283) | **Explicit fix** — seam types `PollDeps.fetchLogs` as `Promise<Log[]>`; cast removed at type boundary | 24/24 listener suite |
| #6 WS no retry (L90-113) | **Eliminated by wiring** — `resilientResubscribe` retries with reconnect schedule | F2.7 property tests |

**Discrepancy resolution**: Red-handoff suggested #2/#4/#6 eliminable by wiring; spec said #4/#6. Code review confirms: #4 IS eliminated by wiring (`resilientResubscribe` wraps the entire WS subscribe call, converting sync throw to async Effect failure). #2 is NOT eliminable — it requires replacing `process.exit(1)` with `withTimeout` (explicit fix). Final: **3 eliminated** (#1, #4, #6), **3 explicit fixes** (#2, #3, #5).

## Data Flow

```
EventListener.start()
  ├── load checkpoint from ICheckpointStore → Ref
  ├── replayMissedEvents()
  │     └── withTimeout(_replayMissedEventsInner) → ListenerTimeoutError on expiry
  └── startWsSubscription() OR startPolling()
        │
        ├── WS path:
        │     resilientResubscribe(deps, cbRef) → retry with backoff
        │     onLogs → processLogs(logs)
        │
        └── Polling path:
              checkListenerCB(ref) → skip tick if OPEN
              sweepBlocks(fromBlock, latestBlock, fetchAndProcess)
                ├── withTimeout(fetchLogs) → ListenerTimeoutError on expiry
                ├── deduplicateEvent(seenRef, eventKey(log))
                ├── onLogs(unique)
                ├── advanceCheckpointAtomic(ref, maxBlock)
                └── checkpointStore.setLastProcessedBlock(block).catch(log)
```

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `apps/worker/src/events/effect-listener-resilience.ts` | Modify | Implement 14 RED stubs → GREEN (R1-R7) |
| `apps/worker/src/events/effect-listener-resilience.test.ts` | Modify | 35 RED → GREEN |
| `apps/worker/src/events/listener.ts` | Modify | Wire 7 delegation points, fix bugs #2/#3/#5, extract recovery helpers |
| `apps/worker/src/events/listener-recovery-strategy.ts` | Create | Extract `chooseRecoveryStrategy`, `getBlockNumberSafe`, `INCREMENTAL_THRESHOLD_SECONDS`, sweep orchestration (~80 lines) |
| `apps/worker/src/events/listener-recovery-strategy.test.ts` | Create | Tests for extracted recovery strategy (if not already covered) |

**Importers unchanged** (R9 Scenario 2):
- `bootstrap.ts` → imports `EventListener` from `./events/listener.js` — unchanged
- `tests/bdd-helpers.ts` → imports `EventListener` — unchanged
- `listener-recovery-strategy-wiring.test.ts` → may add import from `listener-recovery-strategy.ts` (new file, not breaking)

## Interfaces / Contracts

### Seam API (effect-listener-resilience.ts)

```typescript
// Errors
class ListenerTimeoutError extends Data.TaggedError('ListenerTimeoutError')<{
  readonly operation: string;
  readonly timeoutMs: number;
}> {}

class ListenerCircuitOpenError extends Data.TaggedError('ListenerCircuitOpenError')<{
  readonly operation: string;
  readonly failures: number;
}> {}

// R1: Reconnect schedule
function buildReconnectSchedule(maxRetries, baseDelayMs, maxDelayMs): Schedule

// R2: Poll timeout
function withTimeout<T>(operation, timeoutMs, operationName): Effect<T, ListenerTimeoutError | unknown>

// R3: Circuit breaker (per-instance via WeakMap key = EventListener)
function getListenerCBState(key: object, options?): Ref<ListenerCBState>
function recordListenerFailure(ref): void
function recordListenerSuccess(ref): void
function checkListenerCB(ref): Effect<void, ListenerCircuitOpenError>
function getListenerCircuitState(ref): ListenerCBState

// R4: Atomic checkpoint
function makeCheckpointRef(initial?: bigint): Ref<bigint>
function advanceCheckpointAtomic(ref, newBlock): Promise<void>
function getCheckpoint(ref): bigint

// R5: Event dedup
function eventKey(log: Log): string
function deduplicateEvent(seenRef, key): boolean

// R6: Reorg handling
function handleRemovedLogs(logs, currentCheckpoint): bigint

// R7: Orchestration
function resilientResubscribe(deps, cbRef, options?): Promise<(() => void) | null>
```

### Wiring in listener.ts

```typescript
// Constructor: init CB + dedup Ref + checkpoint Ref
this.cbRef = getListenerCBState(this, { failureThreshold: 3, resetTimeoutMs: 30_000, halfOpenMax: 1 });
this.seenEvents = Ref.makeUnsafe(ReadonlySet<string>());
this.checkpointRef = makeCheckpointRef(this.lastProcessedBlock);

// start(): load checkpoint → Ref (not from ICheckpointStore directly)
const saved = await this.checkpointStore?.getLastProcessedBlock();
if (saved && saved > 0n) {
  this.lastProcessedBlock = saved;
  advanceCheckpointAtomic(this.checkpointRef, saved);
}

// processLogs(): Ref-based dedup replaces EventDedup class
const unique = liveLogs.filter(log => deduplicateEvent(this.seenEvents, eventKey(log)));

// processLogs(): atomic checkpoint + async persist
await advanceCheckpointAtomic(this.checkpointRef, maxBlock);
this.lastProcessedBlock = getCheckpoint(this.checkpointRef);
this.checkpointStore?.setLastProcessedBlock(this.lastProcessedBlock).catch(err => {
  logger.warn('events:checkpoint_persist_failed', { error: err.message, block: ... });
});

// startWsSubscription(): resilientResubscribe replaces try/catch
const unwatch = await resilientResubscribe({
  subscribe: () => this.wsClient!.watchContractEvent({ ... }),
  onError: (err) => logger.error('events:ws_error', { error: err.message }),
}, this.cbRef);
if (unwatch) this.unwatch = unwatch; else this.startPolling();

// replayMissedEvents(): withTimeout replaces setTimeout+process.exit
await withTimeout(
  Effect.tryPromise(() => this._replayMissedEventsInner()),
  120_000,
  'replay-missed-events',
).pipe(Effect.catchTag('ListenerTimeoutError', () => {
  logger.error('events:replay_timeout', { thresholdMs: 120_000 });
  return Effect.void;
}));
```

## Testing Strategy

| Layer | What to Test | Approach |
|-------|-------------|----------|
| Unit (35 RED) | Seam primitives: schedule, timeout, CB state machine, checkpoint, dedup, reorg | vitest unit tests in `effect-listener-resilience.test.ts` |
| Property (2) | Reconnect schedule invariants across random inputs | fast-check in `effect-listener-resilience.test.ts` |
| Regression (24) | Existing listener behavior unchanged after wiring | 24/24 `listener.test.ts` + mutation test files |
| Integration | Checkpoint persist async side-effect | Existing `listener-mutation-coverage*.test.ts` |

## Threat Matrix

N/A — no routing, shell, subprocess, VRS/PR automation, executable-file classification, or process-integration boundary.

## Work-Unit Plan (committable order for F2 PR)

| WU | Description | Tests | Gate |
|----|-------------|-------|------|
| **WU1** | Implement seam primitives GREEN (R1-R6): `buildReconnectSchedule`, `withTimeout`, CB functions, checkpoint functions, `eventKey`, `deduplicateEvent`, `handleRemovedLogs` | 33 RED → GREEN | tsc 0, suite GREEN |
| **WU2** | Property tests for reconnect schedule (R1) | 2 fast-check RED → GREEN | tsc 0, property suite GREEN |
| **WU3** | Implement orchestration GREEN (R7): `resilientPollCycle`, `resilientResubscribe` | 2 RED → GREEN (R7 scenarios) | tsc 0, suite GREEN |
| **WU4** | Wire listener.ts to seam (7 delegation points, R8) | 24/24 existing tests GREEN | tsc 0, 24/24 GREEN, 0 new skips |
| **WU5** | Bug fixes #2, #3, #5 (explicit fixes, R10) | 24/24 GREEN (regression) | tsc 0, 24/24 GREEN |
| **WU6** | Extract `listener-recovery-strategy.ts` (R9 line cap) | 24/24 GREEN + `wc -l` ≤400 | tsc 0, 24/24 GREEN, line count |
| **WU7** | Final verification: mutation ≥80%, Semgrep 0/0, pnpm audit 0, anti-patterns grep 0, DRY diff-scan | All bar v2 gates | CI gates GREEN |

## Anti-Patterns Prohibited (grep gate)

| Pattern | Why | Replacement |
|---------|-----|-------------|
| `Promise.race` with timeout | Unraceable; orphan promise | `Effect.timeout` via `withTimeout` |
| `process.on('SIGTERM', ...)` | Multiples stack; use `once` | `process.once('SIGTERM', ...)` |
| `redis.disconnect()` | Drops in-flight commands | `redis.quit()` |
| `fromBlock: 'latest'` | Misses blocks during processing | Checkpoint-based `fromBlock` |
| `as any` without justification | Type safety erosion | Typed writable view (F1 pattern) or seam typing |
| `setTimeout` + `process.exit` | No graceful drain | `withTimeout` → typed error |
| `EventDedup` class (O(n) array) | Replaced by Ref-backed Set | `deduplicateEvent` from seam |

## Open Questions

- None — all decisions resolved from explore, grill, and code analysis.

## Key Learnings

1. Bug #4 (sync throw in WS) is eliminated by wiring because resilientResubscribe wraps the entire subscribe call in Effect retry, converting sync throw to async Effect failure.
2. The extraction target is recovery strategy helpers (chooseRecoveryStrategy + sweep orchestration), not processLogs which heavily accesses `this` state.
3. RedisCheckpointStore's Lua SET-if-greater script provides natural idempotent catch-up when persist fires asynchronously after Ref advance.
