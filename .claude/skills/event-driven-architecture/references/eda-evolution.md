# EDA Evolution & Decisions — CryptoDuels Worker

> Verificado 2026-05-29. Load this file when:
> - implementing `AsyncLocalStorage` correlation context for handlers
> - introducing a versioned domain event (V1 → V2)
> - the team debates "should we adopt CQRS / Redis Streams / Kafka?"

This file extends `SKILL.md`. Sections numbered to follow the main document.

---

## 12. Correlation Context with AsyncLocalStorage (Node 24)

Cross-references: `error-handling-patterns`, `logging-best-practices`.

The internal event bus is synchronous, but handlers branch into async work (WS sends, Redis writes, operator tx submission). When a handler logs or throws, you want the original `correlationId` (and player address, duel ID) to follow the call stack automatically — without threading it through every function signature.

Node 24+ ships `AsyncLocalStorage` backed by V8's `AsyncContextFrame` (replaces the old `async_hooks` mechanism). Stable since Node.js 16; improved default from Node 24 onward. **Security note**: in January 2026 a crash bug was patched where `AsyncLocalStorage` over `async_hooks` could trigger unrecoverable stack overflows in deeply-nested async flows (fixed in v20.20.0, v22.22.0, v24.13.0). Node 24+ (V8-backed) is not affected. **Always run Node 24.13.0+ or the current LTS (Node 26)** when using `AsyncLocalStorage` in production.

Wrap each event emission in a context store so every downstream handler sees the same correlation:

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

> **`captureRejections` vs hand-rolled loop**: Node.js `EventEmitter({ captureRejections: true })` (stable in Node 22+) automatically attaches `.then(undefined, handler)` to any Promise returned by a listener, routing the rejection to `[Symbol.for('nodejs.rejection')]` or the `'error'` event. This is simpler, but routes ALL async rejections to a single handler. `TypedEventBus` uses `rawListeners()` + per-subscriber `.catch()` to log `event` + `error` per subscriber — better for structured debugging. Both approaches are valid; don't mix them on the same emitter instance.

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
| Message broker         | Internal `eventemitter3`                     | Redis Streams / Kafka / RabbitMQ                 |
| Operational complexity | Low                                          | High (schema evolution, projection rebuilds)     |
| When to use            | Single-instance worker, low write rate       | Multi-instance, > 1k writes/s, complex queries   |

### Why CryptoDuels Stays Lite

- **Single Railway worker instance** — no need for distributed event bus or projection coordination
- **Blockchain IS the durable event log** — Redis Streams would duplicate what Ronin already gives us
- **Read load is tiny** — current player balance and active duels fit in RAM; no projection needed
- **Operator tx is the bottleneck** — adding CQRS infra does not improve duel throughput; nonce queue does

### Triggers to Reconsider Full CQRS

Revisit this decision when ANY of these become true:
- Multiple worker instances behind a load balancer (matchmaking shard split)
- Read queries beyond "current state" — leaderboards, historical aggregations, time-series analytics
- Need to expose a public read API independent of write path latency
- Duel resolution rate > 100/s sustained (Redis pub/sub stops being enough)

Until then: lite is the correct choice. Adding CQRS infra prematurely is one of the most common over-engineering traps in event-driven systems.

---

## 15. Internal Bus vs Message Broker — Decision

The team will hit a recurring temptation: "should we move to Redis Streams / RabbitMQ / Kafka?" Document the answer once.

### Decision Tree

```
Is the worker single-instance?
  └── YES → Internal TypedEventBus (node:events).  ← CryptoDuels today
  └── NO  → Multi-instance? Continue ↓

Do events need to survive a worker crash?
  └── NO  → Internal bus + Redis Pub/Sub for cross-instance fanout
  └── YES → Continue ↓

Do you need replay, consumer groups, or backpressure?
  └── NO  → Internal bus + Redis Pub/Sub
  └── YES → Redis Streams (if Redis already in stack — our case)
            Kafka only if > 100k events/s or multi-DC
```

### Layered Hybrid (likely future state)

The pragmatic evolution is hybrid, not replacement:

| Layer                 | Tech                       | Purpose                                    |
|-----------------------|----------------------------|--------------------------------------------|
| In-process events     | `TypedEventBus` / `node:events` (current) | Decouple handlers within one worker   |
| Cross-instance fanout | Redis Pub/Sub              | Notify other workers (lossy OK)            |
| Durable outbox        | Redis Streams              | Subgraph indexing, analytics, audit replay |
| External brokers      | None planned               | Kafka/RabbitMQ overkill for our scale      |

### Outbox + Inbox Pattern Bridge (2026)

For events that MUST survive a crash (e.g., subgraph indexing notifications), use the **outbox pattern**: write to Redis Streams atomically alongside the side effect, then have a separate consumer drain the stream.

**Redis 8.6 update (2026)**: Redis Streams now support native idempotent `XADD` via `IDMP` / `IDMPAUTO` options. Producers provide a unique `iid` (idempotency ID) per message; Redis deduplicates automatically. Performance impact is minimal (2–5% throughput reduction, < 1.5% memory overhead). Use `IDMP` with `correlationId` as the `iid` to avoid duplicate entries on producer retries.

```typescript
// Outbox with Redis 8.6 IDMP — dedup by correlationId
async function onDuelResolvedDurable(e: DuelResolvedEvent) {
  const ctx = eventCtx.getStore();
  await redis.xadd(
    'events:duel-resolved',
    { IDMP: ctx?.correlationId ?? crypto.randomUUID() },  // idempotency key
    'payload', JSON.stringify(e),
    'correlationId', ctx?.correlationId ?? '',
  );
}
```

**Inbox pattern** (consumer side): to guarantee exactly-once processing, the consumer tracks every processed message ID in a dedup store (Redis SET with TTL, or a DB table). Before processing: check if `iid` is already in the set; after processing: add it. This separates delivery guarantees (broker) from processing guarantees (consumer).

```typescript
// Inbox guard — consumer side
async function processStreamEvent(id: string, payload: unknown): Promise<void> {
  const already = await redis.sismember('inbox:processed', id);
  if (already) return;
  await handleEvent(payload);
  await redis.sadd('inbox:processed', id);
  await redis.expire('inbox:processed', 7 * 24 * 3600); // 7-day TTL
}
```

**Dead Letter Queue (DLQ)**: use a separate `events:dlq` stream for events that fail after N retries. Without a DLQ, a single malformed event stalls the consumer group indefinitely. Route to DLQ after 3 NACK attempts; alert operator via `CompensationEscalation`.

**Anti-pattern**: replacing `TypedEventBus` / `node:events` with Redis Streams as the primary internal bus. You add network hops, serialization, and infra complexity to in-process flows that need none of it. Use the broker for what brokers do well: durability, fanout across processes, replay.

---

## 16. AsyncIterator Pull Pattern — `events.on()` (Node.js 22+)

> Load this section when: writing test helpers that wait for a specific event, implementing VRF timeout monitors, or building "await next event for this duelId" logic.

The callback style (`bus.on('duel:resolved', handler)`) is push-based — the bus delivers events as they arrive. Node.js 22+ adds a built-in pull-based alternative: `events.on(emitter, eventName)` returns an `AsyncIterator` that lets consumers control when they pull the next event.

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

`events.on()` accepts `highWaterMark` (default: `Number.MAX_SAFE_INTEGER`) and `lowWaterMark` (default: `1`). If the consumer is slow and the buffer exceeds `highWaterMark`, the emitter is paused (requires `pause()`/`resume()` on the emitter). For `eventemitter3`, which does not implement these methods, leave defaults — the buffer is effectively unbounded for in-process use at CryptoDuels scale.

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
