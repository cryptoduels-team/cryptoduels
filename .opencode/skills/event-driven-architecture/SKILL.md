---
name: event-driven-architecture
description: >-
  Event-driven architecture patterns for CryptoDuels Node.js worker.
  Internal event bus (typed EventEmitter), domain events (DuelCreated,
  PlayerMatched, DuelResolved with typed payloads), CQRS lite (command
  vs query handler separation), event sourcing lite (reconstruct duel
  state from on-chain events at startup), pub/sub for side effects
  (WS notifications, state updates), and bridging blockchain events
  to domain events.
  Triggers on event bus, domain event, EventEmitter, emit, publish,
  subscribe, handler, CQRS, command, query, event sourcing, side effect.
trigger: "cuando se diseña el flujo de eventos interno del worker"
scope: backend
auto_invoke:
  - "Designing internal event flow in the worker"
  - "Implementing domain events with side effects"
  - "Separating commands from queries (CQRS)"
  - "Reconstructing state from on-chain events"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/events/**"
    - "**/*event*"
    - "**/*handler*"
    - "**/*command*"
    - "**/*bus*"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/eda-examples.md` — load only when implementing the typed EventEmitter, domain events, or CQRS patterns
> - `references/eda-evolution.md` — load only when implementing AsyncLocalStorage correlation, versioning a domain event, or debating CQRS / message broker upgrades (see section 12 index)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-07-28. El TypedEventBus en `apps/worker/src/infra/event-bus.ts` usa `node:events` EventEmitter (built-in) con `DomainEvents` type map y error handling integrado (sync catch + async .catch()). Event names PascalCase (DuelCreated, DuelResolved, etc.), no namespaced. XState 6 alpha no aplica a EDA del worker. XState v5.32.x latest (5.32.5) — fixes: stopped actor unserializable data (PR #5603), history state as direct child of parallel (PR #5589), `initialTransition()` already-exists error (PR #5575); XState v6.0.0-alpha con `createFSM(...)` y `onError` transiciones a nivel de estado — observación, no migrar. Vitest 4.1.10 stable; v5 beta `clearMocks` default `true` (double-clear si usas `vi.clearAllMocks()` manualmente, PR #10613); `vi.when()` conditional mocking avanzado (PR #10174). tsup 8.5.1 — sin cambios. Zod 4.4 breaks no afectan este skill directamente.

# Event-Driven Architecture — CryptoDuels Worker

## 1. CryptoDuels Event Flow

```
Ronin RPC (getLogs / ws subscription)
         │
         ▼
  on-chain-event-listener
  (raw log → typed blockchain event)
         │
         ▼
   event-bridge (mapper)
   BlockchainLog → DomainEvent
         │
         ▼
  Domain Event Bus  ◄──── Commands (joinQueue, cancelDuel)
  (typed EventEmitter)
         │
    ┌────┴────────────────┐
    ▼                     ▼
 Handlers            Handlers
 (one per            (one per
  side effect)        side effect)
    │                     │
    ▼                     ▼
 WS Notifications    State Updates
 (notify players)    (balance cache,
                      activeDuels map)
                          │
                          ▼
                     Matchmaking Triggers
                     (pair → createDuel)
```

## 2. Why EDA for CryptoDuels

The worker is inherently event-driven: blockchain events arrive → domain logic runs → WS messages go out to players. Without a formal event bus, every listener directly calls every side effect — spaghetti callbacks that are hard to test, extend, or reason about.

Key benefits for this architecture:
- **Loose coupling**: the on-chain listener does not know about WS or matchmaking
- **Single responsibility**: each handler has one job
- **Testability**: emit an event in a test, assert the side effect
- **Extensibility**: add a new handler (e.g., analytics, Sentry breadcrumb) without touching existing code
- **Crash recovery**: event sourcing lite replays on-chain events at startup to rebuild in-memory state

## 3. Domain Events

All events are PascalCase identifiers defined in `DomainEvents` interface. Payloads are typed interfaces defined in `apps/worker/src/infra/event-bus.ts`.

| Event name              | Trigger                                  | Handlers (side effects)                          |
|-------------------------|------------------------------------------|--------------------------------------------------|
| `DuelCreated`           | Vault `DuelCreated` log                  | Notify both players, mark duel PENDING           |
| `DuelResolved`          | Vault `DuelResolved` log                 | Notify winner/loser, update balance cache, stats |
| `DuelCancelled`         | Vault `DuelCancelled` log or timeout     | Notify player, remove from activeDuels           |
| `PlayerMatched`         | Two players matched in queue             | Build `createDuel` tx, send via operator wallet  |
| `MatchmakingUpdated`    | Matchmaking queue state changed          | State sync for lobby UI                           |
| `BalanceChanged`        | Vault `Deposited` / `Withdrawn` log      | Update cached balance, notify player via WS      |
| `PlayerConnectionChanged` | WS client connect / disconnect         | Presence tracking, cleanup                        |
| `ChessGameEnded`        | Chess engine finishes game               | Trigger on-chain resolution saga                 |
| `PongGameEnded`         | Pong game finishes                       | Trigger on-chain resolution saga                 |
| `CompensationEscalation`| Compensation retry exhausted             | Alert operator for manual intervention           |
| `VrfTimeout`            | VRF callback timed out (VrfTimeoutMonitor) | Alert operator, prepare refund                 |

## 4. Typed Event Bus

Node.js `EventEmitter` accepts `string` event names and `any[]` args — no compile-time safety. The chosen pattern in CryptoDuels is a thin typed wrapper around the built-in `node:events` EventEmitter, keeping zero dependencies while enforcing payload types and handling subscriber errors gracefully.

| Library          | Size    | TypeScript         | API surface       | Recommendation              |
|------------------|---------|--------------------|-------------------|-----------------------------|
| Node `events` (built-in) | 0 bytes | Type parameters (≥v20)| Full Node.js API  | **Production choice** — wraps in `TypedEventBus` |
| `eventemitter3`  | ~1 KB   | Generics included  | Full Node.js API  | Alternative for high-throughput (faster `emit` loop) |
| `mitt`           | ~200 B  | First-class generics | `on/off/emit` only | Good for pure frontend      |
| `events.on()` (built-in) | 0 bytes | AsyncIterator pull | `for await...of` | Tests / monitors (ver §16 en `eda-evolution.md`) |

**Chosen approach**: Built-in `node:events` wrapped in a `TypedEventBus` class (see `apps/worker/src/infra/event-bus.ts`). The wrapper provides: compile-time event name & payload safety, auto-catch of synchronous subscriber errors, `.catch()` on async subscribers to prevent unhandled rejections, auto-unsubscribe via `on()` returning a cleanup function, `setMaxListeners(50)` for multiple subscribers per event, and a `removeAllListeners()` hook for shutdown.

```typescript
// Pattern — full implementation in apps/worker/src/infra/event-bus.ts
import { EventEmitter } from 'node:events';

export interface DomainEvents {
  DuelCreated: { duelId: string; player1: Address; ... };
  DuelResolved:  { duelId: string; winner: Address; ... };
}

export type DomainEventName = keyof DomainEvents;

export class TypedEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  on<E extends DomainEventName>(event: E, handler: (payload: DomainEvents[E]) => void | Promise<void>): () => void {
    this.emitter.on(event, handler as (...args: unknown[]) => void);
    return () => this.emitter.off(event, handler as (...args: unknown[]) => void);
  }

  emit<E extends DomainEventName>(event: E, payload: DomainEvents[E]): void {
    // Error-handling loop: sync catch + async .catch() per subscriber
    for (const listener of this.emitter.rawListeners(event)) {
      try {
        const result = (listener as (p: DomainEvents[E]) => unknown)(payload);
        if (result != null && typeof (result as Promise<unknown>).catch === 'function') {
          (result as Promise<unknown>).catch((err) => { /* log error */ });
        }
      } catch (err) {
        // Log sync error — never crash the emitter
      }
    }
  }
}
```

The `DomainEvents` interface constrains both the event name and its payload at call sites:
```typescript
bus.emit('DuelResolved', payload);    // payload must match DomainEvents['DuelResolved']
bus.on('DuelResolved', (e) => { });   // e is inferred as DomainEvents['DuelResolved']
```

## 5. Event Handler Pattern

Each handler is a **named function** registered once at worker startup. One function → one side effect. Multiple handlers can subscribe to the same event.

```typescript
// startup.ts
import { TypedEventBus } from '../infra/event-bus';
import type { DomainEvents } from '../infra/event-bus';

export function registerHandlers(bus: TypedEventBus): void {
  bus.on('DuelResolved', onDuelResolved);
  bus.on('DuelCreated', onDuelCreated);
  bus.on('BalanceChanged', onBalanceChanged);
  // ...
}
```

Do NOT write one giant handler that calls WS, updates cache, and logs all at once. Split by side effect:

```
DuelResolved
  ├── onDuelResolved_notifyPlayers   → ws.send(winner), ws.send(loser)
  ├── onDuelResolved_updateBalances  → balanceCache.set(winner), balanceCache.set(loser)
  └── onDuelResolved_updateStats     → stats.increment(winner)
```

Each handler receives only the event payload. If it needs external dependencies (WS server, cache), inject them via closure at registration time. The `TypedEventBus.on()` method returns an unsubscribe function — use it for cleanup on shutdown or when a handler should be deregistered dynamically.

## 6. Bridging Blockchain → Domain Events

The on-chain listener emits raw `ethers.Log` objects. A bridge layer converts these to typed domain events before they touch the bus. This isolates all ABI / decoding knowledge in one place.

```typescript
// event-bridge.ts — example pattern
vaultContract.on('DuelResolved', (duelId, winner, loser, prizeAmount, seed, gameType, event) => {
  const domainEvent: DomainEvents['DuelResolved'] = {
    duelId: duelId.toString(),
    winner: winner.toLowerCase() as `0x${string}`,
    loser:  loser.toLowerCase() as `0x${string}`,
    prize: prizeAmount.toString(), // BigInt → string
    seed: seed,
    gameType,
    txHash: event.transactionHash,
  };
  bus.emit('DuelResolved', domainEvent);
});
```

Rules for the bridge:
- Convert all `BigInt` values to `string` before emitting (JSON serialization safety)
- Normalize addresses to lowercase
- Include `blockNumber` and `txHash` for auditability
- Never emit partially-constructed events — validate before emitting

## 7. CQRS Lite

This is NOT full CQRS with separate read/write databases. It is simple handler separation: functions that mutate state live in `commands/`, functions that only read live in `queries/`.

**Commands** — mutate state, may emit domain events, return `void` or `Result<T>`:
- `joinQueue(player: Address, gameId: string, tier: Tier): void`
- `leaveQueue(player: Address): void`
- `createDuel(match: MatchedPair): Promise<void>`
- `cancelDuel(duelId: string, reason: string): Promise<void>`

**Queries** — read-only, no side effects, no event emission:
- `getPlayerBalance(address: Address): bigint`
- `getActiveDuels(): ReadonlyMap<string, Duel>`
- `getQueueSize(gameId: string, tier: Tier): number`
- `isDuelActive(duelId: string): boolean`

Benefits: queries are trivially cacheable, easily mockable in tests, and safe to call from WS message handlers without risk of accidental state mutation.

## 8. Event Sourcing Lite

Full event sourcing stores every event in a database and replays them on demand. This project uses a lightweight variant: **on worker startup, replay on-chain events from a saved checkpoint to rebuild in-memory state**.

This solves the crash recovery problem: if the worker restarts, it re-reads `DuelCreated`, `VRFRequested`, and unresolved `DuelResolved` logs from the Ronin RPC to rebuild `activeDuels`.

```
Worker startup
     │
     ▼
1. Read lastProcessedBlock from disk (or use deployment block)
     │
     ▼
2. getLogs(Vault, [DuelCreated, VRFRequested, DuelResolved, DuelCancelled],
           fromBlock: lastProcessedBlock, toBlock: 'latest')
     │
     ▼
3. Sort logs by blockNumber + logIndex
     │
     ▼
4. For each log: bridge → apply to activeDuels Map (no side effects — no WS)
     │
     ▼
5. Save new lastProcessedBlock
     │
     ▼
6. Register real-time listener (ws subscription or polling)
     │
     ▼
Worker ready — activeDuels is consistent with chain state
```

The replay function must suppress WS notifications (`dryRun: true` flag or separate `applyToState()` helper that does not emit on the bus).

See full implementation in `references/eda-examples.md` → `startup-replay.ts`.

## 9. Side Effects as Handlers

| Event                | Handler                        | Side Effect                                |
|----------------------|--------------------------------|--------------------------------------------|
| `DuelResolved`       | `notifyPlayers`                | WS send to winner and loser                |
| `DuelResolved`       | `updateBalanceCache`           | Increment winner cache, decrement loser    |
| `DuelResolved`       | `updateStats`                  | Win/loss counts per player                 |
| `DuelCreated`        | `notifyBothPlayers`            | WS send duel details to both players       |
| `DuelCreated`        | `setDuelActive`                | Insert into `activeDuels` Map              |
| `DuelCancelled`      | `notifyPlayer`                 | WS send cancellation reason                |
| `DuelCancelled`      | `removeDuel`                   | Delete from `activeDuels` Map              |
| `BalanceChanged`     | `updateBalanceCache`           | Set new balance in cache                   |
| `BalanceChanged`     | `notifyPlayer`                 | WS send new balance to player              |
| `PlayerMatched`      | `submitCreateDuelTx`           | Enqueue operator tx via nonce queue        |
| `VrfTimeout`         | `alertOperator`                | Sentry/log alert for stuck duel            |
| `CompensationEscalation` | `escalateToManual`         | Alert operator for manual intervention     |

Keep handlers pure-ish: receive typed event, perform one side effect, no reading from other handlers' state.

## 10. Testing Event-Driven Code

**Unit tests** — test a single handler in isolation:
```typescript
it('notifyPlayers sends WS message to winner', () => {
  const mockWs = { sendToPlayer: vi.fn() };
  const handler = makeNotifyPlayersHandler(mockWs);
  handler(mockDuelResolvedEvent);
  expect(mockWs.sendToPlayer).toHaveBeenCalledWith(
    mockDuelResolvedEvent.winner,
    expect.objectContaining({ type: 'DuelResolved' })
  );
});
```

**Integration tests** — emit on real bus, assert side effects:
```typescript
it('DuelResolved updates cache and notifies', async () => {
  const cache = new BalanceCache();
  const ws    = new MockWsServer();
  const bus = new TypedEventBus();
  registerHandlers(bus, { cache, ws });
  bus.emit('DuelResolved', mockDuelResolvedEvent);
  expect(cache.get(mockDuelResolvedEvent.winner)).toBe(expectedBalance);
  expect(ws.messages).toHaveLength(2); // winner + loser
});
```

**Async handlers** — the `TypedEventBus` auto-wraps async handlers in `.catch()`, so unhandled rejections log a structured error instead of crashing. In tests, use `vi.useFakeTimers()` to flush async promises before assertions.

**Conditional mocking with `vi.when()`** — when the same handler should behave differently based on arbitrary conditions (e.g., WS server is in a specific state, balance cache has a value, or a certain event has been emitted), use `vi.when()` instead of `vi.fn().mockReturnValue()`. This creates a conditional mock that only activates when its predicate returns true:

```typescript
it('sends confirmation only if not already active', () => {
  const ws = { sendToPlayer: vi.fn() };
  const activeDuels = new Map<string, Duel>();
  const handler = makeDuelCreatedHandler(ws, activeDuels);
  const mockDuelEvent: DomainEvents['DuelCreated'] = {
    duelId: 'd-1',
    player1: '0x1111',
    player2: '0x2222',
    entryFee: '5000000',
    gameType: 'COINFLIP',
    tier: 'BRONZE',
    timestamp: Date.now(),
  };

  // vi.when creates a conditional wrapper: only calls the inner function
  // when the predicate (evaluated at call time) returns true.
  // If predicate is false, returns undefined — no side effect.
  const conditionalNotify = vi.when(
    () => !activeDuels.has(mockDuelEvent.duelId),
    (player: string, msg: { type: string }) => ws.sendToPlayer(player, msg),
  );

  // Emit event through handler — predicate is true, so WS message is sent
  handler(mockDuelEvent);
  expect(ws.sendToPlayer).toHaveBeenCalledWith(
    mockDuelEvent.player1,
    expect.objectContaining({ type: 'DuelCreated' })
  );
});
```

Key difference from `vi.fn()`: the predicate is evaluated **at call time**, not at mock setup time. This means changing shared state between setup and the actual call can affect whether the condition fires — ideal for testing guards and state-dependent handlers.

**Vitest v5 `clearMocks` default change** — Vitest v5 beta changes `clearMocks` from `false` to `true` by default. If your test files call `vi.clearAllMocks()` manually, they will double-clear, silently dropping mock state before assertions. In v4 (current stable), you must call `vi.clearAllMocks()` explicitly. Check for manual `vi.clearAllMocks()` calls in `beforeEach` and remove them when upgrading to v5.

**Listener cleanup** — `bus.on()` returns an unsubscribe function. Use it to avoid duplicate listeners in tests:
```typescript
let unsubscribe: () => void;
beforeEach(() => { unsubscribe = bus.on('DuelResolved', handler); });
afterEach(() => { unsubscribe(); });
```

## 11. Delivery Semantics Per Layer

Each layer in the CryptoDuels stack has different native delivery guarantees. Understanding these is critical to avoid lost events, duplicate processing, or inconsistent state.

### Layer-by-Layer Analysis

**On-chain events (`getLogs` / WS subscription)** — **At-least-once**

Chain reorgs can replay events: a block gets reverted, its logs disappear, and a new block with the same (or different) transactions takes its place. The listener sees the event again. Additionally, if the worker restarts, it replays from `lastProcessedBlock`, which may re-emit events already processed.

Deduplication key: `txHash + logIndex`. Store processed event keys in a `Set<string>` (in-memory) or persist to disk for crash recovery.

```typescript
const processedEvents = new Set<string>();

function isDuplicate(txHash: string, logIndex: number): boolean {
  const key = `${txHash}:${logIndex}`;
  if (processedEvents.has(key)) return true;
  processedEvents.add(key);
  return false;
}
```

**VRF callback** — **At-most-once**

The Ronin VRF coordinator calls `_fulfillRandomSeed(bytes32, uint256)` on the contract. If the callback transaction runs out of gas or reverts for any reason, the VRF coordinator does NOT retry. The random seed is lost, and the duel is stuck in `VRF_PENDING` state forever.

Mitigation:
- Monitor for `VRF_PENDING` duels older than a threshold (e.g., 5 minutes)
- Alert operator via Sentry/logging
- Manual recovery: cancel the duel and refund both players via `cancelDuel(duelId, "VRF timeout")`
- Set adequate gas limits on the callback — never underestimate

**WebSocket to client** — **At-most-once (default) or At-least-once (with ACK)**

Native WS is fire-and-forget. If the client is disconnected at the moment the server sends, the message is lost. For critical messages, the `correlationId + ACK` mechanism (see `ws-protocol` skill, Delivery Semantics section) upgrades this to at-least-once, and client-side deduplication makes it effectively exactly-once.

**Internal event bus (`TypedEventBus`)** — **At-most-once**

In-memory Node.js `EventEmitter` has no persistence. The `TypedEventBus` wrapper auto-catches synchronous subscriber errors and attaches `.catch()` to async handlers, so one handler's failure does not crash the emitter. There is no retry, no dead-letter queue.

Mitigation:
- Wrap every handler in try/catch with structured logging
- For critical handlers (balance updates), consider a simple retry with exponential backoff
- Never let one handler's failure block others — catch errors per handler, not per event

### Delivery Semantics Summary Table

| Layer | Native Semantics | Dedup Key | Mitigation Strategy |
|-------|-----------------|-----------|-------------------|
| On-chain events (`getLogs`) | At-least-once | `txHash + logIndex` | Deduplicate in event bridge before emitting to bus |
| VRF callback | At-most-once | N/A (single attempt) | Monitor stuck duels + alert + manual cancel/refund |
| WebSocket → client | At-most-once | `correlationId` | ACK + retry for critical messages (see `ws-protocol`) |
| Internal event bus | At-most-once | N/A | try/catch per handler + structured error logging |
| Operator tx submission | At-least-once | `nonce` | Nonce queue ensures ordering; tx hash dedup on confirmation |
| HTTP polling fallback | At-least-once | `txHash + logIndex` | Same dedup as getLogs — polling replays overlap ranges |

### Design Implications

1. **The event bridge is the deduplication boundary.** Raw blockchain events enter here and get deduped before hitting the domain bus. This means all downstream handlers can assume events are unique.

2. **VRF is the weakest link.** It is the only at-most-once layer that cannot be upgraded with retries (the VRF coordinator controls delivery). The system must have a monitoring + manual recovery path for stuck duels.

3. **The internal bus is ephemeral.** If the worker crashes mid-event-processing, any in-flight side effects are lost. This is acceptable because crash recovery replays on-chain events (event sourcing lite), which re-triggers all handlers. The replay must suppress WS notifications (`dryRun` mode) to avoid stale messages.

4. **End-to-end exactly-once is impossible.** The system achieves effectively-exactly-once by combining: at-least-once delivery + idempotent processing (dedup at each boundary). This is a standard distributed systems pattern — true exactly-once requires distributed transactions, which are impractical here.

---

## 12. Evolution & Decisions (load on demand)

The following topics live in `references/eda-evolution.md` to keep this file under the 500-line budget. Lazy-load it when the trigger applies.

| Section | Topic | Trigger to load |
|---------|-------|-----------------|
| 12 | AsyncLocalStorage correlation context (Node 24) | Implementing handler logging/tracing o conectar `correlationId` por cadenas async |
| 13 | Domain event versioning (V1 → V2 strategy)      | About to change a payload shape on the bus |
| 14 | CQRS Lite vs Full CQRS — when to graduate       | Team debates "should we adopt full CQRS?" |
| 15 | Internal bus vs Redis Streams vs Kafka          | Team debates moving off TypedEventBus |
| 16 | AsyncIterator pull pattern (`events.on()`)      | Writing test helpers, VRF timeout monitors, or "await next event for this duelId" |

Quick rules without loading the file:
- **Correlation**: use `AsyncLocalStorage` (Node 24 `AsyncContextFrame`) wrapping `bus.emit`. Never a global var.
- **Versioning**: bump version on any breaking shape change; upcast at the bridge, not in handlers.
- **CQRS**: stay lite (single worker, blockchain IS the log). Revisit on multi-instance or > 100/s duels.
- **Broker**: stay on `node:events` + TypedEventBus for in-process. Outbox to Redis Streams ONLY for events that must survive a crash.

## 16. Anti-Patterns

| Anti-pattern                          | Problem                                             | Fix                                              |
|---------------------------------------|-----------------------------------------------------|--------------------------------------------------|
| God handler                           | One handler does WS, cache, stats, logging          | One handler per side effect                      |
| Circular event chain                  | handler A emits event B, handler B emits event A    | Map your event graph; forbid cycles              |
| Async handler without error boundary  | Rejection crashes worker or is silently lost        | Wrap every async handler in try/catch + log      |
| Emitting events inside handlers       | Hard to trace, can cause cycles                     | Only emit from bridge layer or commands          |
| String event names (no type map)      | Typos compile fine, fail at runtime                 | Use typed EventMap from the start                |
| Wildcard listeners for all events     | Hard to reason about which handlers run             | Explicit subscriptions only                      |
| Mutating event payload in handler     | Downstream handlers see corrupted data              | Treat event payloads as `Readonly<T>`            |
| Registering handlers multiple times   | Duplicate side effects (double WS messages)         | Register once at startup; guard with flags       |
| Blocking the event loop in handler    | Delays all subsequent events                        | Use async handlers; offload heavy work           |
| Not persisting checkpoint block       | Full replay from genesis on every restart           | Save `lastProcessedBlock` to disk after each batch|
| Emitting during dry-run replay        | Sends stale WS notifications on startup             | Pass `dryRun` flag; suppress bus emissions       |

## 17. Event Sourcing Pattern

CryptoDuels already does implicit event sourcing: the worker reconstructs duel state from on-chain events at startup. This section formalizes that pattern.

### The Blockchain IS the Event Log

In traditional event sourcing, you build and maintain an event store. CryptoDuels has one for free: **the Ronin blockchain**. Every state change is already recorded as an immutable, ordered, timestamped event:

| On-chain event    | State change                                      |
|-------------------|----------------------------------------------------|
| `Deposited`       | Player balance increases                           |
| `Withdrawn`       | Player balance decreases                           |
| `DuelCreated`     | New duel enters PENDING state, escrow locked       |
| `DuelResolved`    | Winner credited, loser debited, duel finalized     |
| `DuelCancelled`   | Escrow returned, duel removed                      |

These events are the **single source of truth**. The worker's in-memory state (balance cache, activeDuels map) is a **projection** -- a materialized view derived by replaying events.

### Benefits of Formalizing

1. **Audit trail** -- every fund movement and duel outcome is permanently recorded on-chain with block number, timestamp, and tx hash. No separate audit log needed.
2. **Replay for debugging** -- reproduce any bug by replaying events from a specific block range. "What happened to duel X?" -> replay `DuelCreated` through `DuelResolved` for that `duelId`.
3. **Deterministic state reconstruction** -- given the same sequence of events, the worker always produces the same state. No hidden state, no "it works on my machine."
4. **Duel history** -- player match history, win/loss records, and balance history are all derivable from the event log without any additional storage.

### Implementation: Checkpoint + Replay

The worker does NOT replay from genesis every time. It stores processed events with their resulting state changes and replays from a checkpoint:

```
Blockchain (event log)
  Block 1000: Deposited(alice, 10 USDC)
  Block 1001: Deposited(bob, 10 USDC)
  Block 1002: DuelCreated(duel-1, alice, bob, 5)
  Block 1003: DuelResolved(duel-1, alice, 9.5)       <- checkpoint here
  Block 1004: Deposited(carol, 20 USDC)              <- replay from here
  Block 1005: DuelCreated(duel-2, alice, carol, 5)

Worker state after replay:
  balances: { alice: 14.5, bob: 5, carol: 15 }
  activeDuels: { duel-2: PENDING }
```

Each processed event is stored with:
- `txHash:logIndex` -- dedup key
- `blockNumber` -- ordering and checkpoint reference
- `eventName` + `args` -- the event data
- `stateChange` -- what changed in the projection (optional, useful for debugging)

### Don't Over-Engineer

This is **event sourcing lite**, not a full CQRS+ES framework:

| Full event sourcing (overkill)             | CryptoDuels approach (pragmatic)                |
|--------------------------------------------|-------------------------------------------------|
| Custom event store database                | Blockchain IS the event store                   |
| Event versioning and schema evolution      | ABI is the schema; immutable once deployed      |
| Snapshotting projections to DB             | Checkpoint block number + in-memory rebuild     |
| Multiple projections from same events      | One projection: the worker's in-memory state    |
| Command-event separation with saga orchestration | Simple command handlers that emit domain events |

The blockchain gives us immutability, ordering, and durability for free. Don't rebuild what already exists.

### Cross-References

| Skill | Relationship |
|-------|-------------|
| `duel-state-recovery` | Implements the actual replay logic at startup |
| `on-chain-event-listener` | Captures raw events from the blockchain (the CDC layer) |
| `event-driven-architecture` section 8 | Event sourcing lite (the lightweight version documented above)           |

## 18. Reference Map

| Related skill / file                  | Relationship                                                    |
|---------------------------------------|-----------------------------------------------------------------|
| `on-chain-event-listener`            | Captures raw blockchain events that the bridge consumes         |
| `state-machine-patterns`              | Duel state machine sits inside the `Duel*` event handlers       |
| `ws-protocol`                         | WS notifications are the primary side effect of domain events   |
| `concurrency-patterns`                | Mutex per player protects commands from concurrent emissions    |
| `operator-wallet-management`          | `PlayerMatched` handler uses the operator nonce queue           |
| `apps/worker/src/infra/event-bus.ts`  | TypedEventBus implementation — DomainEvents, bus, error handling|
| `apps/worker/src/events/`             | Bridge, handlers, and VrfTimeoutMonitor implementation          |
| `apps/worker/src/commands/`           | CQRS command handlers                                           |
| `apps/worker/src/queries/`            | CQRS query handlers                                             |
