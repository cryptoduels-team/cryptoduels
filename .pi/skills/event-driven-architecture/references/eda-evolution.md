# EDA Evolution & Decisions — CryptoDuels Worker

> Verificado 2026-11-17. Load this file when:
> - implementing `AsyncLocalStorage` correlation context for handlers
> - introducing a versioned domain event (V1 → V2)
> - the team debates "should we adopt CQRS / Redis Streams / Kafka?"

This file extends `SKILL.md`. Sections numbered to follow the main document.

---

## 12. Correlation Context with AsyncLocalStorage (Node 24)

Cross-references: `error-handling-patterns`, `logging-best-practices`.

The internal event bus is synchronous, but handlers branch into async work (WS sends, Redis writes, operator tx submission). When a handler logs or throws, you want the original `correlationId` (and player address, duel ID) to follow the call stack automatically — without threading it through every function signature.

Node 24 ships an enhanced `AsyncContextFrame`-backed `AsyncLocalStorage` that survives `await`, `setTimeout`, and `EventEmitter` callbacks. Wrap each event emission in a context store so every downstream handler sees the same correlation:

```typescript
// apps/worker/src/events/event-context.ts
import { AsyncLocalStorage } from 'node:async_hooks';

export interface EventContext {
  correlationId: string;   // UUID from triggering action (WS msg, on-chain log)
  duelId?: string;
  playerAddress?: string;
  source: 'ws' | 'chain' | 'replay' | 'cron';
}

export const eventCtx = new AsyncLocalStorage<EventContext>();

/** Wrap bus.emit so every downstream handler runs inside the same context. */
export function emitWithContext<K extends keyof EventMap>(
  ctx: EventContext,
  event: K,
  payload: EventMap[K][0],
): void {
  eventCtx.run(ctx, () => bus.emit(event, payload));
}
```

Handlers and pino child loggers consume the context without explicit args:

```typescript
// inside a handler
const ctx = eventCtx.getStore();
log.info({ ...ctx, durationMs }, 'duel.resolved.notified');
```

Pair this with `pino` v10 child loggers (see `logging-best-practices`) to get one canonical log line per event with full correlation. **Do NOT** use a global mutable variable as a poor-man's context — async overlap will corrupt it.

---

## 13. Domain Event Versioning

The blockchain ABI is immutable, but domain events carried on the internal bus can evolve as the worker adds context (e.g., `gameId`, `seed`, `prizeAmount` net vs gross). Without an explicit versioning strategy, a payload shape change breaks every handler silently at runtime.

### Strategy: Embedded Version Metadata

Every domain event carries a `version: number` in its envelope. Handlers either accept multiple versions or upcast at the bridge layer. For CryptoDuels this is **lite**: we use a single canonical version per event name and bump it only when the payload shape breaks backward compatibility.

```typescript
export interface EventEnvelope<T> {
  version: number;             // 1, 2, 3 — bump on breaking shape change
  emittedAt: number;           // Date.now()
  correlationId: string;
  payload: T;
}

// Example evolution
export type DuelResolvedV1 = { duelId: string; winner: Address; prize: string };
export type DuelResolvedV2 = DuelResolvedV1 & { gameId: string; seed: string };
```

### Decision Matrix

| Change                                | Bump version? | Strategy                                  |
|---------------------------------------|---------------|-------------------------------------------|
| Add optional field                    | No            | Handlers ignore unknown optional fields   |
| Add required field                    | **Yes**       | New version + upcast old → new at bridge  |
| Rename field                          | **Yes**       | New version; keep V1 handler during grace |
| Change field type (e.g., string→bigint)| **Yes**      | New version; old handlers reject V2       |
| Remove field                          | **Yes**       | New version; downstream may still need V1 |

### Upcast at the Bridge, Not in Handlers

When a new on-chain event field appears (e.g., a contract upgrade adds `seed` to `DuelResolved`), the **event bridge** is the only layer that knows both old and new chain ABIs. Upcast there so internal handlers always see the latest version:

```typescript
// event-bridge.ts
const v2: DuelResolvedV2 = {
  ...decoded,
  seed: decoded.seed ?? '0x',  // synthetic default for pre-upgrade blocks during replay
};
bus.emit('duel:resolved', { version: 2, payload: v2, ... });
```

This keeps schema knowledge centralized and aligned with the "blockchain IS the event log" principle from SKILL section 17.

---

## 14. CQRS Lite vs Full CQRS — Decision

SKILL section 7 introduces CQRS lite (handler-level command/query separation). This section formalizes WHY we stop there for CryptoDuels and what would push us toward full CQRS.

### Tradeoff Matrix

| Dimension              | CQRS Lite (current)                          | Full CQRS                                        |
|------------------------|----------------------------------------------|--------------------------------------------------|
| Read/write models      | Same in-memory state                         | Separate stores (write DB + read replica)        |
| Event sourcing         | Lite — replay on-chain at startup            | Full — every state change persisted as event    |
| Projections            | One: in-memory `activeDuels` + balance cache | Multiple denormalized read models               |
| Worker threads         | Not needed                                   | For heavy projections                            |
| Message broker         | Internal `node:events` + TypedEventBus         | Redis Streams / Kafka / RabbitMQ                 |
| Operational complexity | Low                                          | High (schema evolution, projection rebuilds)     |
| When to use            | On-chain log as the write log, low write rate | > 1k writes/s, complex read queries             |

### Why CryptoDuels Stays Lite

- **No separate write model to justify** — the chain holds the durable log, so a second projection store would only duplicate state the worker can rebuild in RAM on restart
- **Multi-instance without projection coordination** — instances coordinate through Redis pub/sub for notifications (§19 of `17-event-sourcing-pattern.md`), not through a shared read model; each keeps its own in-memory projection
- **Blockchain IS the durable event log** — Redis Streams would duplicate what Ronin already gives us (the outbox exists only for the WS delivery gap)
- **Read load is tiny** — current player balance and active duels fit in RAM; no projection needed
- **Operator tx is the bottleneck** — adding CQRS infra does not improve duel throughput; nonce queue does

### Triggers to Reconsider Full CQRS

Revisit this decision when ANY of these become true:
- Read queries beyond "current state" — leaderboards, historical aggregations, time-series analytics
- Need to expose a public read API independent of write path latency
- Duel resolution rate > 100/s sustained (Redis pub/sub stops being enough)
- The outbox needs consumer groups, dead-lettering and replay — i.e. the stream becomes a real projection feed

Until then: lite is the correct choice. Adding CQRS infra prematurely is one of the most common over-engineering traps in event-driven systems.

---

## 15. Internal Bus vs Message Broker — Decision

The team will hit a recurring temptation: "should we move to Redis Streams / RabbitMQ / Kafka?" Document the answer once.

### Decision Tree

```
In-process handlers inside one worker → `node:events` + TypedEventBus (always)

Do other worker instances need to know?
  └── NO  → stay in-process
  └── YES → Do events need to survive a crash or a reconnect?
              └── NO  → Redis Pub/Sub (lossy: at-most-once, unpersisted)
              └── YES → Continue ↓

Do you need replay, consumer groups, or backpressure?
  └── NO  → Redis Pub/Sub + resync from chain on reconnect
  └── YES → Redis Streams (already in the stack — our case)
            Kafka only if > 100k events/s or multi-DC
```

CryptoDuels runs several worker instances today, so "is it single-instance" is not the question: the in-process bus still carries handlers *within* an instance, and Redis pub/sub carries notifications *between* them (§19 of `17-event-sourcing-pattern.md`).

### Layered Hybrid (likely future state)

The pragmatic evolution is hybrid, not replacement:

| Layer                 | Tech                       | Purpose                                    |
|-----------------------|----------------------------|--------------------------------------------|
| In-process events     | `node:events` + TypedEventBus (current) | Decouple handlers within one worker       |
| Cross-instance fanout | Redis Pub/Sub              | Notify other workers (lossy OK)            |
| Durable outbox        | Redis Streams (`ws:outbox`) | WS notifications that must not be lost |
| External brokers      | None planned               | Kafka/RabbitMQ overkill for our scale      |

### Outbox Pattern Bridge

For events that MUST survive a crash (WS notifications that a reconnecting client would otherwise lose), use the outbox pattern documented in `idempotency-patterns`: write to Redis Streams alongside the side effect, then have a separate consumer drain the stream. This bridges the in-memory bus to durable delivery without moving the entire EDA layer to a broker. The producer already exists — `apps/worker/src/Notifications/outbox.ts` (`SET NX EX` dedup key, then `XADD ws:outbox *`); the consumer does not yet, and §21 of `17-event-sourcing-pattern.md` lists what to fix before writing it.

```typescript
// shape of the producer (outbox.ts) — claim, then append
const claimed = await redis.set(`ws:processed:${dedupKey}`, '1', 'EX', 86_400, 'NX');
if (!claimed) return { enqueued: false, dedupKey };
await redis.xadd('ws:outbox', '*', fields); // fields: dedupKey, eventType, duelId, ...
// separate consumer drains the stream (not implemented yet)
```

**Anti-pattern**: replacing `node:events` (TypedEventBus) with Redis Streams as the primary internal bus. You add network hops, serialization, and infra complexity to in-process flows that need none of it. Use the broker for what brokers do well: durability, fanout across processes, replay.

### Drain budget: `MAXCOUNT`/`MAXSIZE` (Redis 8.10+)

Redis 8.10 adds `MAXCOUNT` and `MAXSIZE` to `XREAD`/`XREADGROUP` ([what's new 8.10](https://redis.io/docs/latest/develop/whats-new/8-10/)). They are a **cumulative** budget for the whole command, unlike `COUNT` which is per-stream: `MAXCOUNT` caps total entries (must be `>= COUNT`), `MAXSIZE` caps the reply in bytes (always returns at least one entry, so an oversized single entry is not swallowed) ([XREAD](https://redis.io/docs/latest/commands/xread/)). Read the outbox with a budget, never "everything since last id":

```typescript
// drain loop — one bounded batch per tick
const batches = await redis.xread('COUNT', 100, 'MAXCOUNT', 1000, 'STREAMS', 'ws:outbox', lastId);
```

With thousands of concurrent duels a single `XREAD` over a backlog can return tens of MB; `JSON.parse` of that reply inside the handler stalls the event loop and every WS broadcast queued behind it. The bound makes drain cost O(batch) instead of O(backlog).

Redis latest stable is **8.10.3** (2026-10-26, security fix for a >4GB `PUBLISH`/`SPUBLISH` heap overflow on the cluster bus — irrelevant on single-node but it is the floor we pin) ([release](https://github.com/redis/redis/releases/tag/8.10.3)).

### Effect durable primitives — considered, not adopted

Effect `4.1.x` ships `Workflow`, `DurableQueue`, `PersistedQueue` (with `deduplicate: "untilExecuted"`, [#10316](https://github.com/Effect-TS/effect/pull/10316)) and `ClusterWorkflowEngine`, a native way to persist saga/outbox state without hand-rolling Redis ([CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)).

Not adopted, and the reasons are the same ones that keep CQRS lite (§14): Redis is already in the stack and the outbox is ~90 lines with a dedup key we control; the worker's breaker/retry layer is plain functions + `Effect.Ref` (ADR 0009), so there is no `Layer`/`Cluster*` runtime to plug a `WorkflowEngine` into; and the 400-line-per-source budget (GGA) has no room for a second persistence model. Revisit only if the outbox grows consumer groups, retries with dead-lettering and replay — i.e. when redis Streams stops being enough, not before.

---

## 16. AsyncIterator Pull Pattern — `events.on()` (Node.js 15.28+/16.17+)

> Load this section when: writing test helpers that wait for a specific event, implementing VRF timeout monitors, or building "await next event for this duelId" logic.

The callback style (`bus.on('duel:resolved', handler)`) is push-based — the bus delivers events as they arrive. Node.js 15.28+/16.17+ added a built-in pull-based alternative: `events.on(emitter, eventName)` returns an `AsyncIterator` that lets consumers control when they pull the next event.

```typescript
import { on } from 'node:events';
import { bus } from './event-bus';

// Pull the next duel:resolved event for a specific duelId (e.g. in a test or monitor)
async function awaitDuelResolved(duelId: string, timeoutMs = 30_000): Promise<DuelResolvedEvent> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);

  try {
    for await (const [event] of on(bus, 'duel:resolved', { signal: ac.signal })) {
      if (event.duelId === duelId) return event as DuelResolvedEvent;
    }
  } finally {
    clearTimeout(timer);
  }
  throw new Error(`duel:resolved timeout for duelId=${duelId}`);
}
```

### Backpressure Options

`events.on()` accepts `highWaterMark` (default: `Number.MAX_SAFE_INTEGER`) and `lowWaterMark` (default: `1`). If the consumer is slow and the buffer exceeds `highWaterMark`, the emitter is paused (requires `pause()`/`resume()` on the emitter). For the internal `TypedEventBus` wrapping `node:events` EventEmitter, leave defaults — the buffer is effectively unbounded for in-process use at CryptoDuels scale.

### When to Use Pull vs Push

| Scenario | Pattern |
|----------|---------|
| Side effects on every event | Push (`bus.on(event, handler)`) — registered at startup |
| Wait for one specific event in a flow | Pull (`events.on()` + `for await`) |
| VRF timeout monitor (check if duel resolves within N seconds) | Pull with `AbortController` |
| Test: assert a specific event is emitted during an integration test | Pull — cleaner than manual Promises |
| High-throughput fan-out (all events, all handlers) | Push — no buffer overhead |

### Caution: Synchronous execution

`events.on()` processes one event per iteration body at a time. The `for await...of` body is synchronous within each iteration. Do NOT use this to replace global push handlers — it is a specialized tool for one-shot or filtered consumption patterns.

### Cross-reference

- SKILL.md §10 (Testing) — use pull pattern for integration test assertions
- SKILL.md §11 (Delivery Semantics) — VRF at-most-once mitigation (monitor stuck duels)
