# Exploration: Effect-TS F2 — Event Listener Resilience

**Change**: `effect-f2-f5`
**Phase**: F2 (active phase of the F2-F5 roadmap)
**Date**: 2026-09-03
**Lens**: Binance engineer — incremental, risk-isolated, non-destructive
**ADR**: 0009 (F2-F5 roadmap)
**Red Handoff**: 35 RED tests + seam stub (effect-listener-resilience.ts)

---

## 1. Scope Confirmation

### What Migrates to Effect (F2)

The **resilience layer** of the on-chain event listener lifecycle: `WS connect → subscribe → error → poll → replay → checkpoint → dedup → reconnect`. Specifically:

| Behavior | Current implementation | F2 Effect replacement |
|----------|----------------------|----------------------|
| WS reconnect | Manual `tryReconnectWs()` — immediate retry, no backoff | `buildReconnectSchedule` + `resilientResubscribe` — exponential backoff + jitter via `Schedule` |
| Poll timeout | None (raw async, hangs forever on stalled RPC) | `withTimeout` wrapping `Effect.timeout` — first-class timeout per poll cycle |
| Listener circuit breaker | None (WS errors → immediate polling fallback, no protection) | `getListenerCBState` / `recordListenerFailure` / `recordListenerSuccess` / `checkListenerCB` — WeakMap-backed CB |
| Checkpoint atomicity | `this.checkpointStore.setLastProcessedBlock(...)` fire-and-forget (line 347) | `advanceCheckpointAtomic` — Ref-based monotonically increasing, never regresses |
| Event dedup (in-memory) | `EventDedup` class (array-based, capped) | `deduplicateEvent` + `eventKey` — Ref-backed Set, Effect-native |
| Reorg checkpoint regression | `handleReorg` in reorg-handler.ts (async, RPC-heavy) | `handleRemovedLogs` — pure function, checkpoint regression without RPC (lightweight) |

### What Stays Intact (NOT F2 scope)

| Concern | Why intact | Future phase |
|---------|-----------|-------------|
| **Business semantics** — onLogs callback, processor.ts, skill-handlers.ts | Domain logic, not resilience | N/A |
| **Redis event dedup** — event-dedup-redis.ts | Cross-instance durability, separate concern | N/A |
| **Block sweeper** — block-sweeper.ts | Chunking strategy, not resilience | N/A |
| **Dry-run replay** — dry-run-replay.ts | Debug tool, not resilience | N/A |
| **Checkpoint store** — ICheckpointStore interface, InMemoryCheckpointStore | Persistence abstraction, F2 uses Ref for in-memory only | N/A |
| **Reorg handler** — reorg-handler.ts (handleReorg function) | Async RPC reconciliation, not pure checkpoint regression | N/A |
| **NEVER-PAUSE** — withdraw/cancelDuel saga | Fund-adjacent, F4 scope | F4 |

---

## 2. The Real Gap: What the RED Tests Demand

The 35 RED tests define **new behavior** that does not exist today. The current listener has:

- **No retry schedule** — WS reconnect is immediate (one try, then poll fallback)
- **No first-class timeout** — poll tick and getLogs can hang indefinitely
- **No circuit breaker** — listener has no protection against sustained RPC failures
- **Non-atomic checkpoint** — `setLastProcessedBlock` is fire-and-forget, can race with concurrent writes
- **Array-based dedup** — `EventDedup` uses `includes()` (O(n)), not a Set

The RED tests introduce:

1. **`buildReconnectSchedule`** — Effect `Schedule` with exponential backoff + jitter, bounded by `maxRetries` and `maxDelayMs`. 5 unit tests + 2 property tests (fast-check) verifying delay bounds and iteration caps.
2. **`withTimeout`** — `Effect.timeout` wrapper that fails with `ListenerTimeoutError` carrying the operation name. 3 tests: success path, timeout failure, error carries name.
3. **Circuit breaker state machine** — WeakMap-backed, synchronous via `Effect.runSync`. States: CLOSED → OPEN (after N failures) → HALF_OPEN (after resetTimeoutMs) → CLOSED (success) or OPEN (failure). 7 tests covering all transitions + WeakMap identity.
4. **Checkpoint atomicity** — Ref-based `advanceCheckpointAtomic` never regresses. 5 tests: advance, no-regress-backward, no-regress-equal, default zero, monotonic sequence.
5. **Event dedup** — Ref-backed Set with `eventKey(log)` producing deterministic `${txHash}:${logIndex}`. 7 tests: determinism, new-vs-duplicate, distinct logIndex/txHash, exactly-once.
6. **Reorg checkpoint regression** — Pure `handleRemovedLogs` regresses to min(parent blocks). 6 tests: basic regression, no-below-zero, multiple removed logs, non-removed ignored, empty array, post-L2 boundary.

---

## 3. Wiring Strategy: Seam → listener.ts

The seam (`effect-listener-resilience.ts`) is a **pure function library** — no class, no Layer, no Service. `listener.ts` consumes it by calling functions directly. The wiring points are:

### 3a. Constructor / start

```typescript
// BEFORE (listener.ts constructor)
constructor(httpClient, wsClient, cfg, onLogs, checkpointStore?) { }

// AFTER — add optional resilience options
constructor(
  httpClient: PublicClient,
  wsClient: PublicClient | null,
  cfg: Config,
  onLogs: (logs: Log[]) => Promise<void>,
  checkpointStore?: ICheckpointStore,
  resilienceOptions?: ListenerResilienceOptions,  // NEW optional param
) {
  // Create Ref-based state at construction
  this._checkpointRef = makeCheckpointRef(/* loaded from store */);
  this._cbRef = getListenerCBState(this, {
    failureThreshold: resilienceOptions?.circuitBreaker?.failureThreshold,
    resetTimeoutMs: resilienceOptions?.circuitBreaker?.resetTimeoutMs,
    halfOpenMax: resilienceOptions?.circuitBreaker?.halfOpenMax,
  });
  this._seenRef = Ref.makeUnsafe<ReadonlySet<string>>(new Set());
}
```

**Key**: The `EventListener` instance itself is the WeakMap key for the CB state (follows F1 pattern where `PublicClient` is the key).

### 3b. WS subscription (startWsSubscription → resilientResubscribe)

```typescript
// BEFORE
private startWsSubscription(): void {
  this.unwatch = this.wsClient.watchContractEvent({ ... });
}

// AFTER — wrap with resilientResubscribe
private async startWsSubscription(): Promise<void> {
  const unwatch = await resilientResubscribe(
    { subscribe: () => this.wsClient!.watchContractEvent({...}), onError: ... },
    this._cbRef,
    this._resilienceOptions,
  );
  if (unwatch) this.unwatch = unwatch;
}
```

**Note**: `startWsSubscription` becomes async — the caller (`start()`, `tryReconnectWs()`) already handles async.

### 3c. Polling tick (tick → resilientPollCycle)

```typescript
// BEFORE
const tick = async (): Promise<void> => {
  const latestBlock = await getBlockNumberSafe(this.httpClient);
  // ... sweepBlocks, fetchAndProcess, tryReconnectWs
};

// AFTER — single tick delegates to resilientPollCycle
const tick = async (): Promise<void> => {
  await resilientPollCycle(
    {
      fetchLogs: (from, to) => this.fetchAndProcess(from, to, true),
      processLogs: (logs) => this.processLogs(logs),
      getBlockNumber: () => getBlockNumberSafe(this.httpClient),
    },
    this._checkpointRef,
    this._cbRef,
    this._resilienceOptions,
  );
};
```

### 3d. Replay timeout (replayMissedEvents)

```typescript
// BEFORE — manual setTimeout + process.exit(1)
private async replayMissedEvents(): Promise<void> {
  const timeoutId = setTimeout(() => { process.exit(1); }, 120_000);
  // ...
}

// AFTER — Effect.timeout + typed error
private async replayMissedEvents(): Promise<void> {
  const effect = Effect.tryPromise(() => this._replayMissedEventsInner());
  const result = await Effect.runPromise(
    withTimeout(effect, 120_000, 'replay-missed-events')
  );
  // No process.exit(1) — timeout propagates as ListenerTimeoutError
}
```

### 3e. Checkpoint persistence (processLogs)

```typescript
// BEFORE — fire-and-forget
this.checkpointStore.setLastProcessedBlock(this.lastProcessedBlock).catch(...);

// AFTER — atomic Ref update + async persist
await advanceCheckpointAtomic(this._checkpointRef, maxBlock);
if (this.checkpointStore) {
  this.checkpointStore.setLastProcessedBlock(getCheckpoint(this._checkpointRef)).catch(...);
}
```

### 3f. Event dedup (processLogs)

```typescript
// BEFORE
const unique = liveLogs.filter(log => this.dedup.check(`${log.transactionHash}:${log.logIndex}`));

// AFTER — Ref-based dedup
const unique = liveLogs.filter(log => deduplicateEvent(this._seenRef, eventKey(log)));
```

### 3g. Reorg handling (processLogs → handleRemovedLogs)

```typescript
// BEFORE — calls handleReorg (async, RPC-heavy) for each removed log
for (const log of removedLogs) {
  const newCheckpoint = await handleReorg(log, ...);
}

// AFTER — pure checkpoint regression via seam
const removedCheckpoint = handleRemovedLogs(removedLogs, getCheckpoint(this._checkpointRef));
if (removedCheckpoint < getCheckpoint(this._checkpointRef)) {
  await advanceCheckpointAtomic(this._checkpointRef, removedCheckpoint);
}
// Note: reconcileFromReorg (RPC re-fetch) stays separate — not in seam scope
```

### 3h. File size guard

Current `listener.ts`: **400 lines** (exactly at limit). Adding Effect imports and wiring will push it over. **Mitigation**: extract the wiring into a `listener-bootstrap.ts` factory or reduce `processLogs` by delegating more to the seam. The seam already handles the resilience primitives — `listener.ts` should only orchestrate.

**Likely approach**: Extract `processLogs` body into a helper or restructure to keep `listener.ts` under 400 lines. This is a design-phase decision, not a blocker.

---

## 4. Strategy for 6 Pre-Existing Bugs (P9 Anti-Deferral)

All 6 bugs are in `listener.ts` and must be fixed during F2 implementation (P9), NOT deferred:

| # | Location | Bug | Fix approach |
|---|----------|-----|-------------|
| 1 | lines 265-279 | `as any` casts on `__rpcErrorBehaviour` / `__rpcErrorCountdown` | Remove BDD-only properties from production type; use a test-only interface or separate test helper |
| 2 | lines 190-196 | `process.exit(1)` in replay timeout without drain | Replace with `ListenerTimeoutError` propagation (Effect timeout replaces this) |
| 3 | line 347 | `checkpointStore.setLastProcessedBlock` fire-and-forget without await | Wire through `advanceCheckpointAtomic` (Ref-first, then async persist) |
| 4 | line 173 | `startWsSubscription` can throw synchronously in tick | Make async, catch with `resilientResubscribe` |
| 5 | line 99 | Bridge cast `logs as unknown as Log[]` | Type the seam's `PollDeps.fetchLogs` to return `Log[]` directly |
| 6 | lines 90-113 | WS subscription has no retry/backoff | `resilientResubscribe` replaces this entirely |

**Anti-deferral rule**: Bug #2 (process.exit) and #4 (sync throw) are **eliminated by the Effect wiring itself** — they don't need separate fixes. Bug #3 is fixed by `advanceCheckpointAtomic`. Bug #6 is fixed by `resilientResubscribe`. Only bugs #1 and #5 need explicit attention during the refactor.

---

## 5. High-Level View: F3 / F4 / F5

### F3 — Operator Wallet Resilience + Hardening

F3 applies the Effect resilience patterns from F2 to the operator wallet transaction pipeline: gas estimation, nonce management, tx send/retry, and RBF (Replace-by-Fee). The scope includes hardening each protection with its own design and tests (D2 decision from grill). Candidate protections: pre-send simulation, nonce staleness detection, gas spike handling, and operator balance monitoring. This phase does NOT touch the saga orchestration (F4 scope) — it only wraps the low-level wallet operations. The bridge files (`circuit-breaker.ts`, `retry.ts`) remain untouched; F3 hardening feeds patterns that F4 will consume.

### F4 — Saga Refactor (Migrate Bridges)

F4 is the fund-adjacent phase: refactor `create-duel-saga.ts` to use Effect for orchestration (Effect.gen for saga steps), and delete both bridge files (`circuit-breaker.ts` + `retry.ts`). This is the highest-risk phase because the saga handles duels (create, match, resolve) with fund movements. The NEVER-PAUSE rule (withdraw/cancelDuel never paused) applies here. F4 depends on F3 hardening patterns being proven. The saga's existing CB and retry imports migrate to Effect-based equivalents, and the saga's test suite must pass with zero behavior changes.

### F5 — Structured Logging Integration

F5 integrates Effect with the existing `logger.ts` custom logger (D6 decision: no Pino dependency). The scope is an Effect↔logger adapter that preserves wide events with correlationId, and replaces ad-hoc `logger.info`/`logger.error` calls in Effect pipelines with Effect's structured logging primitives. This phase is intentionally last so that F2-F4 can use the logger without Effect integration — F5 retrofits the integration without touching two phases' code twice. No new logging dependency is introduced; Pino remains an orthogonal future decision documented via ADR if the director wants it.

---

## 6. Risks and Open Decisions

| Risk | Severity | Mitigation | Decision needed? |
|------|----------|------------|-----------------|
| **listener.ts at 400 lines** — adding Effect wiring may exceed limit | MEDIUM | Extract processLogs body or restructure into factory; design phase decides | Yes — design must resolve file organization |
| **CB WeakMap key identity** — `EventListener` instance as key | LOW | Follows F1 pattern exactly (PublicClient as key); same object identity | No — pattern proven in F1 |
| **Property test coverage** — 2 fast-check tests for schedule invariants | LOW | Sufficient for F2 scope; F3/F4 add more coverage | No |
| **Checkpoint Ref vs ICheckpointStore** — dual checkpoint state | MEDIUM | Ref is the source of truth for in-memory; ICheckpointStore persists async. Must not diverge. | Yes — design must clarify sync/async checkpoint contract |
| **Reorg handling split** — handleRemovedLogs (pure, in seam) vs handleReorg (async RPC, stays in reorg-handler.ts) | LOW | Clean split: seam handles checkpoint regression, reorg-handler handles reconciliation. No conflict. | No |
| **Resilience options threading** — how options flow from Config to EventListener | LOW | Optional constructor param with defaults; Config carries resilience section | No |
| **Dedup Ref vs EventDedup class** — two dedup implementations | LOW | Ref-based dedup is Effect-native; EventDedup stays for DryRunReplay (which uses it). No duplication conflict. | No |

### Open Decisions for Proposal

1. **Checkpoint Ref sync contract**: Should `advanceCheckpointAtomic` be sync (Ref update) with async persist side-effect, or fully async? The RED tests suggest sync Ref + async persist (matching ICheckpointStore's async interface).
2. **listener.ts restructuring**: Extract processLogs into a separate module, or keep inline? File is exactly 400 lines today.
3. **Effect.runSync in CB functions**: The F1 pattern uses `Effect.runSync` for synchronous CB state reads. F2 must follow the same pattern. Confirm this is acceptable for the listener's hot path.

---

## 7. Measured Facts

- **listener.ts**: 400 lines (at limit), 24 tests in listener.test.ts + 7 more in mutation/property test files
- **effect-listener-resilience.ts**: 276 lines (seam stub), all functions throw unconditionally
- **effect-listener-resilience.test.ts**: 464 lines, 35 RED tests (all failing by design)
- **Pre-existing bugs**: 6 catalogued (2 eliminated by Effect wiring, 2 fixed by seam functions, 2 need explicit attention)
- **Listener test suite**: 24/24 pass (existing), unaffected by seam (tests are isolated)
- **F1 pattern reference**: effect-rpc-layer.ts (332 lines, plain functions + WeakMap + Ref.makeUnsafe)
- **Checkpoint store interface**: ICheckpointStore (getLastProcessedBlock/setLastProcessedBlock), InMemoryCheckpointStore
- **Event dedup layers**: EventDedup (in-memory array, 29 lines), RedisEventDedup (Redis set, 37 lines)
- **Block sweeper**: sweepBlocks (45 lines), chunk sizes configurable via env
- **Dry-run replay**: DryRunReplay (54 lines), uses EventDedup directly
- **WeakMap CB state**: follows F1 pattern — key is the instance object, value is `Ref.Ref<ListenerCBState>`

---

## 8. Ready for Proposal

**Yes** — all F2 constraints are resolved:

- Scope is bounded (resilience layer of event listener lifecycle, NOT business logic)
- Seam API is defined (35 RED tests = the behavioral spec)
- Wiring points are identified (7 specific delegation points in listener.ts)
- Pre-existing bugs are catalogued with fix strategy
- F1 pattern is proven (plain functions + WeakMap + Ref.makeUnsafe)
- Grill decisions (D1-D6) close all direction questions
- No fund-adjacent code touched (NEVER-PAUSE preserved)
- Three open decisions are design-phase concerns, not proposal blockers

**Next phase**: `sdd-propose` — create the change proposal with intent, scope, and approach.

---

## Key Learnings

1. The event listener has 400 lines exactly — any Effect wiring must either extract helpers or restructure to avoid exceeding the GGA limit.
2. Two of the six pre-existing bugs (process.exit in replay timeout, sync throw in WS subscription) are eliminated by the Effect wiring itself rather than requiring separate fixes.
3. The seam's handleRemovedLogs is a pure checkpoint regression function — it deliberately does NOT call the async reconcileFromReorg, keeping the reorg handling cleanly split between seam and reorg-handler.ts.
4. The F1 pattern (plain functions + WeakMap + Ref.makeUnsafe) is directly reusable for F2 — the listener instance itself becomes the WeakMap key for CB state, mirroring how PublicClient is the key in effect-rpc-layer.ts.
5. The dual checkpoint state (Ref for atomicity + ICheckpointStore for persistence) is the primary design tension — the Ref must be the source of truth with async persistence as a non-blocking side-effect.
