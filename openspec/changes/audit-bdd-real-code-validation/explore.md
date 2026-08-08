# Exploration: BDD SameProcess Worker Infrastructure

## Change name: audit-bdd-real-code-validation
## Topic key: sdd/audit-bdd-real-code-validation/explore

---

## Current State

### What SameProcess does today

The BDD infrastructure is **already wired for SameProcess** — the bridge (`bootBDDWorker()`) instantiates real production classes:

```
bootBDDWorker() returns:
├── matchmaking: MatchmakingQueue (real production class, in-memory)
├── duelCreator: DuelCreator (real production class, with mocked RPC)
└── cleanup: () => matchmaking.clear()
```

**What's already real:**
- `MatchmakingQueue` — full production class with `addPlayer()`, `tryMatch()`, `tryMatchTiered()`, `clearDuel()`, `isInQueue()`, `isInGracePeriod()`, `isInDuel()`, `getDuelPartner()`, `queueDepth()`, `getTotalWaiting()`, `getTotalInDuel()`, `removePlayer()`, `getPlayerQueueInfo()`
- `RedisMatchmakingQueue` — same interface, backed by `ioredis-mock` with Lua scripts
- `DuelCreator` — real production class with `createDuel()`, `resolveSkillDuel()`, `resolveSkillDuelDraw()`, `emergencyCancel()`, `cancelDuel()` — but RPC is mocked
- `TestableVault` — TypeScript mirror of `CryptoDuelsVault.sol` deposit/withdraw with listener callbacks
- `TestableSiweVerifier` — real SIWE verification with injectable parse/verify mocks
- NonceQueue — real production class with `enqueue()`, `sync()`, `drain()`
- NonceManager — real production class with `generate()`, `consume()`

**What's missing for full SameProcess coverage:**

| Service | In bootBDDWorker? | Status |
|---------|-------------------|--------|
| DuelStateManager | ❌ | Not instantiated. Needed for duel lifecycle state tracking (addDuel, resolveDuel, cancelDuel, trackVrfRequest) |
| EventListener | ❌ | Not bootable without real RPC. Can be stubbed but not useful for SameProcess |
| EventProcessor | ❌ | Not bootable without EventListener. Needs duelState, sessions, matchmaking, bus, deliveryManager |
| SessionManager | ❌ | Not bootable without WebSocket server. Can be replaced with in-memory mock |
| DeliveryManager | ❌ | Depends on SessionManager |
| TypedEventBus | ❌ | Not booted. Needed for domain event pub/sub (DuelCreated, DuelResolved, etc.) |
| OperatorWallet (createClients) | ❌ | Only walletClient/publicClient are mocked. No real operator account |
| DuelReaper | ❌ | Depends on real RPC for on-chain status checks |
| ChessGameManager | ✅ (via @chess tag) | Separate Before hook, already works |
| State reconciliation | ❌ | reconcileDuelState() requires on-chain RPC |

### The Gap

The current `bootBDDWorker()` gives us `MatchmakingQueue` + `DuelCreator` + mocked RPC. It does NOT give us:
1. A **DuelStateManager** instance for tracking duel lifecycle in-memory
2. A **TypedEventBus** for domain event pub/sub
3. An **EventProcessor** for routing on-chain events to handlers
4. A **SessionManager** for WS session management
5. A **DeliveryManager** for critical message delivery
6. A **complete composition root** that wires these together like `index.ts` does

The current architecture is **"partial SameProcess"** — matchmaking queue is real, duel creation is real (but RPC-mocked), but the event processing pipeline and state management are not wired.

---

## Affected Areas

### `apps/worker/tests/bdd-helpers.ts` — Bridge that needs extension
- **Current**: `bootBDDWorker()` returns `{ matchmaking, duelCreator, cleanup }`
- **Needed**: Extend to also return `duelState`, `eventBus`, `eventProcessor`, `sessions`, `deliveryManager`, or a single `workerContext` object that mirrors the composition root
- **Pattern**: Create a `BootBDDWorkerContext` type that includes all production services needed for SameProcess scenarios

### `specs/support/bdd-world-model.ts` — World model that needs enhancement
- **Current**: Has fields for `worker`, `redisWorker`, `chessManager`, but no field for `eventBus`, `eventProcessor`, `sessionManager`, `deliveryManager`
- **Needed**: Add fields for the new services
- **Also**: The `createDuel()`, `transitionDuel()`, `recordChainEvent()` helper methods are world-level helpers that simulate state transitions — they don't call production code. These need to remain for BDD scenarios that can't call real code (e.g., VRF callback simulation), but the `When` steps should call production code instead.

### `specs/support/hooks.ts` — Bootstrap that needs to include more services
- **Current**: Boots `bootBDDWorker()` in the main `@bdd` hook. Also has separate hooks for `@redis`, `@chess`, `@fake-timers`, `@auth-siwe`
- **Needed**: The main hook needs to receive the extended worker context from `bootBDDWorker()`. May need a new tag like `@full-bdd` for scenarios that need the complete pipeline.

### `apps/worker/src/` — Production code that needs testable wrappers

| File | Needed Wrapper | Why |
|------|---------------|-----|
| `src/duels/state.ts` | Already testable — just instantiate `DuelStateManager()` | No external deps, pure in-memory state |
| `src/infra/event-bus.ts` | Already testable — just instantiate `TypedEventBus()` | No external deps, pure EventEmitter wrapper |
| `src/infra/sessions.ts` | Need `TestableSessionManager` | Depends on WebSocket types, needs mock WS for BDD |
| `src/ws/delivery-manager.ts` | Need `TestableDeliveryManager` | Depends on SessionManager, needs mock WS |
| `src/events/processor.ts` | Need `TestableEventProcessor` | Depends on duelState, sessions, matchmaking, bus, deliveryManager, publicClient |
| `src/events/commands/` | Already testable — pure functions with explicit deps | Just need to wire deps in BDD context |

### `apps/worker/src/infra/interfaces.ts` — Interface definitions
- Already well-designed. `IMatchmakingQueue`, `ISessionManager`, `INonceQueue`, `ICheckpointStore` are all swappable.
- New interfaces needed: `IDeliveryManager`, `IEventProcessor` (or use existing interfaces)

---

## Approaches

### Approach A: Extend bootBDDWorker with a full composition root

**Description**: Create a `createBDDWorkerContext()` function that mirrors the production composition root (`index.ts`), instantiating all services with in-memory/mock dependencies.

```typescript
// In bdd-helpers.ts
export function bootBDDWorker(): {
  matchmaking: MatchmakingQueue;
  duelCreator: DuelCreator;
  duelState: DuelStateManager;
  eventBus: TypedEventBus;
  sessions: TestableSessionManager;
  deliveryManager: TestableDeliveryManager;
  eventProcessor: TestableEventProcessor;
  cleanup: () => Promise<void>;
} {
  const duelState = new DuelStateManager();
  const eventBus = new TypedEventBus();
  const sessions = new TestableSessionManager();  // in-memory WS mock
  const deliveryManager = new TestableDeliveryManager(sessions);
  const matchmaking = new MatchmakingQueue();
  
  const eventProcessor = new EventProcessor(
    duelState, sessions, matchmaking, eventBus,
    mockPublicClient(), config.vaultAddress, deliveryManager,
  );
  
  const duelCreator = new DuelCreator(
    mockWalletClient(), mockPublicClient(),
    new NonceQueue(mockPublicClient(), operatorAddress),
    mockConfig,
  );
  
  return { matchmaking, duelCreator, duelState, eventBus, sessions, deliveryManager, eventProcessor, cleanup };
}
```

**Pros**:
- Mirrors production architecture exactly — SameProcess = real code
- Event processing pipeline is testable (DuelCreated → state mutation → bus emit → WS notification)
- All domain events flow through TypedEventBus
- No abstraction leaks

**Cons**:
- Requires creating testable wrappers for SessionManager, DeliveryManager (WebSocket-dependent)
- Larger bootstrap per scenario (~50-100ms)
- EventProcessor depends on viem PublicClient — need to mock more methods (getTransactionReceipt, readContract, etc.)
- More code to maintain in bdd-helpers.ts

**Effort**: Medium-High

### Approach B: Keep current minimal boot + add DuelStateManager + EventBus

**Description**: Extend `bootBDDWorker()` to also return `DuelStateManager` and `TypedEventBus`, but keep `EventProcessor` and `SessionManager` out. BDD scenarios that need event processing call the handler functions directly (e.g., `handleDuelCreated()` from `src/events/commands/created.ts`).

```typescript
export function bootBDDWorker(): {
  matchmaking: MatchmakingQueue;
  duelCreator: DuelCreator;
  duelState: DuelStateManager;
  eventBus: TypedEventBus;
  cleanup: () => Promise<void>;
}
```

For event processing scenarios, step definitions call production handler functions directly:
```typescript
// Step definition
When(/llega el evento DuelCreated on-chain$/, async function (this: BDDWorld) {
  const { handleDuelCreated } = await import('../../../apps/worker/src/events/commands/created.js');
  await handleDuelCreated(
    { duelId: 1n, player1: p1.address, player2: p2.address, gameType: 0, tierId: 1, entryAmount: 100n },
    { txHash: '0xabc', logIndex: 0 },
    {
      duelState: this.state.worker.duelState,
      sessions: this.state.worker.sessions,  // if added
      bus: this.state.worker.eventBus,
    },
  );
});
```

**Pros**:
- Minimal bootstrap cost
- Handler functions are already pure with explicit deps — easy to call from BDD
- No need for SessionManager/DeliveryManager wrappers for most scenarios
- Easier to test individual handlers in isolation

**Cons**:
- Not true SameProcess — the event processing pipeline is not wired
- Scenarios that depend on event-driven side effects (bus events, WS notifications) need manual setup
- Less "real" than Approach A — handler functions are real but not in their production context

**Effort**: Low-Medium

### Approach C: Hybrid — bootBDDWorker returns a context object with lazy-initialized services

**Description**: Boot the core services (matchmaking, duelCreator, duelState, eventBus) by default. Provide accessors for heavier services (eventProcessor, sessions, deliveryManager) that are lazily initialized on first use.

```typescript
export function bootBDDWorker(): {
  matchmaking: MatchmakingQueue;
  duelCreator: DuelCreator;
  duelState: DuelStateManager;
  eventBus: TypedEventBus;
  get sessions(): TestableSessionManager;  // lazy
  get deliveryManager(): TestableDeliveryManager;  // lazy
  get eventProcessor(): TestableEventProcessor;  // lazy
  cleanup: () => Promise<void>;
}
```

**Pros**:
- Fast bootstrap by default (~20ms)
- Full SameProcess available when needed (~50ms extra on first use)
- Most scenarios don't need event processing — fast path
- Event processing scenarios get full pipeline

**Cons**:
- More complex API surface
- Lazy initialization adds cognitive overhead
- Need to handle cleanup of lazy services

**Effort**: Medium

---

## Recommendation

**Start with Approach B (minimal extension)**, then evolve to Approach A for scenarios that need the full pipeline.

### Phase 1: Quick win (Extend current bootBDDWorker)

Add to `bootBDDWorker()` return type:
```typescript
{
  matchmaking: MatchmakingQueue;
  duelCreator: DuelCreator;
  duelState: DuelStateManager;       // NEW — pure in-memory, no deps
  eventBus: TypedEventBus;            // NEW — pure EventEmitter wrapper
  sessions: TestableSessionManager;   // NEW — in-memory WS mock (lightweight)
  cleanup: () => Promise<void>;
}
```

Key decisions:
1. **DuelStateManager** — zero effort, just instantiate it. Pass to DuelCreator if needed (it's not — creator only signs txs).
2. **TypedEventBus** — zero effort, just instantiate it. Connect it to handler functions.
3. **TestableSessionManager** — wrap SessionManager with in-memory map. The real SessionManager depends on WebSocket types but the core logic (register, remove, get, notifyPlayer, notifyPlayers, values, entries, closeAll, onlineCount) is all Map operations. A `TestableSessionManager` extends the same interface with a Map of mock WS objects.

### Phase 2: Event processing (for scenarios that need it)

Create a helper that wires up EventProcessor:
```typescript
function createBDDEventProcessor(
  duelState: DuelStateManager,
  matchmaking: IMatchmakingQueue,
  eventBus: TypedEventBus,
  sessions: TestableSessionManager,
  deliveryManager?: TestableDeliveryManager,
): EventProcessor {
  return new EventProcessor(
    duelState, sessions, matchmaking, eventBus,
    mockPublicClient(), config.vaultAddress, deliveryManager,
  );
}
```

BDD scenarios that need event processing (e.g., "when DuelCreated event arrives from chain") call this helper and then invoke the handler:
```typescript
When(/llega el evento DuelCreated on-chain$/, async function (this: BDDWorld) {
  const processor = this.state.worker.eventProcessor;
  if (!processor) throw new Error('Event processor not available');
  
  await processor.processLogs([{
    transactionHash: '0x' + 'ab'.repeat(32),
    logIndex: 0,
    blockNumber: 100n,
    data: '0x...',  // encoded DuelCreated event
    topics: [...],  // event signature topic
  }]);
});
```

### Phase 3: Full pipeline (for complex scenarios)

For scenarios that need the full event processing pipeline (e.g., VRF callback → DuelResolved → prize distribution), wire up EventListener with a mock that injects logs directly:
```typescript
class TestableEventListener {
  constructor(
    private readonly onLogs: (logs: Log[]) => Promise<void>,
    private readonly checkpointStore?: ICheckpointStore,
  ) {}
  
  // For BDD, inject logs directly instead of subscribing to chain
  async injectLogs(logs: Log[]): Promise<void> {
    await this.onLogs(logs);
  }
  
  start(): void { /* no-op in BDD */ }
  stop(): void { /* no-op in BDD */ }
}
```

---

## Risks

### Risk 1: viem PublicClient mocking is fragile
The EventProcessor calls `publicClient.getTransactionReceipt()`, `publicClient.readContract()`, and other viem methods. The current `mockPublicClient()` only has a few methods mocked. Expanding the mock to cover all EventProcessor paths is fragile — any new viem method used in production will cause `NotImplemented` errors in BDD scenarios.

**Mitigation**: Create a `MockPublicClientBuilder` that allows per-scenario method injection, similar to how `TestableSiweVerifier` uses `setMocks()`. This keeps mocks explicit and testable.

### Risk 2: WebSocket types create coupling
SessionManager, DeliveryManager, and the WS handlers all depend on WebSocket types from `ws` library. Creating testable wrappers requires mocking the full WebSocket API (send, on, removeListeners, close, ping, readyState, etc.). The `BDDMockRedis` pattern works well but would need an equivalent `BDDMockWebSocket` — significant effort.

**Mitigation**: Use the existing `FakeWs` pattern from the WS protocol tests. The `wsContext` field in BDDWorld already captures sent messages. Extend this pattern rather than creating new WebSocket mocks.

### Risk 3: Scenario bootstrap time
Adding more services to `bootBDDWorker()` increases per-scenario boot time. Cucumber runs scenarios in parallel (4 workers), but each worker still needs to boot its own instance. If boot time exceeds 5 seconds, scenarios will time out.

**Mitigation**: Profile boot time with Phase 1. If it's under 2s, proceed. If over, use Approach C (lazy initialization) or move heavy services to a separate `bootBDDFullWorker()` function.

### Risk 4: BDDWorld state duplication
The BDDWorld already has extensive state tracking (duelState, saga, vrf, cancellation, inDuelState, notifications, chainEvents, etc.). Adding production services that also track state (DuelStateManager, EventProcessor) creates dual state sources. BDD scenarios might verify against BDDWorld state while production code mutates DuelStateManager state, leading to false negatives.

**Mitigation**: BDDWorld state should be a **reflection** of production state, not a parallel source. After each production code call, the step definition should sync BDDWorld state from production state. For example, after calling `handleDuelCreated()`, read `duelState.getDuel(duelId)` and update `this.state.duel`.

---

## Ready for Proposal

**Yes, but with a caveat.**

The exploration is ready for a proposal, but the proposal should be scoped to Phase 1 first:
1. Add `DuelStateManager` + `TypedEventBus` + `TestableSessionManager` to `bootBDDWorker()`
2. Wire up handler functions so BDD scenarios can call production code
3. Verify that the current `createDuel()` / `transitionDuel()` world helpers can be replaced by production calls

Phase 2 (EventProcessor) and Phase 3 (EventListener) should be separate proposals.

The key insight is that **the infrastructure is 70% there** — the matchmaking queue is already real SameProcess, the DuelCreator is already real (RPC-mocked), and the handler functions in `src/events/commands/` are already pure with explicit deps. The gap is just wiring these together in the BDD context.