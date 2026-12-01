---
name: event-driven-architecture
description: >-
  Event-driven architecture patterns for CryptoDuels Node.js worker.
  Internal event bus (typed EventEmitter), domain events (DuelCreated,
  PlayerMatched, DuelResolved with typed payloads), CQRS lite (command
  vs query handler separation), event sourcing lite (reconstruct duel
  state from on-chain events at startup), pub/sub for side effects
  (WS notifications, state updates), cross-worker Redis pub/sub with
  instance-aware self-filtering and fail-closed degradation, and
  bridging blockchain events to domain events.
  Triggers on event bus, domain event, EventEmitter, emit, publish,
  subscribe, handler, CQRS, command, query, event sourcing, side effect,
  pub/sub, cross-worker, fail-closed, Redis pubsub, multi-instance,
  congestion, SLO alert, worker:broadcast, self-message filter.
trigger: "cuando se diseña el flujo de eventos interno del worker"
scope: backend
auto_invoke:
  - "Designing internal event flow in the worker"
  - "Implementing domain events with side effects"
  - "Separating commands from queries (CQRS)"
  - "Reconstructing state from on-chain events"
  - "Coordinating multi-worker via Redis pub/sub"
  - "Adding congestion alerts or fail-closed Redis degradation"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/events/**"
    - "**/*event*"
    - "**/*command*"
    - "**/*bus*"
    - "**/*pubsub*"
    - "**/*congestion*"
    - "**/*redis-pubsub*"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/eda-examples.md` — load only when implementing the typed EventEmitter, domain events, or CQRS patterns
> - `references/eda-evolution.md` — load only when implementing AsyncLocalStorage correlation, versioning a domain event, or debating CQRS / message broker upgrades (see section 12 index)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-11-17 (deep, familia resiliencia/durabilidad)** — lo que toca al bus, al fan-out cross-worker y al outbox:
>
> - **Effect: pin `4.1.4` → última estable `4.1.7` (2026-11-27, patch-only)**, sin breaking en `Schedule`/`timeout`/`Fiber`/`Layer`/`Ref` ([CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md), [npm](https://registry.npmjs.org/effect/latest)). **`4.1.3` es un piso real**: corrige que `Effect.race`/`raceFirst`/`raceAll`/`raceAllFirst` y `timeoutOption` dejaban terminar al loser después de que la carrera se resolviera y podían perder su resultado, p. ej. un elemento ya tomado de una `Queue` ([#10367](https://github.com/Effect-TS/effect/pull/10367)). El worker corre `4.1.4` y `apps/worker/src/events/effect-listener-resilience.ts:withTimeout` envuelve con `Effect.timeout` el trabajo por evento: un loser que se cuela es una entrega perdida. Bump a `4.1.7` antes de tocar ese archivo (ver §11.1). La serie 4.1.x es de solo parches hasta `4.1.7`: `raceAll`/`raceAllFirst` loser-sync ([#10796](https://github.com/Effect-TS/effect/pull/10796)), cola cerrada que entrega el último item antes de notificar a los waiters ([#10737](https://github.com/Effect-TS/effect/pull/10737)) — misma clase de pérdida de resultado que cubre el piso `4.1.3` — y en `4.1.5`, `Result.Success` serializa la clave `success` (antes `value`) en `toJSON` ([#10663](https://github.com/Effect-TS/effect/pull/10663)): si un log estructural o payload serializa resultados, el bump cambia el JSON. `4.1.6` añade cola OTLP bounded configurable (`maxQueueSize`, `onDrop`, `maxBatchSize`) y corrige fibras forked interrumpidas antes de empezar que ejecutaban su effect ([release 4.1.6](https://github.com/Effect-TS/effect/releases/tag/effect@4.1.6)) — la cola bounded aplica a los exporters de events/logs del worker; `4.1.7` corrige un colgado de `Pool.get` tras una acquisition fallida ([#10988](https://github.com/Effect-TS/effect/releases)) — relevante para cualquier pool de conexiones RPC/Redis construido sobre `Effect.Pool`.
> - **Effect `4.1.1`**: `CircuitBreaker.execute` acepta `onRejection: "allow"` — la llamada que el breaker rechazaría corre sin registrarse, para health probes ([#10142](https://github.com/Effect-TS/effect/pull/10142)); y `classify` recibe `{ probe }`, así un clasificador puede contar como fallo un rechazo ignorado y reabrir el circuit en HalfOpen ([#10169](https://github.com/Effect-TS/effect/pull/10169)). **No aplica al worker**: el breaker es propio (`infra/effect-circuit-breaker.ts` + `infra/cb-state-machine.ts`, ADR 0009: funciones + `Effect.Ref`, sin `Layer`). No migrar por esto.
> - **Effect `4.1.x` añade `Workflow`, `DurableQueue`, `PersistedQueue` (con `deduplicate: "untilExecuted"`, [#10316](https://github.com/Effect-TS/effect/pull/10316)) y `ClusterWorkflowEngine`**: alternativa nativa a persistir estado de saga/outbox fuera de Redis ([CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)). **No adoptadas**: ver el balance en §15 de `eda-evolution.md`.
> - **Redis: última estable `8.10.3`** (2026-10-26) — parche de seguridad que corrige un heap buffer overflow al propagar `PUBLISH`/`SPUBLISH` de más de 4GB por el cluster bus; en single-node (Railway) no aplica, pero fija el piso ([release](https://github.com/redis/redis/releases/tag/8.10.3)). `8.10` añade **`MAXCOUNT`/`MAXSIZE` a `XREAD`/`XREADGROUP`** para acotar el reply acumulado y **compact hashes** (menos memoria con schema compartido, aplica a `cryptoduels:saga:{duelId}` y sesiones) ([what's new 8.10](https://redis.io/docs/latest/develop/whats-new/8-10/)) — presupuesto de drain del outbox en §15.
> - **`ws 8.23.0`** corrige un DoS de agotamiento de memoria por flood de Ping (`maxPendingAutoPongs`). Afecta a `>=8.0.0 <8.23.0`; el worker pinna `^8.23.0` con `maxPendingAutoPongs: 10` desde el bump del 2026-11-19 ([release](https://github.com/websockets/ws/releases/tag/8.23.0)). Mitigación ya aplicada, ver §11.1.
> - **`xstate 5.33.4`** == pin == latest ([releases](https://github.com/statelyai/xstate/releases)); `6.0.0-beta.3` (2026-11-15) es **beta con breaking** (serialización `$`→`@`, `xstate/fsm` exige objetos, codemod obligatorio) — no adoptar. `pino 10.4.0` == pin, sin CVEs en el core 10.x ([releases](https://github.com/pinojs/pino/releases)). Sin advisories publicadas para effect 4.x, xstate 5.x ni `@opentelemetry/*` en esta fecha ([advisories](https://github.com/advisories)); el advisory de ALS contamination ([GHSA-38f7-945m-qr2g](https://github.com/advisories/GHSA-38f7-945m-qr2g)) afecta a effect <3.20.0 y no alcanza al pin `4.1.4`.
>
> Verificado: 2026-12-01 (repo + docs; bloque effect re-verificado hasta `4.1.7`, latest del 2026-11-27). TypedEventBus en `apps/worker/src/infra/event-bus.ts` usa `node:events` EventEmitter (built-in) con `DomainEvents` type map y error handling integrado (sync catch + async `.catch()`). Redis pub/sub — `apps/worker/src/infra/pubsub.ts` (RedisPubSub wrapper con fail-closed, degraded mode, instance-aware self-filtering) y `apps/worker/src/infra/redis-pubsub.ts` (PubSubCoordinator para notificaciones cross-worker multi-instancia). Outbox — `apps/worker/src/Notifications/outbox.ts` (producer: `SET NX EX 86400` + `XADD ws:outbox *`; **no hay consumidor `XREAD` todavía**, ver §15 de `eda-evolution.md`). Matchmaking congestion alerts — `apps/worker/src/matchmaking/congestion.ts` (SLO-based, 80% threshold, 30s dedup). ioredis `^6.0.0` (latest estable `6.1.0` ([release](https://github.com/redis/ioredis/releases/tag/v6.1.0))): RESP3 permite emitir comandos estando suscrito, pero el código mantiene clientes separados publisher/subscriber por estabilidad. `6.1.0` rechaza en vez de colgar los comandos sin resolver que se pierden en un reconnect, redacta credenciales del comando adjunto a los errores y decodifica enteros hasta `Number.MAX_SAFE_INTEGER` con exactitud — los tres tocan directamente el fail-closed del pub/sub y la higiene de los logs del worker. Pins del worker leídos de `apps/worker/package.json`. Nota de coherencia: el pin real hoy es `4.1.4` (bump del 2026-11-19, commit 5db72912b) — si otra skill aún documenta `4.1.2` o `rc.115`, ese drift es suyo, no de esta.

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
 (cross-worker via   (balance cache,
  Redis pub/sub)     activeDuels map)
                      │
                      ▼
                 Matchmaking Triggers
                 (pair → createDuel,
                  congestion check)
                     │
                     ▼
              Redis pub/sub — Workers
              (cross-instance broadcast,
               per-player notification,
               SLO congestion alerts)
```

## 2. Why EDA for CryptoDuels

The worker is inherently event-driven: blockchain events arrive → domain logic runs → WS messages go out to players. Without a formal event bus, every listener directly calls every side effect — spaghetti callbacks that are hard to test, extend, or reason about.

Key benefits for this architecture:
- **Loose coupling**: the on-chain listener does not know about WS or matchmaking
- **Single responsibility**: each handler has one job
- **Testability**: emit an event in a test, assert the side effect
- **Extensibility**: add a new handler (e.g., analytics, error tracking breadcrumb) without touching existing code
- **Crash recovery**: event sourcing lite replays on-chain events at startup to rebuild in-memory state
- **Multi-worker awareness**: Redis pub/sub allows multiple worker instances to coordinate without shared memory

## 3. Domain Events

All events are PascalCase identifiers defined in `DomainEvents` interface. Payloads are typed interfaces defined in `apps/worker/src/infra/event-bus.ts`.

| Event name              | Trigger                                  | Handlers (side effects)                          |
|-------------------------|------------------------------------------|--------------------------------------------------|
| `DuelCreated`           | Vault `DuelCreated` log                  | Notify both players, mark duel PENDING           |
| `DuelResolved`          | Vault `DuelResolved` log                 | Notify winner/loser, update balance cache, stats |
| `DuelCancelled`         | Vault `DuelCancelled` log or timeout     | Notify player, remove from activeDuels           |
| `DuelExpired`           | Vault `DuelExpired` log (ADR-0021 permissionless refund) | Notify player, remove from activeDuels (`events/commands/expired.ts`) |
| `PlayerMatched`         | Two players matched in queue             | Build `createDuel` tx, send via operator wallet  |
| `MatchmakingUpdated`    | Matchmaking queue state changed          | State sync for lobby UI                           |
| `BalanceChanged`        | Vault `Deposited` / `Withdrawn` log      | Update cached balance, notify player via WS      |
| `PlayerConnectionChanged` | WS client connect / disconnect         | Presence tracking, cleanup                        |
| `ChessGameEnded`        | Chess engine finishes game               | Trigger on-chain resolution saga                  |
| `PongGameEnded`         | Pong game finishes                       | Trigger on-chain resolution saga (replayLog, seed, timeRemainingMs) |
| `CompensationEscalation`| Compensation retry exhausted             | Alert operator for manual intervention           |
| `VrfTimeout`            | VRF callback timed out (VrfTimeoutMonitor) | Alert operator, prepare refund                   |
| `DuelSeedStored`        | Vault `DuelSeedStored` log (VRF callback)| Internal: seed ready for game resolution          |

## 4. Typed Event Bus

Node.js `EventEmitter` accepts `string` event names and `any[]` args — no compile-time safety. The chosen pattern in CryptoDuels is a thin typed wrapper around the built-in `node:events` EventEmitter, keeping zero dependencies while enforcing payload types and handling subscriber errors gracefully.

| Library          | Size    | TypeScript         | API surface       | Recommendation              |
|------------------|---------|--------------------|-------------------|-----------------------------|
| Node `events` (built-in) | 0 bytes | Type parameters (≥v20)| Full Node.js API  | **Production choice** — wraps in `TypedEventBus` |
| `eventemitter3`  | ~1 KB   | Generics included  | Full Node.js API  | Alternative for high-throughput (faster `emit` loop) |
| `mitt`           | ~200 B  | First-class generics | `on/off/emit` only | Good for pure frontend      |
| `events.on()` (built-in) | 0 bytes | AsyncIterator pull | `for await...of` | Tests / monitors (ver §16 en `eda-evolution.md`) |

**Chosen approach**: Built-in `node:events` wrapped in a `TypedEventBus` class (see `apps/worker/src/infra/event-bus.ts`). The wrapper provides: compile-time event name & payload safety, auto-catch of synchronous subscriber errors, `.catch()` on async subscribers to prevent unhandled rejections, auto-unsubscribe via `on()` returning a cleanup function, `once()` for single-fire subscriptions, `listenerCount()` for diagnostics, `removeAllListeners()` for shutdown, `setMaxListeners(50)` for multiple subscribers per event, and structured error logging (not silently swallowed).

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

  /** Fire once, then auto-unsubscribe. */
  once<E extends DomainEventName>(event: E, handler: (payload: DomainEvents[E]) => void | Promise<void>): void {
    this.emitter.once(event, handler as (...args: unknown[]) => void);
  }

  emit<E extends DomainEventName>(event: E, payload: DomainEvents[E]): void {
    const listeners = this.emitter.rawListeners(event);
    if (listeners.length === 0) {
      logger.debug('bus:no_listeners', { event });
      return;
    }

    for (const listener of listeners) {
      try {
        const result = (listener as (p: DomainEvents[E]) => unknown)(payload);
        if (result != null && typeof (result as Promise<unknown>).catch === 'function') {
          (result as Promise<unknown>).catch((err: unknown) => {
            logger.error('bus:async_subscriber_error', {
              event,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        }
      } catch (err) {
        logger.error('bus:subscriber_error', {
          event,
          error: err instanceof Error ? err.message : String(err),
        });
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

The on-chain listener (`apps/worker/src/events/listener.ts`) emits raw viem `Log` objects. The bridge — `apps/worker/src/events/processor.ts` — claims the log, decodes it with `decodeEventLog`, and only then emits a typed domain event. This isolates all ABI / decoding knowledge in one place.

```typescript
// processor.ts — shape of the bridge (viem 2.57.x)
private async processLog(log: Log): Promise<void> {
  // Claim BEFORE decoding: decode + handling is the expensive part and a
  // duplicate delivery is normal during a reorg.
  if (!this.processed.claim(log.transactionHash ?? '', log.logIndex ?? 0, log.removed === true)) return;

  const decoded = decodeEventLog({ abi: vaultAbi, data: log.data, topics: log.topics });
  // switch (decoded.eventName) → build the typed payload (BigInt → string) → bus.emit(...)
}
```

Rules for the bridge:
- Convert all `BigInt` values to `string` before emitting (JSON serialization safety)
- Normalize addresses to lowercase
- Include `blockNumber` and `txHash` for auditability
- Never emit partially-constructed events — validate before emitting
- Claim before decode, and **release on failure** (`processed.release(...)`): each downstream mutation is idempotent per `duelId`, so a retry is the only way a transient RPC failure gets a second chance

## 7. CQRS Lite

This is NOT full CQRS with separate read/write databases. It is simple handler separation: functions that mutate state live in `events/commands/`, functions that only read live in `events/commands/` (query helpers).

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
| `DuelResolved`       | `notifyPlayers`                | WS send to winner and loser (cross-worker) |
| `DuelResolved`       | `updateBalanceCache`           | Increment winner cache, decrement loser    |
| `DuelResolved`       | `updateStats`                  | Win/loss counts per player                 |
| `DuelCreated`        | `notifyBothPlayers`            | WS send duel details to both players       |
| `DuelCreated`        | `setDuelActive`                | Insert into `activeDuels` Map              |
| `DuelCancelled`      | `notifyPlayer`                 | WS send cancellation reason                |
| `DuelCancelled`      | `removeDuel`                   | Delete from `activeDuels` Map              |
| `BalanceChanged`     | `updateBalanceCache`           | Set new balance in cache                   |
| `BalanceChanged`     | `notifyPlayer`                 | WS send new balance to player              |
| `PlayerMatched`      | `submitCreateDuelTx`           | Enqueue operator tx via nonce queue        |
| `VrfTimeout`         | `alertOperator`                | structured logging alert for stuck duel            |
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

**Per-argument behavior with `vi.when()` (Vitest 5)** — when a handler calls the same dependency with different arguments and each needs its own answer (WS send per player, balance cache hit/miss), register behaviors per argument instead of stacking `mockReturnValue` calls. Real API: `vi.when(spy)`, then `.calledWith(...).thenReturn|thenResolve|thenThrow(...)`; arguments are matched with `toEqual` deep equality and accept asymmetric matchers ([docs](https://vitest.dev/api/vi#vi-when)).

```typescript
it('notifies each player with its own payload', () => {
  const ws = { sendToPlayer: vi.fn<(addr: string, msg: unknown) => boolean>() };

  // onUnmatched: 'throw' — a call with unexpected args fails the test instead of
  // falling through, which is how payload drift gets caught early.
  vi.when(ws.sendToPlayer, { onUnmatched: 'throw' })
    .calledWith('0x1111', expect.objectContaining({ type: 'DuelCreated' }))
    .thenReturn(true)
    .calledWith('0x2222', expect.objectContaining({ type: 'DuelCreated' }))
    .thenReturn(false); // second player already gone — assert the fallback path

  handler(mockDuelEvent);
  expect(ws.sendToPlayer).toHaveBeenCalledTimes(2);
});
```

Notes that bite: behaviors for the same arguments are consumed **last-in-first-out**, `{ times: n }` limits one to n calls before falling back to earlier ones, and `using w = vi.when(spy)` restores the original implementation when the block exits (Explicit Resource Management) — the `w` handle also supports `toHaveBeenExhausted()`.

**Vitest 5 `clearMocks` default** — Vitest 5 (repo pin `^5.1.0`) defaults `clearMocks` to `true`: `vi.clearAllMocks()` runs before every test, so a mock no longer carries calls from one test into the next ([migration guide](https://github.com/vitest-dev/vitest/blob/main/docs/guide/migration/index.md)). Mocks recorded outside the test body — setup file, module top level, `beforeAll` — lose that history and the assertion silently sees zero. The worker sets `clearMocks: false` in all three configs (`vitest.config.ts`, `vitest.property.config.ts`, `vitest.integration.config.ts`) for exactly that reason: keep it, and do not add manual `vi.clearAllMocks()` in `beforeEach` on top.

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

Deduplication key: `txHash + logIndex + removed`. The `removed` flag is part of the key on purpose — a reorg re-delivers the *same* `txHash:logIndex` with `removed: true` and that delivery exists to undo the first one. Keying on the hash alone (what this skill used to recommend) drops the removal as a duplicate and the handlers never run backwards (`apps/worker/src/events/processed-events.ts`). The in-memory set is a rolling window (`MAX_PROCESSED_EVENTS`), not a ledger: the chain is the authority on what happened.

**VRF callback** — **At-most-once**

The Ronin VRF coordinator calls `_fulfillRandomSeed(bytes32, uint256)` on the contract. If the callback transaction runs out of gas or reverts for any reason, the VRF coordinator does NOT retry. The random seed is lost, and the duel is stuck in `VRF_PENDING` state forever.

Mitigation:
- Monitor for `VRF_PENDING` duels older than a threshold (e.g., 5 minutes)
- Alert operator via structured logging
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
| On-chain events (`getLogs`) | At-least-once | `txHash + logIndex + removed` | Deduplicate in the bridge before emitting to the bus |
| VRF callback | At-most-once | N/A (single attempt) | Monitor stuck duels + alert + manual cancel/refund |
| WebSocket → client | At-most-once | `correlationId` | ACK + retry for critical messages (see `ws-protocol`) |
| Internal event bus | At-most-once | N/A | try/catch per handler + structured error logging |
| Operator tx submission | At-least-once | `nonce` | Nonce queue ensures ordering; tx hash dedup on confirmation |
| HTTP polling fallback | At-least-once | `txHash + logIndex + removed` | Same dedup as getLogs — polling replays overlap ranges |

### Design Implications

1. **The event bridge is the deduplication boundary.** Raw blockchain events enter here and get deduped before hitting the domain bus. This means all downstream handlers can assume events are unique.

2. **VRF is the weakest link.** It is the only at-most-once layer that cannot be upgraded with retries (the VRF coordinator controls delivery). The system must have a monitoring + manual recovery path for stuck duels.

3. **The internal bus is ephemeral.** If the worker crashes mid-event-processing, any in-flight side effects are lost. This is acceptable because crash recovery replays on-chain events (event sourcing lite), which re-triggers all handlers. The replay must suppress WS notifications (`dryRun` mode) to avoid stale messages.

4. **End-to-end exactly-once is impossible.** The system achieves effectively-exactly-once by combining: at-least-once delivery + idempotent processing (dedup at each boundary). This is a standard distributed systems pattern — true exactly-once requires distributed transactions, which are impractical here.

### 11.1 Pins de runtime que cambian la entrega

Dos versiones por debajo de su fix hacen que una entrega se pierda sin que ningún handler lo note. Míralas antes de tocar el bus o el fan-out.

| Pin hoy | Qué rompe | Acción | Por qué pesa a escala CryptoDuels |
|---|---|---|---|
| `ws 8.22.2` (resuelto) | Un peer que manda Ping y no lee obliga al servidor a buffear Pongs de auto-respuesta hasta OOM. `maxPayload: 4*1024` no lo frena: son frames de control, no payloads. Corregido en `8.23.0` con `maxPendingAutoPongs` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)) | **Resuelto**: pin `^8.23.0` + `maxPendingAutoPongs: 10` desde el bump del 2026-11-19; sin acción pendiente | Una sola conexión hostil hasta el bump tumbaba el proceso que sirve el fan-out de WS a todos sus jugadores; con miles de concurrentes por instancia, un flood es caída total de esa réplica, no degradación. |
| `effect 4.1.4` (`apps/worker/package.json`) | `Effect.timeout`/`race` podían dejar terminar al loser y perder su resultado; arreglado en `4.1.3` ([#10367](https://github.com/Effect-TS/effect/pull/10367)) | Bump a `4.1.7` (sin breaking; piso `4.1.3`) antes de añadir handlers que compitan por un recurso (`Queue`, pool de conexiones) | `withTimeout` envuelve el trabajo por evento on-chain en `events/effect-listener-resilience.ts`: un resultado perdido del loser es una entrega perdida en el camino más caliente del worker. |

### 11.2 Casos límite que el bus no cubre solo

- **Replay duplicado tras la ventana de dedup.** El productor del outbox marca `ws:processed:{txHash}:{logIndex}` con `SET NX EX 86400` y luego `XADD`. Un reorg o un backfill que llegue más de 24h después vuelve a encolar el mismo evento. El `TTL` acota memoria, no garantiza idempotencia: el checkpoint on-chain es la única fuente de "ya aplicado".
- **Evento fuera de orden.** El replay ordena por `blockNumber + logIndex`, pero el tramo final del backfill y la suscripción en vivo se solapan: mantén un watermark monótono `(blockNumber, logIndex)` por `duelId` y descarta lo anterior antes de emitir al bus.
- **Instancia muerta a mitad del fan-out.** Redis pub/sub es at-most-once y sin persistencia: si el subscriber está reconectando, el mensaje se pierde para siempre ([delivery semantics](https://redis.io/docs/latest/develop/pubsub/)). Por eso el cliente WS resincroniza desde la cadena al reconectar, y lo que no puede perderse va al outbox (stream), no al canal pub/sub.
- **Fail-closed, no fail-silent.** En modo degradado `publish()` retorna sin reintentar (§19 de `17-event-sourcing-pattern.md`). No añadas retry infinito ahí: la pérdida es la decisión, y el consumidor que necesita certeza lee del stream o de la cadena.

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
- **CQRS**: stay lite (single worker, blockchain IS the log). Commands live in `events/commands/`. Revisit on multi-instance or > 100/s duels.
- **Broker**: stay on `node:events` + TypedEventBus for in-process. Outbox to Redis Streams ONLY for events that must survive a crash.
- **Upgrade floors** (§11.1): `effect >=4.1.3` (race loser fix) y `ws >=8.23.0` (ping-flood DoS). Por debajo, una entrega puede perderse sin que ningún handler lo note.

## 17. Anti-Patterns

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
| Redis pub/sub without self-filtering  | Duplicate notifications for players on same worker  | Use `instanceId` field; discard own messages     |
| Silent Redis pub/sub failure          | Multi-worker coordination fails silently            | Track `degraded` flag; fail-closed (§19)         |
| Blocking congestion alerts            | Alert storms flood logs and WS layer                 | Dedup within 30s window per queue key (§20)      |
| Emitting during DryRunReplay         | Sends stale WS notifications on startup             | Use `DryRunReplay` class in `events/dry-run-replay.ts` to gate |
| Outbox drain without a reply budget   | `XREAD`/`XREADGROUP` sin cota devuelve todo el backlog en un reply y el worker se queda sin memoria | Acotar con `MAXCOUNT`/`MAXSIZE` (Redis 8.10, [what's new](https://redis.io/docs/latest/develop/whats-new/8-10/)) |
| Trusting the bus/pub-sub to retry     | Neither `node:events` nor Redis pub/sub retry a lost message | Durabilidad = outbox stream; pub/sub solo para lo lossy-tolerable ([semantics](https://redis.io/docs/latest/develop/pubsub/)) |
| WS auto-pong unbounded               | Ping flood sin `maxPendingAutoPongs` agota la memoria del proceso (`ws <8.23.0`) | Bump a `8.23.0` y fijar el límite (§11.1) |

## Reference material

El contenido de profundidad de este documento vive en [`references/`](references/):
- `17-event-sourcing-pattern.md` — §17 Event Sourcing Pattern, §18 Reference Map
- `eda-evolution.md` — §12-§16 Correlation, versioning, CQRS decision, broker decision, AsyncIterator pull
- `eda-examples.md` — Implementation examples
