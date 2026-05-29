---
name: event-driven-architecture
description: >-
  Event-driven architecture patterns for CryptoDuels Node.js worker.
  Internal event bus (TypedEventBus over node:events), domain events
  (DuelCreated, PlayerMatched, DuelResolved with typed payloads), CQRS lite
  (command vs query handler separation), event sourcing lite (reconstruct duel
  state from on-chain events at startup), pub/sub for side effects
  (WS notifications, state updates), and bridging blockchain events
  to domain events via EventProcessor.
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

> Verificado: 2026-05-29. **Bus real**: `TypedEventBus` (node:events + rawListeners loop con `.catch()` por subscriber). Evento names en **PascalCase**. Bridge integrado en `EventProcessor.processLog()`. `captureRejections` de Node.js es una alternativa nativa válida pero el patrón hand-rolled da más control por handler. Node.js **26** es el LTS actual (mayo 2026); Node 24+ usa `AsyncContextFrame` (V8-backed) para `AsyncLocalStorage` — no afectado por el crash bug `async_hooks` (CVE enero 2026, fix en v24.13.0+). Resto de patrones EDA vigentes.

# Event-Driven Architecture — CryptoDuels Worker

## 1. CryptoDuels Event Flow

```
Ronin RPC (getLogs / ws subscription)
         │
         ▼
  EventListener (on-chain poller)
  (raw viem Log[] → processLogs batch)
         │
         ▼
   EventProcessor.processLog()
   decodeEventLog (viem) → switch → handler method
   dedup: txHash+logIndex Set
         │
         ▼
  TypedEventBus  ◄──── WS commands (chess moves, queue join/leave)
  (node:events wrapper, PascalCase names)
         │
    ┌────┴────────────────┐
    ▼                     ▼
 Subscribers         Subscribers
 (DeliveryManager,   (MatchmakingQueue,
  WideLogger,         ChessGameManager,
  StatsStore)         SessionManager)
```

## 2. Why EDA for CryptoDuels

The worker is inherently event-driven: blockchain events arrive → domain logic runs → WS messages go out to players. Without a formal event bus, every listener directly calls every side effect — spaghetti callbacks that are hard to test, extend, or reason about.

Key benefits for this architecture:
- **Loose coupling**: the on-chain listener does not know about WS or matchmaking
- **Single responsibility**: each handler has one job
- **Testability**: emit an event in a test, assert the side effect
- **Extensibility**: add a new subscriber (e.g., analytics, Sentry) without touching existing code
- **Crash recovery**: event sourcing lite replays on-chain events at startup to rebuild in-memory state

## 3. Domain Events

All events are **PascalCase** (not kebab-case — matches `DomainEvents` interface in `infra/event-bus.ts`). Payloads are typed interfaces.

| Event name                | Trigger                                      | Subscribers (side effects)                          |
|---------------------------|----------------------------------------------|-----------------------------------------------------|
| `DuelCreated`             | Vault `DuelCreated` log                      | Notify both players, init chess game if skill type  |
| `DuelResolved`            | Vault `DuelResolved` log                     | DeliveryManager notify winner/loser, WideLogger     |
| `DuelCancelled`           | Vault `DuelCancelled` log or draw            | DeliveryManager notify players, clear matchmaking   |
| `PlayerMatched`           | Two players matched in queue                 | Build `createDuel` tx via operator nonce queue      |
| `MatchmakingUpdated`      | Queue join / leave / match                   | stats-broadcaster updates queue depth UI            |
| `BalanceChanged`          | Vault `Deposited` or `Withdrawn` log         | WideLogger audit log                                |
| `PlayerConnectionChanged` | WS auth success / close                      | Cleanup presence, send current state                |
| `ChessGameEnded`          | Chess game checkmate / resign / timeout      | Trigger on-chain SkillDuelResolved saga             |
| `CompensationEscalation`  | Retry exhausted on critical saga step        | Alert operator (Sentry / structured log)            |
| `VrfTimeout`              | VrfTimeoutMonitor detects stuck duel         | Alert operator, trigger cancel flow                 |

> **Note**: `SkillDuelResolved` and `SkillDuelDraw` are **on-chain events** decoded by `EventProcessor` — they do not appear on the internal bus as separate events; they resolve via `DuelResolved` / `DuelCancelled` emissions.

## 4. Typed Event Bus

**Shipped implementation**: `TypedEventBus` in `apps/worker/src/infra/event-bus.ts` — wraps `node:events` `EventEmitter` with a custom dispatch loop that isolates errors per subscriber.

```typescript
// Simplified dispatch core — see full source in infra/event-bus.ts
emit<E extends DomainEventName>(event: E, payload: DomainEvents[E]): void {
  const listeners = this.emitter.rawListeners(event);
  if (listeners.length === 0) { logger.debug('bus:no_listeners', { event }); return; }

  for (const listener of listeners) {
    try {
      const result = (listener as (p: DomainEvents[E]) => unknown)(payload);
      if (result != null && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch((err: unknown) => {
          logger.error('bus:async_subscriber_error', { event, error: err instanceof Error ? err.message : String(err) });
        });
      }
    } catch (err) {
      logger.error('bus:subscriber_error', { event, error: err instanceof Error ? err.message : String(err) });
    }
  }
}
```

Why `rawListeners()` instead of `emitter.emit()`:
- `rawListeners` returns the wrapper (including `once` wrappers), enabling per-subscriber error isolation
- Standard `emitter.emit()` stops at the first synchronous throw; this loop continues to all subscribers
- Async rejections are caught via `.catch()` — they do not become unhandled rejections

**Alternative**: `new EventEmitter({ captureRejections: true })` routes async rejections to `[Symbol.for('nodejs.rejection')]` or the `'error'` event. Simpler, but routes all async rejections to a single handler rather than isolating per-event. The hand-rolled loop gives us structured logging per subscriber. Stable since Node.js v22; available in current Active LTS (Node 24).

> **EventTarget vs EventEmitter (2026)**: `EventTarget` (`addEventListener` / `dispatchEvent`) is the web-platform API — use it only for code shared between Node.js and browsers, or when consuming Node built-ins that already return `EventTarget` (e.g., `AbortController`). For all server-side worker code in CryptoDuels, use `EventEmitter` — it supports multiple-arg payloads, chaining, `rawListeners`, and max-listener warnings that `EventTarget` lacks.

**TypeScript type safety**: `@types/node` supports generics on `EventEmitter<EventMap>` since July 2024. `TypedEventBus` uses its own interface `DomainEvents` — equivalent safety without an extra package.

```typescript
// apps/worker/src/infra/event-bus.ts
export interface DomainEvents {
  DuelResolved: { duelId: string; winner: `0x${string}`; loser: `0x${string}`; ... };
  PlayerMatched: { player1: `0x${string}`; player2: `0x${string}`; tierId: number; ... };
  // ... (full definition in file)
}

export class TypedEventBus {
  private readonly emitter = new EventEmitter();
  on<E extends DomainEventName>(event: E, handler: DomainEventHandler<E>): () => void { ... }
  once<E extends DomainEventName>(event: E, handler: DomainEventHandler<E>): void { ... }
  emit<E extends DomainEventName>(event: E, payload: DomainEvents[E]): void { ... }
}
```

The bus is an **optional dependency** in `EventProcessor` (`private readonly bus?: TypedEventBus`). Always use `bus?.emit(...)` — handlers must tolerate a missing bus during partial init and tests.

## 5. Event Handler Pattern

Each subscriber is a **named function** registered once at worker startup. One function → one side effect. Multiple subscribers can listen to the same event.

```typescript
// Worker startup
bus.on('DuelResolved', (payload) => deliveryManager.notifyResolved(payload));
bus.on('DuelResolved', (payload) => wideLogger.duelResolved(payload));
bus.on('PlayerMatched', (payload) => operatorQueue.submitCreateDuel(payload));
```

Do NOT write one giant subscriber that calls WS, updates cache, and logs all at once. Split by side effect:

```
DuelResolved
  ├── deliveryManager.notifyResolved  → WS to winner + loser via ACK retry
  ├── wideLogger.duelResolved         → structured audit log
  └── statsStore.record               → win/loss counts
```

Each handler receives only the event payload. Inject external dependencies (WS server, cache) via closure at registration time.

## 6. Bridging Blockchain → Domain Events

The `EventProcessor` class (`apps/worker/src/events/processor.ts`) is the bridge layer. It:
1. Receives batches of `viem` `Log[]` from the event listener
2. Deduplicates via `Set<string>` keyed on `txHash:logIndex` (max 10 000 entries, auto-evicted)
3. Decodes each log with `decodeEventLog({ abi: vaultAbi, ... })`
4. Dispatches to typed private handler methods via `switch (decoded.eventName)`
5. Handler methods emit on the `TypedEventBus` and notify players via `DeliveryManager`

```typescript
// EventProcessor — simplified dispatch (apps/worker/src/events/processor.ts)
private async processLog(log: Log): Promise<void> {
  const eventKey = `${log.transactionHash}:${log.logIndex}`;
  if (this.processedEvents.has(eventKey)) return;
  this.processedEvents.add(eventKey);
  // ... decode + switch → this.bus?.emit('DuelResolved', { ... })
}
```

Rules for the bridge layer (EventProcessor):
- Convert all `bigint` values to `string` before emitting (JSON serialization safety)
- Normalize addresses to `.toLowerCase()`
- Include `blockNumber` and `txHash` for auditability
- Never emit partially-constructed events — validate before emitting
- Uses **viem** (`decodeEventLog`, `Log`, `PublicClient`) — NOT ethers.js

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

```
Worker startup
     │
     ▼
1. Read lastProcessedBlock from CheckpointStore (disk)
     │
     ▼
2. getLogs(Vault, all event topics, fromBlock → latest)
     │
     ▼
3. Sort logs by blockNumber + logIndex
     │
     ▼
4. EventProcessor.processLogs() in dry-run mode
   (state updates only — no WS emissions)
     │
     ▼
5. Save new lastProcessedBlock
     │
     ▼
6. Register real-time listener (polling or WS subscription)
     │
     ▼
Worker ready — activeDuels is consistent with chain state
```

The replay must suppress WS notifications. `TypedEventBus` does not have a `dryRun` flag — suppress at the handler level by checking a `isReplaying` flag in the `EventProcessor` before calling `DeliveryManager`.

See startup replay implementation in `references/eda-examples.md` → `startup-replay.ts`.

## 9. Side Effects as Subscribers

| Event                  | Subscriber                        | Side Effect                                  |
|------------------------|-----------------------------------|----------------------------------------------|
| `DuelResolved`         | `DeliveryManager`                 | ACK-tracked WS send to winner and loser      |
| `DuelResolved`         | `WideLogger`                      | Structured audit log (action, prize, txHash) |
| `DuelCreated`          | `DeliveryManager`                 | ACK-tracked `match:found` to both players    |
| `DuelCreated`          | `ChessGameManager` (skill games)  | Init chess game state, send `chess:game_start`|
| `DuelCancelled`        | `DeliveryManager`                 | ACK-tracked `duel:cancelled` to players      |
| `ChessGameEnded`       | Saga orchestrator                 | Submit `SkillDuelResolved` tx on-chain        |
| `PlayerMatched`        | Operator queue                    | Enqueue `createDuel` tx via nonce queue       |
| `MatchmakingUpdated`   | `StatsBroadcaster`                | Broadcast queue depth to all connected clients|
| `BalanceChanged`       | `WideLogger`                      | Structured audit log (action, amount, txHash) |
| `CompensationEscalation` | Sentry / logger                 | Alert operator, mark duel for manual review  |
| `VrfTimeout`           | Cancel flow                       | Submit `cancelDuel` tx, notify players        |

## 10. Testing Event-Driven Code

**Unit tests** — test a single subscriber in isolation:
```typescript
it('notifyResolved sends WS message to winner', () => {
  const mockDM = { trackCritical: vi.fn() };
  const handler = makeNotifyResolvedHandler(mockDM);
  handler(mockDuelResolvedPayload);
  expect(mockDM.trackCritical).toHaveBeenCalledWith(
    mockDuelResolvedPayload.winner,
    expect.objectContaining({ type: 'duel:resolved' })
  );
});
```

**Integration tests** — emit on real bus, assert side effects:
```typescript
it('DuelResolved chain updates delivery manager and wide logger', async () => {
  const dm = new MockDeliveryManager();
  const wl = new MockWideLogger();
  bus.on('DuelResolved', (p) => dm.notifyResolved(p));
  bus.on('DuelResolved', (p) => wl.duelResolved(p));
  bus.emit('DuelResolved', mockDuelResolvedPayload);
  expect(dm.tracked).toHaveLength(2); // winner + loser
  expect(wl.logs).toHaveLength(1);
});
```

**Async subscribers** — flush microtask queue with `await vi.advanceTimersByTimeAsync(0)` before asserting. The bus catches async rejections — verify via `expect(logger.error).toHaveBeenCalledWith('bus:async_subscriber_error', ...)`.

**Pull pattern** (`events.on()` AsyncIterator) — use for integration tests that need to wait for a specific event (e.g., VRF timeout monitor). See `references/eda-evolution.md` §16.

## 11. Delivery Semantics Per Layer

| Layer | Native Semantics | Dedup Key | Mitigation Strategy |
|-------|-----------------|-----------|-------------------|
| On-chain events (`getLogs`) | At-least-once | `txHash + logIndex` | `processedEvents` Set in `EventProcessor` |
| VRF callback | At-most-once | N/A (single attempt) | `VrfTimeoutMonitor` + alert + cancel/refund |
| WebSocket → client | At-most-once | `correlationId` | `DeliveryManager` ACK+retry for critical messages |
| Internal event bus | At-most-once | N/A | try/catch per subscriber in `TypedEventBus.emit()` |
| Operator tx submission | At-least-once | `nonce` | Nonce queue ensures ordering; tx hash dedup on confirm |

Key design implications:
1. **`EventProcessor` is the dedup boundary** — raw logs enter here and are deduped before hitting the bus. Downstream subscribers can assume events are unique.
2. **VRF is the weakest link** — only at-most-once layer that cannot be upgraded (coordinator controls delivery). `VrfTimeout` event + manual cancel is the recovery path.
3. **Bus is ephemeral** — crash mid-event = in-flight side effects lost. Crash recovery replays on-chain events, re-triggering handlers. Replay must not re-send WS messages.
4. **True exactly-once is impossible** — the system achieves effectively-exactly-once via at-least-once delivery + idempotent processing at each boundary.
5. **Outbox events need a DLQ** — any event written to Redis Streams that fails after N retries must route to a dead-letter queue (`events:dlq`) rather than stalling the consumer group. Alert via `CompensationEscalation`. See `references/eda-evolution.md §15`.

---

## 12. Evolution & Decisions (load on demand)

The following topics live in `references/eda-evolution.md` to keep this file under the 500-line budget. Lazy-load it when the trigger applies.

| Section | Topic | Trigger to load |
|---------|-------|-----------------|
| 12 | AsyncLocalStorage correlation context (Node 24+) | Implementing handler logging/tracing or connecting `correlationId` across async chains |
| 13 | Domain event versioning (V1 → V2 strategy)       | About to change a payload shape on the bus |
| 14 | CQRS Lite vs Full CQRS — when to graduate        | Team debates "should we adopt full CQRS?" |
| 15 | Internal bus vs Redis Streams vs Kafka + Outbox + Inbox + DLQ | Team debates moving off `node:events`; implementing durable outbox; Redis 8.6 `IDMP` |
| 16 | AsyncIterator pull pattern (`events.on()`)       | Writing test helpers, VRF timeout monitors, or "await next event for this duelId" |

Quick rules without loading the file:
- **Correlation**: use `AsyncLocalStorage` (Node 24 `AsyncContextFrame`) wrapping `bus.emit`. Never a global var.
- **Versioning**: bump version on any breaking shape change; upcast at the bridge, not in handlers.
- **CQRS**: stay lite (single worker, blockchain IS the log). Revisit on multi-instance or > 100/s duels.
- **Broker**: stay on `node:events` for in-process. Outbox to Redis Streams ONLY for events that must survive a crash.

## 13. When NOT to Use an Event Bus

The bus is appropriate for the CryptoDuels flows above. Avoid it for these cases:

| Scenario | Problem | Better alternative |
|---|---|---|
| Two tightly coupled classes in the same module | Indirection hides the call, makes traces harder | Direct method call |
| Request/response pattern | Pub/sub models "something happened", not "do X and give me Y" | Direct async call / Promise |
| Every CRUD field change becomes an event | Chatty bus — too many events, noise drowns signal | Batch or coarser events |
| Single subscriber, always | No fanout benefit; adds trace complexity | Direct call |
| Strict ordering required | In-process EventEmitter has no ordering guarantees across ticks | Explicit queue or sequential processing |

**Silent failures are the main risk of over-using an event bus.** If a subscriber is accidentally removed or never registered, the side effect silently disappears — no crash, just a frustrated user. Explicit calls make missing logic obvious at compile time.

The bus in CryptoDuels is justified because: (a) blockchain events have natural fan-out (WS notify + audit log + matchmaking), (b) each subscriber is independently testable, and (c) adding Sentry / analytics later requires zero changes to existing code.

## 16. Anti-Patterns

| Anti-pattern                          | Problem                                             | Fix                                              |
|---------------------------------------|-----------------------------------------------------|--------------------------------------------------|
| God subscriber                        | One subscriber does WS, cache, stats, logging       | One subscriber per side effect                   |
| Circular event chain                  | subscriber A emits event B, B emits event A         | Map your event graph; forbid cycles              |
| Async subscriber without error boundary | Rejection silently lost (caught by bus but logged) | Wrap every async subscriber in try/catch + log   |
| Emitting events inside subscribers    | Hard to trace, can cause cycles                     | Only emit from EventProcessor or commands        |
| String event names (no type map)      | Typos compile fine, fail at runtime                 | Use `DomainEvents` interface from the start      |
| Wildcard listeners for all events     | Hard to reason about which subscribers run          | Explicit subscriptions only                      |
| Mutating event payload in subscriber  | Downstream subscribers see corrupted data           | Treat event payloads as `Readonly<T>`            |
| Registering subscribers multiple times| Duplicate side effects (double WS messages)         | Register once at startup; guard with flags       |
| Blocking the event loop in subscriber | Delays all subsequent events                        | Use async subscribers; offload heavy work        |
| Not persisting checkpoint block       | Full replay from genesis on every restart           | Save `lastProcessedBlock` to disk after each batch|
| Calling bus.emit() without optional guard | Crashes during partial init / test setup        | Always use `bus?.emit(...)` (bus is optional dep)|

## 17. Event Sourcing Pattern (summary)

**The blockchain IS the event log**. See §8 for the full replay pattern. Quick reference:

| On-chain event    | State change                           |
|-------------------|----------------------------------------|
| `Deposited`       | Player balance increases               |
| `Withdrawn`       | Player balance decreases               |
| `DuelCreated`     | New duel enters ACTIVE state           |
| `DuelResolved`    | Winner credited, duel finalized        |
| `DuelCancelled`   | Escrow returned, duel removed          |
| `SkillDuelResolved`| Skill game winner determined on-chain |
| `SkillDuelDraw`   | Skill game draw, escrow returned       |

Worker state = **projection** of on-chain events. Replay at startup from `lastProcessedBlock` checkpoint to rebuild `activeDuels` and balance cache. Full implementation and "don't over-engineer" comparison in `references/eda-examples.md`.

Cross-references: `duel-state-recovery` (replay logic), `on-chain-event-listener` (CDC layer).

## 18. Reference Map

| Related skill / file                       | Relationship                                                    |
|--------------------------------------------|-----------------------------------------------------------------|
| `on-chain-event-listener`                  | Produces raw `viem` Log[] that EventProcessor decodes           |
| `state-machine-patterns`                   | Duel state machine sits inside `EventProcessor` handler methods |
| `ws-protocol`                              | WS notifications are the primary side effect of domain events   |
| `concurrency-patterns`                     | Mutex per player protects commands from concurrent emissions    |
| `operator-wallet-management`               | `PlayerMatched` subscriber uses the operator nonce queue        |
| `apps/worker/src/infra/event-bus.ts`       | `TypedEventBus` and `DomainEvents` interface                    |
| `apps/worker/src/events/processor.ts`      | Bridge layer: decode + dedup + dispatch                         |
| `apps/worker/src/events/types.ts`          | Raw on-chain event arg types (decoded from vaultAbi)            |
| `apps/worker/src/commands/`                | CQRS command handlers                                           |
| `apps/worker/src/queries/`                 | CQRS query handlers                                             |
