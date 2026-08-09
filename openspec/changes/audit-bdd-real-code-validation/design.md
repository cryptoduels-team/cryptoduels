# Design: BDD SameProcess Worker Infrastructure — Capa 1

## Executive Summary

Capa 1 connects ~200 state-only BDD scenarios to real production code without spinning up a real WebSocket server or blockchain process. The approach: inject a **FakeWs → TestableSessionManager → TestableDeliveryManager** tower into `bootBDDWorker()`, expose a clean **BDDWorker** return type, and rewrite duel-lifecycle step definitions to call production handler code (`DuelStateManager`, event handlers, matchmaking queue). All timers use `advanceTime()` instead of `vi.useFakeTimers()` (global, conflicts with parallel Cucumber workers).

## File Map

| File | Action | Description |
|------|--------|-------------|
| `apps/worker/tests/bdd-helpers.ts` | MODIFY | Add FakeWs, TestableSessionManager, TestableDeliveryManager, extend bootBDDWorker return type |
| `specs/support/bdd-world-model.ts` | MODIFY | Add `BDDWorker` type extension + fields for new services |
| `specs/support/hooks.ts` | MODIFY | Wire new services into Before/After hooks |
| `specs/step-definitions/duel-lifecycle/saga-when.steps.ts` | MODIFY | Rewrite When steps to call production `DuelCreator.createDuel` + state handlers |
| `specs/step-definitions/duel-lifecycle/saga-then.steps.ts` | MODIFY | Rewrite Then steps to assert on `DuelStateManager`, `TestableSessionManager`, `TestableDeliveryManager` state |
| `specs/step-definitions/duel-lifecycle/vrf-then.steps.ts` | MODIFY | Rewrite to assert on real `DuelStateManager` fields instead of BDD state |
| `specs/step-definitions/duel-lifecycle/cancel-then.steps.ts` | MODIFY | Rewrite to assert on production state objects |
| `specs/step-definitions/duel-lifecycle/induel-then.steps.ts` | MODIFY | Rewrite to assert on matchmaking queue `isInDuel` |
| `specs/step-definitions/duel-lifecycle/saga-given.steps.ts` | MODIFY | Minimal: update to wire through TestableSessionManager |
| `specs/step-definitions/duel-lifecycle/state-then.steps.ts` | MODIFY | Rewrite to assert on production state machine |
| `specs/step-definitions/duel-lifecycle/saga-when-worker.steps.ts` | MODIFY | Rewrite to call production handlers (cancelDuel, EventProcessor path) |
| `specs/step-definitions/duels/duels-when.ts` | COPY | Move to `duel-lifecycle/` scope (if splitting domains) |
| `specs/step-definitions/duels/duels-then.ts` | COPY | Move to `duel-lifecycle/` scope (if splitting domains) |

## Module Design

### A: FakeWs — `FakeWs` class

**Purpose**: Drop-in replacement for `ws.WebSocket` that records send() calls, simulates incoming messages, and emits open/message/close/error/ping/pong/end events.

**Module path**: `apps/worker/tests/bdd-helpers.ts` (inline — same file as bootBDDWorker)

**Exports**:
- `FakeWs` class (default + named export)
- `FakeWsMessage` interface

**Interface**:
```ts
export interface FakeWsMessage {
  raw: string | Buffer;
  parsed?: Record<string, unknown>;
  timestamp: number;
}

interface FakeWsEventMap {
  open: [] | [FakeWs];
  message: [FakeWsMessage];
  close: [code: number, reason: string];
  error: [Error];
  ping: [data?: Buffer];
  pong: [data?: Buffer];
  end: [];
}
```

**Key properties**:
- `messagesSent: FakeWsMessage[]` — all `send()` calls recorded
- `sentRaw: string[]` — raw string payloads (for string-matching assertions)
- `readyState: number` — starts at `WebSocket.OPEN`, transitions through CLOSING → CLOSED. Mirrors ws.WebSocket values: `0=open, 1=closing, 2=closed`
- `closed: boolean` — true after `close()`
- `closeCode: number | undefined` — code passed to `close()`
- `bufferedAmount: number` — tracks sum of `send()` data byte counts
  — Simulates backpressure when a certain threshold is breached
  — Used by `SessionManager.notifyPlayer()`'s backpressure test

**Key methods**:
- `send(data: string | Buffer | TypedArray | DataView): void`
  → Pushes to `messagesSent`, increments `bufferedAmount`, validates WebSocket state
- `close(code?: number, reason?: string): void`
  → Sets readyState → CLOSING, then CLOSED; emits close event; optional code/reason
- `ping(data?: Buffer): void` / `pong(data?: Buffer): void`
  → Emits ping/pong events
- `on(event: string, listener: (...args: unknown[]) => void): void` (EventEmitter legacy compat)
  → Registers callback for the given event key (mimics ws.WebSocket.on())
- `emit(event: string, ...args: unknown[]): void`
  → Calls registered listeners + internal state machine
- `simulateIncomingMessage(data: string): void`
  → Parses as JSON, pushes to messagesSent (for incoming test messages), emits 'message'
  → **This is how test code simulates incoming WS messages from the "client"**
- `removeListener(event, listener): void`, `removeAllListeners(): void`, `addEventListener(event, fn): void`, `removeEventListener(event, fn): void`
  → Minimal compat for any code that uses these

**Implementation notes**:
- Does NOT extend EventEmitter from node:events (keeps module-free). Has a minimal internal listener registry.
- Implements `isAlive` property (boolean, required by heartbeat and sessionManager)
- Implements `address` property (string, required by origin/rate-limiting validation)
- Implements `bufferedAmount` property (number, required by backpressure tests)
- All properties/methods match `AuthenticatedWebSocket` interface from `ws/types.ts` plus base `ws.WebSocket`

**Testability**: Test code calls `ws.simulateIncomingMessage(...)` to simulate player sending messages. Test code inspects `ws.messagesSent` / `ws.sentRaw` to verify server responses.

### B: TestableSessionManager — `TestableSessionManager` class

**Purpose**: In-memory replacement for production `SessionManager` (ws/sessions.ts). Tracks registered players via address map, records all notifyPlayer calls, no real WebSocket I/O.

**Module path**: `apps/worker/tests/bdd-helpers.ts`

**Interface**:
```ts
export interface TestableSessionManager {
  /** Register a player address → WebSocket mapping */
  register(address: `0x${string}`, ws: FakeWs): void;
  /** Remove a player session */
  remove(address: `0x${string}`): void;
  /** Get a session by address */
  get(address: `0x${string}`): FakeWs | undefined;
  /**
   * Send a message to a player. Returns true if sent, false if not connected or backpressured.
   * Records the send in the FakeWs instance.
   */
  notifyPlayer(address: `0x${string}`, payload: ServerMessage): boolean;
  /** Send to multiple players */
  notifyPlayers(addresses: `0x${string}`[], payload: ServerMessage): void;
  /** Number of online sessions */
  readonly onlineCount: number;
  /** Iterate all FakeWs instances */
  values(): IterableIterator<FakeWs>;
  /** All session entries */
  entries(): IterableIterator<[`0x${string}`, FakeWs]>;
  /** Add a gameType marker (required by SessionManager.notifyPlayers backpressure) */
  markGameType(address: `0x${string}`, type: 'pong' | 'chess'): void;
  /** Close all sessions */
  closeAll(code: number, reason: string): void;
  /** Reset to empty state (for scenario isolation) */
  reset(): void;
  /** Reject if already registered (SessionExistsError) */
  // internal: throws SessionExistsError if register called twice for same address
}
```

**Internal state**:
- `Map<address, FakeWs>` — active sessions
- `Map<address, 'pong' | 'chess'>` — gameType markers (for backpressure)
- `messagesSent: { address, type, payload }[]` — audit log of all sent messages
- `notificationsByType: Map<type, { address, payload }[]>` — grouped notifications for assertions

**Key behaviors**:
- `register()` — checks for existing session; if FakeWs still OPEN, rejects with `SessionExistsError`. Otherwise closes old session with code 4002 (SESSION_REPLACED). Sets `isAlive = true`.
- `remove()` — deletes session, sets old ws `isAlive = false`
- `notifyPlayer()` — looks up in Map, calls `FakeWs.send(json)`, records in `messagesSent` audit log
- `notifyPlayers()` — loops addresses, calls `FakeWs.send()` for each connected session, records all
- `closeAll()` — iterates all FakeWses, calls `close()`, clears Map
- `reset()` — clears all maps, clears all messagesSent arrays, closes all FakeWses

**Production compatibility**: Implements the full `ISessionManager` surface. Production `EventProcessor`, `SessionManager`, and saga code that injects `ISessionManager` can use `TestableSessionManager` transparently.

**Testability**: Test code asserts `sessionManager.messagesSent` for content, `ws.messagesSent` for individual connections, `hasMessage(type, address)` for quick assertions.

### C: TestableDeliveryManager — `TestableDeliveryManager` class

**Purpose**: Replacement for production `DeliveryManager` (ws/delivery-manager.ts) but without real `setTimeout`. Uses `advanceTime(ms)` for deterministic retry simulation.

**Module path**: `apps/worker/tests/bdd-helpers.ts`

**Interface**:
```ts
export interface CriticalMessage {
  readonly correlationId: string;
  readonly address: `0x${string}`;
  readonly message: ServerMessage & { correlationId: string };
  attempts: number;
}

export interface ExhaustedDelivery {
  readonly correlationId: string;
  readonly address: `0x${string}`;
  readonly message: ServerMessage & { correlationId: string };
  attempts: number;
  expiredAt: number;
}

interface TestableDeliveryManager {
  /** Send a critical message and track it (no real timer) */
  trackCritical(address: `0x${string}`, message: ServerMessage & { correlationId: string }): void;
  /** Acknowledge a message — returns true if it was pending */
  acknowledge(correlationId: string): boolean;
  /** Advance simulated time — processes overdue deliveries */
  advanceTime(ms: number): void;
  /** Get all pending deliveries */
  getPendingDeliveries(): ReadonlyArray<CriticalMessage>;
  /** Get all exhausted deliveries (max retries reached) */
  getExhaustedDeliveries(): ReadonlyArray<ExhaustedDelivery>;
  /** Clear all state */
  reset(): void;
  /** Number of pending deliveries */
  readonly pendingCount: number;
}
```

**Internal state**:
- `Map<correlationId, PendingDelivery>` — pending deliveries
- `ExhaustedDelivery[]` — deliveries that exhausted retries
- `simulatedTime: number` — current simulated unix timestamp, advanced by `advanceTime()`
- `TimedTask` interface: `{ correlationId, dueAt: number, attempt: number }` — scheduled retry tasks

**How `advanceTime(ms)` works**:
1. Add `ms` to `simulatedTime`
2. Find all pending deliveries where `timedAt` + `ackTimeoutMs * attempts` <= `simulatedTime`
3. For each overdue delivery:
   - If `attempts >= maxRetries`: move to `exhaustedDeliveries`, log error
   - Else: increment attempts, re-send via sessionManager, add new retry task
4. Remove processed deliveries from pending map

**Production compatibility**: Takes `TestableSessionManager` in constructor (not `ISessionManager`), delegates all session calls through it.

### D: bootBDDWorker() Extension

**Return type — `BDDWorker`**:
```ts
export interface BDDWorker {
  // ── Existing (backward-compatible) ─────────────────────────
  readonly matchmaking: MatchmakingQueue | RedisMatchmakingQueue;
  readonly duelCreator: DuelCreator;
  readonly cleanup: () => Promise<void>;

  // ── New Capa 1 services ────────────────────────────────────
  /** In-memory duel state manager (replaces BDD state duels map) */
  readonly duelState: DuelStateManager;
  /** Typed event bus (zero listeners — step defs register their own) */
  readonly bus: TypedEventBus;
  /** Fake WS session manager */
  readonly sessionManager: TestableSessionManager;
  /** Fake message delivery manager with advanceTime */
  readonly deliveryManager: TestableDeliveryManager;
}
```

**Instantiation order** (must be created in this sequence):
1. `TestableSessionManager` — needs no deps
2. `TestableDeliveryManager(sessionManager)` — needs sessionManager
3. `DuelStateManager` — needs no deps
4. `TypedEventBus` — zero listeners, standalone
5. `TestableSiweVerifier` — same as current auth flow
6. `MatchmakingQueue` — same as current, no deps
7. `DuelCreator` — needs mock WalletClient, PublicClient, NonceQueue, config
8. `cleanup()` — combines all teardown

**Cleanup function**:
```ts
const cleanup = async () => {
  await matchmaking.clear();
  await duelCreator.drain?.();
  sessionManager.closeAll(1000, 'test-cleanup');
  deliveryManager.reset();
  bus.removeAllListeners();
  if (redis) redis.disconnect();
};
```

### E: BDDWorldState.worker type extension

**Current type** (`bdd-world-model.ts`):
```ts
worker: { readonly matchmaking: IMatchmakingQueue; readonly duelCreator: DuelCreator; readonly cleanup: () => Promise<void> } | null;
```

**New type**:
```ts
worker: BDDWorker | null;
```

**New top-level BDDWorld fields for Capa 1 services** (accessed via dedicated getters, not via worker):
```ts
/** BDD-ready session manager — for lifecycle scenario assertions */
testSessions: TestableSessionManager | null;
/** BDD-ready delivery manager — for lifecycle scenario assertions */
testDelivery: TestableDeliveryManager | null;
/** BDD-ready duel state manager — for lifecycle scenario assertions */
testDuelState: DuelStateManager | null;
```

These separate fields are needed because step definitions access them via `this.state.*` and we want type-safe access patterns without casting.

### F: Hook changes (specs/support/hooks.ts)

**Before @bdd hook**: add Capa 1 service initialization after existing `bootBDDWorker()`:
```ts
// After existing worker.boot:
const cdState = new DuelStateManager();
const bus = new TypedEventBus();
const sessions = new TestableSessionManager();
const delivery = new TestableDeliveryManager(sessions);
// Attach to BDDWorker:
this.state.worker = { ...this.state.worker, duelState: cdState, bus, sessionManager: sessions, deliveryManager: delivery };
this.state.testSessions = sessions;
this.state.testDelivery = delivery;
this.state.testDuelState = cdState;
```

**Before @redis hook**: additionally wire Redis matchmaking into the BDDWorker's sessionManager by calling `sessions.register(address, fakeWs)` after Redis queue returns match results.

**After @bdd hook**: add cleanup for Capa 1 services:
```ts
try { state.testSessions?.closeAll(1000, 'test-cleanup'); } catch(e) { errors.push(e); }
try { state.testDelivery?.reset(); } catch(e) { errors.push(e); }
try { state.worker?.bus?.removeAllListeners(); } catch(e) { errors.push(e); }
```

### G: Step Definition Rewrite Strategy

The 7 step definition files in `duel-lifecycle/` follow a pattern:

| File | Current Pattern | New Pattern |
|------|----------------|-------------|
| `saga-given.steps.ts` | Sets BDD state (`this.state.duel = {...}`, `this.state.saga.*`) | Creates real duel via `BDDWorld.createDuel()` + registers player in `sessionManager` |
| `saga-when.steps.ts` | Manipulates `this.state.saga.*`, manually sets transitions | Calls production code (`duelCreator.createDuel()`, `sessionManager.notifyPlayer()`) |
| `saga-then.steps.ts` | Asserts BDD state only (`this.state.saga.completed`, `this.state.notifications`) | Asserts on `testDuelState` fields, `testSessions.messagesSent`, `testDelivery.getPendingDeliveries()` |
| `vrf-then.steps.ts` | Manually sets `this.state.vrf.*`, `this.recordChainEvent()` | Asserts `testDuelState.pendingVrfCount`, `testDuelState.getVrfRequestsForDuel(id)` |
| `cancel-then.steps.ts` | Sets BDD state, `this.transitionDuel()` | Asserts duel status in `testDuelState`, delivery pending count |
| `induel-then.steps.ts` | Manually sets `inDuelState` field | Asserts `matchmaking.isInDuel(address)` or `testDuelState` |
| `saga-when-worker.steps.ts` | Manually transitions states | Calls production cancel/DuelResolved handler paths |

**Key principle**: When steps call production code:
- **Given** = setup: registers players in sessionManager, creates duels in duelState
- **When** = action: calls production handler methods (`duelCreator.createDuel()`, `sessionManager.notifyPlayer()`, `deliveryManager.trackCritical()`)
- **Then** = assertion: reads from `testDuelState`, `testSessions`, `testDelivery` — NOT from manipulated BDD state

#### Example: `saga-when.steps.ts` rewrite

**Before** (state-only):
```ts
When(/^el jugador invoca createDuel\(\)$/, function (this: BDDWorld) {
  if (this.state.duel) {
    this.state.duel.status = DuelLifecycleStatus.WAITING;
  }
  this.state.saga.completed = true;
});
```

**After** (calls production):
```ts
When(/^el jugador invoca createDuel\(\)(?: pero la tx revert con "([^"]*)")?$/, async function (this: BDDWorld, revertReason?: string) {
  const { player1 } = this.state.duel ?? { player1: this.state.player1?.address };
  if (!player1) throw new Error('No player1 — set up first');
  
  if (revertReason) {
    // Simulate: duelCreator.createDuel() would reject
    this.state.saga.failed = true;
    this.state.saga.errors.push(`tx-reverted: ${revertReason}`);
    this.recordWSNotification('duel:create-failed', { reason: 'tx-reverted', error: revertReason });
    return;
  }
  
  // Call production — will use mockWalletClient (no real tx sent)
  const player2 = this.state.player2?.address ?? '0x0000000000000000000000000000000000000042' as `0x${string}`;
  const txHash = await this.duelCreatorInstance.createDuel(
    player1, player2, this.state.gameType ?? 4, this.state.tierId
  );
  
  // Record tx hash in BDD state for Then assertions
  this.state.redisKeys.set('lastTxHash', txHash);
  
  // Creation succeeds → state should be WAITING (before VRF)
  this.state.duel!.status = DuelLifecycleStatus.WAITING;
  this.state.saga.completed = true;
});
```

#### Example: `saga-then.steps.ts` rewrite

**Before** (state-only):
```ts
Then(/^emite evento DuelCreated on-chain$/, function (this: BDDWorld) {
  this.recordChainEvent('DuelCreated', {});
});
```

**After** (asserts production state):
```ts
Then(/^emite evento DuelCreated on-chain$/, function (this: BDDWorld) {
  // Must have a duel tracked in production state
  if (!this.state.duel) throw new Error('No duel — create one first');
  const duel = this.state.testDuelState?.getDuel(`DUEL-${this.state.duel.duelId}`);
  if (!duel) {
    throw new Error('DuelCreated not tracked in DuelStateManager');
  }
  // Verify the session manager received the notification
  const matchFound = this.state.testSessions?.messagesSent
    .some(m => m.parsed?.type === 'duel:resolving' || m.parsed?.type === 'match:found');
  if (!matchFound) {
    throw new Error('No DuelCreated notification sent via WS');
  }
});
```

## Dependency Graph

```
FakeWs (no deps)
  ↑
TestableSessionManager ← FakeWs (uses FakeWs as "session")
TestableDeliveryManager ← TestableSessionManager (delegates session operations)
  ↖
BDDWorker (Composition Root)
  ├── MatchmakingQueue (existing)
  ├── DuelCreator (existing, uses mockWalletClient/mockPublicClient)
  ├── DuelStateManager (new service)
  ├── TypedEventBus (zero listeners) (new service)
  ├── TestableSessionManager (New infrastructure)
  └── TestableDeliveryManager (New infrastructure)
  ↑
BDDWorld (bdd-world-model.ts) ──→ BDDWorker
  ↑
Step Definitions (saga-when, saga-then, etc.) ──→ BDDWorld.state.testDuelState, .testSessions, .testDelivery
```

## Migration Path

### Phase 0 (safe): Add infrastructure WITHOUT changing step definitions
1. Add `FakeWs`, `TestableSessionManager`, `TestableDeliveryManager` to `bdd-helpers.ts`
2. Add `BDDWorker` return type (extends current return with new fields)
3. Boot new services in `hooks.ts` but DON'T use them in step defs
4. **All existing scenarios continue passing** — new fields are `null` by default, only used when present

### Phase 1 (selective): Rewrite duel-lifecycle step definitions domain by domain
1. Start with `state-then.steps.ts` (simplest — only assertions)
2. Then `vrf-then.steps.ts` VRF assertions
3. Then `cancel-then.steps.ts` — cancel assertions
4. Then `induel-then.steps.ts` — inDuel lock assertions
5. Then `saga-when.steps.ts` — call production code in When steps
6. Finally `saga-then.steps.ts` — assert on production state
7. Then `saga-given.steps.ts` — wire up Given to register in sessionManager
8. Last `saga-when-worker.steps.ts` — production handler calls

**Each rewrite**:
- New step def calls production code (side effect)
- Records result in BDD state (`this.state.*`)
- Old Then steps that read from `this.state.*` continue passing
- **No existing scenario breaks** — only adds assertions

### Phase 2 (selective): Add assertions to existing Then steps
- Add `testDuelState`/`testSessions` assertions to existing Then steps
- Old assertions on BDD state remain (they validate setup)
- New assertions validate production behavior
- **Scenarios become more strict** but don't fail if they were already passing

### Phase 3 (retire): Remove old state-only Then steps
- Once all scenarios assert on production state, remove No-op states
- **This is NOT automatic** — track with `@skip` tags
- Goal: every passing scenario validates real code, not BDD state

## Risk Assessment

| Risk | Severity | Mitigation |
|------|----------|------------|
| FakeWs not compatible with ws.WebSocket API | HIGH | Start with tested interface subset (send/close/on/off), extend as production code needs |
| TestableDeliveryManager advanceTime conflicts with vi.useFakeTimers | MEDIUM | advanceTime uses its own internal clock. vi.useFakeTimers only used for @fake-timers tag scenarios; advanceTime scenarios use @real-time tag |
| Step rewrite scope: 6 files × 50+ steps | MEDIUM | Rewrite domain by domain, verify with `--module duel-lifecycle` after each file |
| EventProcessor depends on real blockchain | HIGH | For Capa 1, EventProcessor is NOT touched — it's Phase 3. Duel lifecycle uses DuelStateManager directly (no EventProcessor dependency) |
| Matchmaking queue depends on Redis (for @redis scenarios) | LOW | RedisMatchmakingQueue already used by bootBDDRedisWorker |
| Parallel Cucumber workers — shared mutable state | MEDIUM | Each worker gets its own BDDWorld instance; all services are per-scenario |

## Open Questions

- [ ] **EventProcessor integration**: Phase 1 does NOT touch EventProcessor. But scenario spec mentions "handleDuelCreated" and "handleDuelResolved" calls. These should go directly through `DuelStateManager` methods (addDuel, resolveDuel) which are already testable. Should we create helper functions `simulateDuelCreated(state, args)` and `simulateDuelResolved(state, args)` that call the production handler code but inject our fakes? Or call the EventProcessor's private `handleDuelCreated` path?
- [ ] **DuelCreator.createDuel() testnet VRF**: The production code calls `fulfillPendingVrf` on testnet which sends a real transaction (though mockWalletClient prevents it). Should we bypass this in BDD mode entirely, or should we mock `fulfillPendingVrf` to emit a fake `DuelCreated` event on the bus?
- [ ] **Saga step definitions**: `create-duel-saga.ts` requires `SagaDeps` with a much broader interface than what we have in BDD worker. Should we create a `BddsagaDeps` adapter in `bdd-helpers.ts`?
- [ ] **Backpressure tests**: Some FakeWs tests check `bufferedAmount`. Should we cap it at 64KB (like production) or let it grow unbounded for testing?
- [ ] **Multiple FakeWs per scenario**: Can a scenario have multiple FakeWs instances (e.g., "player 1 connected" + "player 2 connected")? Design supports this — `sessionManager.register()` accepts any FakeWs, but BDD scenarios often reference players by label ("player-001"). Need a label→FakeWs mapping.

## Testing Strategy

| Layer | What To Test | Approach |
|-------|-------------|----------|
| Unit (bdd-helpers.ts) | FakeWs.send(), close(), readyState, simulateIncomingMessage | Standalone unit tests in bdd-helpers.test.ts |
| Unit (TestableSessionManager) | register/unregister/notifyPlayer/closeAll, backpressure thresholds | Unit tests in session-manager.test.ts (imports tests/) |
| Unit (TestableDeliveryManager) | trackCritical, acknowledge, advanceTime, getPendingDeliveries | Unit tests in delivery-manager.test.ts |
| Integration (bootBDDWorker) | Full wiring: create duel, notify players, check session messages | Run `node scripts/run-bdd.mjs --module duel-lifecycle` |
| Integration (step defs) | Rewrite saga-when → then flow with production calls | Run Cucumber scenarios, verify pass |

## Key Learnings

- **No real EventProcessor needed for Capa 1**: The spec mentions handler names but Capa 1 only needs `DuelStateManager` (addDuel/resolveDuel/cancelDuel), which is already a testable class with in-memory state
- **TypedEventBus is already zero-listener ready**: Step definitions register their own listeners in Given steps — this is the cleanest approach for scenario isolation
- **advanceTime over fakeTimers**: This is the correct decision — global fakeTimers conflict with parallel Cucumber workers (4 workers by default)
- **FakeWs needs full ws.WebSocket compat layer**: SessionManager.notifyPlayer checks `ws.readyState !== WebSocket.OPEN` AND `ws.bufferedAmount` — so FakeWs must implement both, plus `isAlive`, `readyState`, `bufferedAmount` properties
- **DuelStateManager.duelId is `bigint`-based, BDD uses string IDs**: There's a mismatch — `DuelStateManager` uses `duelId.toString()` as Map key but BDDWorld creates string IDs like `DUEL-000001`. Need a mapping or adapter
- **Production SessionManager has gameType backpressure** (ping: 8KB, chess: 64KB): FakeWs.bufferedAmount must be checked against these thresholds, and TestableSessionManager must track gameType per address