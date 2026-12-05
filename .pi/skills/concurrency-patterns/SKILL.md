---
name: concurrency-patterns
description: >-
  Concurrency patterns for CryptoDuels Node.js backend worker.
  Per-player mutex with Redis SETNX+TTL, distributed locks (Redlock),
  matchmaking race condition prevention, bounded parallelism (p-limit),
  async-mutex for in-process locking, atomic Redis operations (Lua scripts),
  concurrent WebSocket message ordering, inDuel on-chain lock pattern,
  pessimistic vs optimistic locking strategies, fencing tokens,
  serialized nonce queue for operator wallet, in-flight request dedupe,
  await using / Symbol.asyncDispose for deterministic mutex release.
  Triggers on mutex, lock, race condition, concurrent, parallel,
  SETNX, Redlock, p-limit, async-mutex, matchmaking, double-join,
  bounded concurrency, atomic, Lua script, pessimistic, optimistic,
  nonce, vrf, debounce, dedupe, using, Symbol.dispose, Symbol.asyncDispose,
  z.validate, hot path, boolean validation, Effect migration, maxPendingAutoPongs,
  ping flood, control frame DoS, collusion detector, bounded telemetry store,
  FIFO eviction, memory cap, fail-open observer.
trigger: "cuando se manejan operaciones concurrentes o se previenen race conditions"
scope: backend
auto_invoke:
  - "Implementing per-player mutex or locks"
  - "Preventing matchmaking race conditions"
  - "Bounding concurrent operator transactions"
  - "Using Redis distributed locks"
  - "Choosing pessimistic vs optimistic locking"
  - "Serializing operator nonce queue"
  - "Deduplicating in-flight WS messages"
  - "Preventing VRF callback double-resolution"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/matchmaking/**"
    - "**/*mutex*"
    - "**/*lock*"
    - "**/*queue*"
    - "**/operator/**"
    - "**/vrf/**"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/concurrency-examples.md` — load only when implementing mutex, Redlock, matchmaking queue, message-serializer, or bounded parallelism code
> - `references/modern-cancellation.md` — load only when implementing fenced locks (correctness-critical paths) or AbortSignal cooperative cancellation
> - `references/cryptoduels-patterns.md` — load only when implementing nonce queue, in-flight dedupe, balance debounce, or VRF callback double-check
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Verificado: 2026-11-24.**
>
> - **Effect**: el worker pinna `effect: 4.1.4` (exacto desde el bump del 2026-11-19); última stable **`4.1.7`** (publicada 2026-11-27, patch-only — [releases](https://github.com/Effect-TS/effect/releases), [dist-tags](https://registry.npmjs.org/-/package/effect/dist-tags), [CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)). La línea `rc.115` ya está migrada — no queda nada que migrar. Semántica de concurrencia vigente: `Effect.race` interrumpe a los losers (lo que queremos en shutdown drain); `Effect.cached` interrumpido = abandono, no cancelación; `Queue.takeN` puede suspenderse hasta completar n. **4.1.5** refuerza garantías que esta skill ya cita (#10796: `raceAll`/`raceAllFirst` ahora interrumpe al loser que resuelve en su primer paso síncrono; #10585: una fibra interrumpida no pierde su exit si un hijo tarda en parar — shutdown drain; #10737: el último item de una queue cerrada se entrega antes de despertar waiters). Notas de nivel de tipos del patch: #10704 field maps declarados con `interface` ya no se aceptan en `Order.Struct` (usar `type`); #10663 `Result.Success` serializa bajo `success` en vez de `value` en `toJSON`. **4.1.0** añade `Semaphore.takeScoped`: el permiso se retiene hasta que cierre el scope, la espera es interrumpible y el permiso siempre se devuelve al cerrar ([CHANGELOG 4.1.0](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)) — es el reemplazo nativo del wrapper `acquireUsing` (§16) el día que el bounded parallelism migre a Effect.
> - **p-limit 7.3.3** = pin del worker. `rejectOnClear` y el objeto de opciones `pLimit({ concurrency })` entraron en **v7.3.0**, no en 7.3.2. `.map()` **no** acepta un tercer argumento de opciones: no existe override de concurrencia por lote (§7). [releases](https://github.com/sindresorhus/p-limit/releases)
> - **ioredis 6.0.0** = pin del worker; **6.1.0 estable (2026-11-23) resuelve desde `^6.0.0` en el próximo install** — sin breaking (RESP3 default, `protocol: 2` para wire v5, `replyMapping: "legacy"` por defecto); el fix #2150 decodifica doubles RESP3 como `Number`, matizando el check de `zscore` al mudar `replyMapping` ([release 6.1.0](https://github.com/redis/ioredis/releases/tag/v6.1.0)). GCRA nativo cubre rate limiting sin Lua.
> - **Redis server**: última stable **8.12.0** (2026-11-22); producción corre `redis:8.2` → 8.2.11. `8.12` incorpora set member expiration (`SADDEX`/`SEXPIRE`) y `ZMOVE`, que solo tienen bindings client en ioredis 6.1.0: N/A para producción hasta upgrade del server ([8.12.0](https://github.com/redis/redis/releases/tag/8.12.0)). Verifica la versión del Redis gestionado antes de apoyarte en ellos.
> - **ws 8.23.0** corrige un DoS de agotamiento de memoria por flood de Ping con el peer pausado, y añade la opción `maxPendingAutoPongs`. El worker pinna `^8.23.0` (bump del 2026-11-19 con `maxPendingAutoPongs: 10` en `ws/server.ts`) y **está mitigado**: §9.1 ([release](https://github.com/websockets/ws/releases/tag/8.23.0)).
> - **async-mutex 0.5.0** (última) **no es dependencia del worker** — no está en `apps/worker/package.json`. Es el fallback in-process de §4, no la ruta principal; añadirla exige pasar por `evaluate-dependency`. Sigue sin implementar `Symbol.asyncDispose` ([paquete](https://registry.npmjs.org/async-mutex)).
> - **ioredis-mock**: deprecated y sin mantenimiento. Tests de integración con testcontainers, unit tests con `vi.fn()`.
> - **Node 24**: `AbortSignal.timeout()` / `AbortSignal.any()` estables ([Node globals](https://nodejs.org/api/globals.html)).

# Concurrency Patterns — CryptoDuels Worker

## 1. Why Concurrency Matters

Node.js is single-threaded but async. Every `await` is an interleaving point — a player who
double-clicks "join duel" fires two WS messages, both pass the "not in duel" check before either
completes, and two duels are created. The `inDuel` contract check is the last resort (costs gas);
the worker must prevent the race first.

## 2. Node.js Concurrency Model

```
Handler A:  [check player]--await DB--[create duel]
Handler B:              [check player]--await DB--[create duel]  ← both see "not in duel"
```

| Concurrent (requires locks) | Safe (no lock needed) |
|---|---|
| Two `async` handlers for same player | Synchronous code between two `await`s |
| Timer callback + WS message handler | `redis.set(key, val, 'PX', 10_000, 'NX')` (one call) |
| Redis GET → ... → SET (two awaits) | Read-only calls with eventual-consistency OK |

**Key insight**: `await A(); await B()` looks sequential but can be interleaved between A and B.

## 3. Per-Player Mutex — THE Key Pattern

**Problem**: Player A's browser fires two "join" messages → both arrive before either is processed.

**Solution**: Redis `SET lock:player:{address} {token} PX 10000 NX` atomically acquires a lock with
auto-expiry. If the key already exists, `NX` causes the command to return `null` — lock denied.

**Key y TTL reales** (no los inventes): `PlayerMutex` en `apps/worker/src/infra/player-mutex.ts`,
`LOCK_PREFIX = 'lock:player:'` (`player-mutex.ts:17`) y `DEFAULT_TTL_MS = 10_000`
(`player-mutex.ts:18`). Congelado por `docs/constitutions/INFRA-CONSTITUTION.md` INV-MutexNXSemantics.
`cryptoduels:lock:player:*` nunca existió y `player:{address}:lock` es el nombre viejo — ninguna de
las dos está en el repo.

```typescript
// Forma real — apps/worker/src/infra/player-mutex.ts:40-44 y :54-62
const token = randomUUID();
const result = await redis.set(`lock:player:${address}`, token, 'PX', this.ttlMs, 'NX');
if (result !== 'OK') return null;          // contención → el caller responde RATE_LIMITED
try {
  // critical section
} finally {
  await release();  // Lua compare-and-delete: solo borra si el token sigue siendo el nuestro
}
```

**Token matters**: without UUID value, your `DEL` on a TTL-expired lock would release someone
else's lock. The Lua release script checks ownership before deleting.
**TTL**: 10 s (`DEFAULT_TTL_MS`), cubre join/leave de cola. `ttlMs` es parámetro del constructor
(`player-mutex.ts:23`), así que una operación larga puede pedir su propio TTL — hoy ningún caller lo
hace: el único uso es `join-queue.ts:87` y no hay ningún lock de 30 s en el worker.

**Deuda — el TTL de 10 s no se renueva**: la sección crítica real (`join-queue.ts:87`) incluye un
`vault.balances` con timeout de 3 s (`join-queue.ts:132-139`) más el write a la cola; si la supera,
la key expira, un segundo `acquire` entra en paralelo y el mutex deja de ser mutex (fallo silencioso).
El release del primer holder devuelve `0` sin borrar el lock ajeno (comparación de token), así que no
lo corrompe, pero no hay renewal ni fencing: `extendLock`/`PEXPIRE` solo existen en las referencias.

Full typed implementation → `references/concurrency-examples.md` → `player-mutex.ts`.

## 4. In-Process Mutex (async-mutex)

**Fallback, no ruta principal.** `async-mutex` no está en las dependencias del worker: el
camino real es el lock Redis de §3. Esto solo aplica a un proceso único sin Redis, o como
último recurso cuando Redis no responde. Añadir la dependencia exige decidirlo en
`evaluate-dependency` antes de importarla.

```typescript
import { Mutex } from 'async-mutex';

// Per-player mutex map — keys are player addresses
const playerMutexes = new Map<string, Mutex>();

function getPlayerMutex(address: string): Mutex {
  if (!playerMutexes.has(address)) {
    playerMutexes.set(address, new Mutex());
  }
  return playerMutexes.get(address)!;
}

async function handleJoinDuel(address: string) {
  const mutex = getPlayerMutex(address);
  const release = await mutex.acquire();
  try {
    // critical section — only one fiber runs here per address
  } finally {
    release();
  }
}
```

**Always `release()` in `finally`** — skipping deadlocks the mutex for that player until restart.
Prefer `await using _lock = await acquireUsing(mutex)` (§16) over manual try/finally.

| Scenario | Use |
|---|---|
| Single Railway instance, no Redis | `async-mutex` per-key map |
| Redis available (standard setup) | Redis SETNX lock |
| Multi-instance Railway replicas | Redlock (§5) |
| Limit to N concurrent (not 1) | `Semaphore` from `async-mutex` |

**Memory**: delete from `playerMutexes` map on player disconnect — otherwise grows unbounded.

## 5. Distributed Locks (Redlock)

**Only for multiple Railway replicas**. Single instance → use SETNX (§3). Redlock adds ~2–5ms/lock.

```typescript
const redlock = new Redlock([redis], { retryCount: 3, retryDelay: 200, retryJitter: 100 });
const lock = await redlock.acquire([`{redlock}player:${address}`], 10_000); // hash tag for cluster
try { /* critical section */ } finally { await lock.release(); }
```

Redis cluster: use `{redlock}player:{address}` hash tag so all lock keys route to the same node.

## 6. Matchmaking Race Conditions

**Wrong**: `LRANGE + LREM` (two commands, not atomic). **Right**: `SPOP` on a Redis Set (atomic,
prevents double-join as Sets reject duplicates) or Lua `pairPop` for paired dequeue.

```typescript
const player1 = await redis.spop('matchmaking:queue');
const player2 = await redis.spop('matchmaking:queue');
if (!player1 || !player2) { if (player1) await redis.sadd('matchmaking:queue', player1); return; }
```

Per-tier Sets: `matchmaking:queue:tier:50`. Lua atomic pair-pop → `references/concurrency-examples.md` → `matchmaking-queue.ts`.

## 7. Bounded Parallelism (p-limit)

**Problem**: 50 duels resolve simultaneously → worker fires 50 `createDuel` operator transactions
→ RPC rate limit hit. El límite por segundo depende del endpoint de Ronin que uses (público o
proveedor): no lo hardcodees, mide y ajusta el limitador.

**Solution**: `p-limit` caps concurrent in-flight operations.

```typescript
import pLimit from 'p-limit';

// Max 8 concurrent operator tx submissions
const txLimit = pLimit({ concurrency: 8 });

// Max 20 concurrent balance checks (lighter RPC calls)
const readLimit = pLimit(20);

// Usage — wrap each operation in the limiter
const results = await Promise.all(
  pendingDuels.map(duel =>
    txLimit(() => submitCreateDuel(duel))
  )
);
```

**Choosing the concurrency number**:

| Operation | Recommended limit | Why |
|---|---|---|
| Operator tx submission | 8–10 | Nonce sequencing + margen bajo el límite del endpoint |
| Balance / state reads | 20 | Read-only, higher throughput |
| VRF request checks | 5 | Webhook / callback processing |
| WebSocket event fan-out | 50 | In-process, not RPC-bound |

**Library alternatives (2026)**: `p-limit` (default), `p-map` con `stopOnError:false` para batch reads, `p-queue` para pause/resume. Tabla completa → `references/concurrency-examples.md` → `bounded-parallelism-libs.md`. Full `bounded-sender.ts` in same file.

**p-limit v7.3.3 (2026)** — breaking change: requires Node.js 20+, `activeCount` now increments when tasks actually start (not when queued). New APIs:

| API | Version | CryptoDuels use case |
|---|---|---|
| `pLimit({ concurrency })` options object | v7.3.0 | Construct limiter with options — `pLimit({ concurrency: 8 })` preferred over `pLimit(8)` for readability |
| `rejectOnClear: true` | v7.3.0 | Graceful shutdown — pending operator tx submissions abort with `AbortError` instead of hanging |
| `limitFunction(fn, { concurrency })` | v6.2.0 | Per-function concurrency control — operator tx submission from any handler |
| `.map(iterable, mapperFn)` | v7.2.0 | Accepts any iterable, not just arrays |
| `.map()` index parameter | v7.1.0 | Mapper recibe `(item, index) => ...` para tracking de posición |
| `limit.concurrency` getter/setter | v6.1.0 | Dynamic adjustment under load |

**.map() iterable + index example**:
```typescript
import pLimit from 'p-limit';

const txLimit = pLimit(10);

// .map() accepts any iterable (Generator, Set, Iterator) — not only arrays
function* duelIdsGenerator(): Generator<string> {
  for (const id of await getPendingDuelIds()) { yield id; }
}

// Index parameter available in mapper — useful for logging progress
const results = await txLimit.map(duelIdsGenerator(), async (id, index) => {
  logger.info({ batchIndex: index, total: 42, action: 'submit_duel' }, 'Submitting');
  return submitCreateDuel(id);
});

// Solo hay UN límite por instancia: `.map()` no acepta opciones — un 3er argumento se
// ignora en silencio. Para un presupuesto menor, otra instancia de pLimit:
const batchLimit = pLimit({ concurrency: 5 });
const readResults = await batchLimit.map(items, fetchBalance);
```

**Graceful shutdown pattern**:
```typescript
// v7.3.2+ — prefer options object syntax
const txLimit = pLimit({ concurrency: 8, rejectOnClear: true });
// On SIGTERM:
txLimit.clearQueue(); // pending tasks reject with AbortError → fast shutdown
```

**p-limit v7.3.3 (2026-09-18)**: fix for unhandled rejections in `limit.map()` when the iterable throws. Always await `.map()` directly to surface errors properly.

**p-limit v7.3.2**: fix for `limitFunction` queue clearing (was not cleared on `clearQueue()` call — #109). This affects any code calling `clearQueue()` on a limiter created via `limitFunction`.

**p-limit v7.3.1**: fix for detached `limit.map` calls — previously `limit.map()` called outside a `Promise.all()` context could lose concurrency bounds. Ensure `.map()` is awaited directly or chained on the limit instance (never stored in a variable and called later).

**Claim**: `[verified]` v7.3.3 unhandled rejection fix. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.3>
**Claim**: `[verified]` v7.3.2 `limitFunction` queue clearing fix. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.2>
**Claim**: `[verified]` v7.3.1 detached `.map()` fix. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.1>

## 7.5. Effect 4.1.x — Semántica de Concurrencia (pin actual)

`apps/worker` pinna `effect: 4.1.4` (exacto); última stable **`4.1.7`** (2026-11-27, patch-only —
sin breaking, refuerzos de semántica race/queue). La migración rc → stable ya
está hecha: lo que queda aquí es solo lo que cambia comportamiento concurrente.

| API | Semántica vigente | Acción CryptoDuels |
|---|---|---|
| `Effect.race` | interrumpe a los losers — RPC/HTTP perdedores se cancelan de verdad; **4.1.5 #10796** extiende el corte al loser que resuelve la carrera en su primer paso síncrono (`raceAll`/`raceAllFirst`) | Ninguna: es exactamente lo que necesita el shutdown drain (`Effect.timeout` sobre RPC) |
| `Effect.cached` | interrupción = abandono; el computation perdedor corre hasta el final | No usar `cached` en caminos que deban cancelarse al abortar |
| `Queue.takeN` | puede suspenderse hasta completar n | No asumir n resultados inmediatos |
| `Effect.raceAll` / `raceAllFirst` (4.1.5) | #10796: el loser que ganaba en el primer paso síncrono ya no escapaba de la interrupción | Verificar que los timeouts por race sobre RPC no dejen fibers huérfanas tras el bump |
| Fibra interrumpida con hijos (4.1.5) | #10585: una fibra interrumpida no pierde su exit (p. ej. defect de finalizer) si un hijo no para de inmediato | Refuerza el drain de shutdown con fibers que lanzan hijos (RPC, WebSocket) |
| Queue cerrada (4.1.5) | #10737: el último item se entrega antes de notificar a los waiters | Orden de entrega garantizado en drain de colas internas |
| `Semaphore.takeScoped` (4.1.0) | permiso retenido hasta cerrar el scope, espera interrumpible, permiso siempre devuelto | Alternativa con release determinista el día que el bounded parallelism (§7) migre de `p-limit` a Effect |

Antes de mover el pin a 4.1.5, lee el CHANGELOG: los 4.1.x son patch, pero un patch puede traer
breaking changes en paquetes satélite. Las notas de 4.1.5 que tocan tipos (#10704 `Order.Struct`:
declarar field maps con `type`, no `interface`; #10663 `Result.Success` serializa bajo `success`
en `toJSON`) solo importan si el worker empieza a usar `Order`/`Result` JSON — hoy no lo hace.

Source: [Effect CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md) · [dist-tags](https://registry.npmjs.org/-/package/effect/dist-tags)

## 8. Atomic Redis Operations (Lua Scripts)

Redis executes Lua scripts atomically — no other command runs during execution. Use `defineCommand` (preferred over raw `eval`; ioredis caches SHA automatically).

```typescript
redis.defineCommand('releaseLock', {
  numberOfKeys: 1,
  lua: `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`,
});
```

| Use Case | Atomic? Without Lua |
|---|---|
| Lock acquire + TTL | Yes — `SET NX PX` is one command |
| Lock release (check+delete) | No — GET + DEL must be Lua |
| Pop matched pair from queue | No — SPOP×2 must be Lua |

All reusable scripts → `references/concurrency-examples.md` → `lua-scripts.ts`.

> **ioredis v6.0.0 (2026-07-31)**: RESP3 by default, `replyMapping: "legacy"` (default) mantiene shapes v5/RESP2. Para wire protocol v5: `protocol: 2`. Native GCRA (Leaky Bucket) rate limiting — alternative a Lua scripts. Ver `.pi/skills/redis-patterns` para GCRA examples.

> **ioredis-mock deprecated** (unmaintained since 2023). Para tests: usar testcontainers con Redis real (integration tests) o `vi.mock('ioredis')` con handlers manuales (unit tests). Ver `.pi/skills/vitest-worker-testing/references/redis-testing.md`.

## 9. WebSocket Message Ordering

Per-player promise chain — each message chained onto the previous, guaranteeing serial execution
per player. Handlers for different players run concurrently.

```typescript
const playerQueues = new Map<string, Promise<void>>();
function enqueueMessage(address: string, handler: () => Promise<void>): void {
  const prev = playerQueues.get(address) ?? Promise.resolve();
  playerQueues.set(address, prev.then(handler).catch(err =>
    logger.error({ address, err }, 'Message handler error')
  ));
}
```

**Cleanup**: `playerQueues.delete(address)` on disconnect — allows GC. Full `MessageSerializer`
class → `references/concurrency-examples.md` → `message-serializer.ts`.

### 9.1 Control-frame flood: el Pong queue es estado concurrente

Un peer que manda Ping sin parar mientras deja de leer sus respuestas obliga al server a buffear
Pongs auto-enviados hasta agotar memoria: el proceso muere por OOM con todas las partidas abiertas.
No es un fallo de aplicación — es batalla contra el límite del propio `ws`.

- **`ws` 8.23.0** corrige el vector y expone `maxPendingAutoPongs` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)).
- **El worker pinna `^8.23.0` → ya mitigado** (bump 2026-11-19 + `maxPendingAutoPongs: 10`).
  `maxPendingAutoPongs` en el `WebSocketServer` de `apps/worker/src/ws/server.ts`, junto a
  `maxPayload` / `maxFragments`.
- Si el bump no es inmediato: `autoPong: false` + rate-limit por conexión + el barrido de heartbeat
  ya existente (`ws.isAlive`).
- **Por qué aguanta miles de concurrentes**: el límite vive en el server, no en el handler; una
  conexión hostil consume un contador y se cierra, en vez de crecer en heap proporcional al flood.

## 10. On-Chain Lock: inDuel Mapping

`require(!inDuel[msg.sender])` in `createDuel` is the **last resort**, not the primary defense.

Defense in depth: Redis lock (§3) → WS message queue (§9) → `inDuel` contract check (reverts with gas cost).

**Never skip worker locks** because the contract exists. Reverts waste gas and degrade UX.

## 11. Distributed Locking Deep Dive (Redlock + Fencing Tokens)

Redlock algorithm: `SET key value NX PX ttl` en cada nodo, lock adquirido si mayoría OK AND elapsed < TTL. Para correctness-critical (fondos), combinar con **fencing tokens** (`INCR fence:{key}` → token monotónico verificado en gateway) — neutraliza el escenario "lock expirado bajo GC pause".

**Regla CryptoDuels**: Redlock como advisory lock (reducir contention). Para fondos/tx: fencing token + idempotency key (`idempotency-patterns`) + on-chain check (`inDuel`).

**Anti-pattern**: distributed locks para performance. Añaden 2–5ms latency. Para throughput limiting → token bucket o `p-limit` (§7).

> Detalle completo (Kleppmann critique status 2026, tabla de mitigaciones, implementación de fencing tokens en 3 piezas) en `references/distributed-locks-deep-dive.md`. Implementación `fenced-lock.ts` en `references/modern-cancellation.md`.

## 12. Pessimistic vs Optimistic Locking

| Aspect | Pessimistic (mutex) | Optimistic (WATCH/version) |
|---|---|---|
| Lock acquired | Before read/write | No lock — conflict at write time |
| Best when | High contention, expensive ops | Low contention, cheap retries |
| Failure mode | Deadlock if not released | Starvation under high contention |

**CryptoDuels rule**: money moves → pessimistic. Queue/lobby → optimistic OK.

| Operation | Strategy |
|---|---|
| createDuel / withdrawal / operator tx | **Pessimistic** — funds, nonce collision risk |
| Queue join / lobby browse | **Optimistic** — cheap retries, rare conflict |
| Balance reads | **No lock** — eventual consistency acceptable |

Optimistic with Redis WATCH → `references/concurrency-examples.md` → `optimistic-join-queue.ts`.

## 13. AbortSignal — Cancelación Cooperativa

`AbortController` / `AbortSignal` (estables desde Node 15.4, mejorados en 20+/24) cancelan operaciones async. **Diferencia con `resilience-patterns`** (timeouts/circuit breaker): aquí el foco es **propagar cancelación a tareas concurrentes** — cuando el padre aborta, las hijas deben detenerse.

| API | Qué hace | CryptoDuels uso |
|---|---|---|
| `AbortSignal.timeout(ms)` | Signal que aborta solo tras N ms | Timeout simple en RPC reads |
| `AbortSignal.any([s1, s2])` | Combina signals — aborta cuando CUALQUIERA aborta | WS disconnect + matchmaking timeout combinados |
| `signal.throwIfAborted()` | Throw `AbortError` si ya aborted | Check entre awaits en loops largos |
| `signal.reason` | Razón del abort | Distinguir timeout vs cancel manual |

| Caso CryptoDuels | Pattern |
|---|---|
| Player WS disconnect cancela su matchmaking | `AbortSignal.any([disconnectSignal, AbortSignal.timeout(60_000)])` |
| RPC read a Ronin con presupuesto de 5s | `AbortSignal.timeout(5000)` propagado a viem |
| Bounded fan-out con graceful shutdown | `pLimit` + propagar `shutdownController.signal` a cada submit |

**Anti-pattern crítico — `Promise.race(timer, task)` para timeouts**: la operación perdedora **sigue ejecutándose en background** ("orphaned task"). Conexiones RPC zombi a Ronin se acumulan tras timeouts repetidos. Solución: `AbortSignal.timeout(ms)` propagado al RPC. ioredis y viem aceptan signals nativamente desde 2025.

Implementaciones completas (matchmaking cancelable con sleep cancelable, batch RPC, anti-pattern demo) en `references/modern-cancellation.md`. Para `shutdownController` global, ver `resilience-patterns`.

## 14. Decision Tree

| Scenario | Pattern |
|---|---|
| Prevent double-join for same player | Redis SETNX lock (§3) |
| No Redis available / local dev | async-mutex per-key map (§4) |
| Multiple worker replicas (Railway) | Redlock (§5, §11) |
| Matchmaking tick — dequeue race | SPOP or Lua atomic pop (§6) |
| Rate-limiting RPC calls | p-limit / p-map (§7) |
| Batch reads donde fallos parciales son OK | `pMap(items, fn, {stopOnError: false})` (§7) |
| Read-modify-write in Redis | Lua script (§8) |
| WS message order per player | Promise chain queue (§9) |
| Last-resort duplicate duel prevention | inDuel contract check (§10) |
| Limit concurrent balance checks | p-limit with higher N (§7) |
| Long operation exceeds lock TTL (10 s reales) | Lock renewal / extend Lua script (§8) — **no implementado hoy**, ver deuda en §3 |
| Stale lock after TTL expiry on fund ops | Fencing token (§11) |
| Fund operation (deposit/withdraw) | Pessimistic lock + fencing token (§11, §12) |
| Queue join with low contention | Optimistic lock with WATCH (§12) |
| Cancelar matchmaking on disconnect | `AbortSignal.any([wsSignal, timeoutSignal])` (§13) |
| Timeout en RPC reads sin orphan tasks | `AbortSignal.timeout(ms)` (§13, NO `Promise.race`) |
| Combinar player disconnect + worker shutdown | `AbortSignal.any([...])` (§13) |
| Mutex release sin try/finally (ES2022) | `await using _lock = await acquireUsing(mutex)` (§16) |
| Prevent operator nonce race | Serialized promise chain per operator address (§17a) |
| Flood de Ping / control frames desde un peer | Upgrade a `ws` 8.23.0 + `maxPendingAutoPongs` (§9.1) |
| Duplicate WS message (network retry) | In-flight dedupe `Set<string>` (§17b) |
| Balance refresh flooding RPC on accountChanged | Debounce 300ms with `setTimeout` cancel (§17c) |
| VRF callback arrives twice | Status double-check inside player mutex (§17d) |
| Batch ops donde fallos parciales son tolerables | `Promise.allSettled` + classify ok/failed (§7) |
| Boolean hot-path WS validation (sin errores) | `z.validate(schema, data)` 35x más rápido (ver `zod-4`) |
| Upgradar Effect (pin `4.1.4` → 4.1.5) | Revisar CHANGELOG de 4.1.x antes del bump; `race` ya interrumpe losers, 4.1.5 lo extiende a losers que resuelven en su primer paso síncrono (§7.5) |

## 15. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|---|---|---|
| `SETNX key` then `EXPIRE key` (two calls) | Not atomic — crash between calls = deadlock | Use `SET key val NX EX ttl` |
| `DEL key` to release without value check | Releases another client's lock on TTL race | Use Lua check-then-delete |
| No TTL on lock | Crash = permanent deadlock | Always set `EX` / `PX` |
| Sharing one `Mutex` across all players | Serializes the entire worker globally | Use per-player `Map<string, Mutex>` |
| `Promise.all` without p-limit on RPC calls | Agota el límite por segundo del endpoint RPC | Wrap with `pLimit(8)` |
| LRANGE + LREM for matchmaking dequeue | Two commands = not atomic | Use `SPOP` or Lua |
| Not cleaning up `playerQueues` map | Memory leak on player disconnect | `playerQueues.delete(address)` on close |
| Redlock on single-instance worker | Unnecessary latency (~2–5ms/lock) | Use in-process mutex or SETNX |
| Mutexes as a substitute for idempotency | Lock expiry still allows duplicate tx on retry | Combine with idempotency keys |
| Holding lock across `createDuel` tx wait | Lock held for block confirmation time (~3s) | Release after submission, not confirmation |
| Omitting `finally` in mutex release | Deadlock on exception in critical section | Always `try/finally { release() }` |
| Growing `playerMutexes` map unbounded | Memory leak over time | Delete mutex on player session end |
| Distributed lock for rate limiting | Wrong tool — adds latency, doesn't control rate | Use token bucket or p-limit (§7) |
| Optimistic lock on fund operations | Retry = potential double-spend or gas waste | Use pessimistic lock for money ops |
| `Promise.race(task, timer)` para timeouts | Task perdedor sigue corriendo (orphaned task, conexiones zombi) | `AbortSignal.timeout(ms)` + propagar al RPC (§13) |
| Redlock sin fencing token para fondos | Lock expirado bajo GC pause = potencial double-spend | Fencing token via `INCR` + verificación en gateway (§11) |
| `AbortSignal` no checked entre awaits en loops | Cancelación ignorada, task sigue tras `controller.abort()` | `signal.throwIfAborted()` tras cada await en loops largos (§13) |
| Balance refresh sin debounce en `accountChanged` | Spam de RPC contra el límite del endpoint | Debounce 300ms, cancelar timer anterior (§17c) |
| VRF callback sin status re-check dentro del lock | Segunda entrega resuelve duel ya cerrado → double-spend potencial | Re-fetch status dentro del lock, verificar `=== 'awaiting_vrf'` (§17d) |
| `operator.sendTx()` sin serializar por nonce | Nonce race → un tx reverts, fondos bloqueados temporalmente | Promise chain por operator address (§17a) |
| `using` sin wrapper en async-mutex 0.5.0 | `Symbol.asyncDispose` undefined → TypeError en runtime | Usar `acquireUsing` wrapper hasta que lib lo implemente nativo (§16) |
| `ws` sin `maxPendingAutoPongs` (≤8.22.2) | Peer que inunda Pings con reads pausados = Pong queue OOM → cae el worker entero | Mitigado: pin `^8.23.0` + `maxPendingAutoPongs: 10` (§9.1) |
| `limit.map(items, fn, { concurrency })` | El 3er argumento no existe: se ignora en silencio y el lote corre con el límite global | Segunda instancia `pLimit({ concurrency: N })` para ese lote (§7) |

## 16. ES2022: `await using` — Deterministic Mutex Release

ES2022 (TC39 Stage 4, finalized) introduces `using` / `await using` + `Symbol.asyncDispose` / `Symbol.dispose` —
equivalent to C# `using` / Rust drop. Eliminates `try/finally { release() }` boilerplate.

`async-mutex` 0.5.0 does NOT implement `Symbol.asyncDispose` natively → use a thin wrapper:

```typescript
// apps/worker/src/concurrency/using-mutex.ts
export async function acquireUsing(mutex: Mutex) {
  const release = await mutex.acquire();
  return { [Symbol.asyncDispose]: async () => release() };
}

// Usage — mutex released automatically on scope exit (normal + throw)
await using _lock = await acquireUsing(getPlayerMutex(address));
```

When `async-mutex` adds native support: replace `acquireUsing(m)` with `m.acquire()` directly.
`DisposableStack` for composite resource cleanup → `references/cryptoduels-patterns.md`.

En Effect 4.1.x la garantía ya es nativa: `Semaphore.takeScoped` retiene el permiso hasta cerrar el
scope y siempre lo devuelve, sin wrapper ([CHANGELOG 4.1.0](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)). `async-mutex` no está en las
dependencias del worker (§4), así que este patrón solo aplica si se adopta esa lib o se migra a Effect.

## 17. Bounded In-Memory Telemetry Store (collusion-detector pattern)

An observer on a hot path must never be able to break it. The shape — FIFO cap with deterministic
eviction, fail-open wrapper, no ordering effect, no I/O, and the inverse anti-pattern of an
unbounded `Map` feeding the pairing decision — lives at full detail in
[`references/17-cryptoduels-specific-patterns.md` §17b](references/17-cryptoduels-specific-patterns.md).
Pinned by `collusion-detector.test.ts` (cap eviction) and `collusion-wiring.test.ts` (W.4, S2).

## Reference material

El contenido de profundidad de este documento vive en [`references/17-cryptoduels-specific-patterns.md`](references/17-cryptoduels-specific-patterns.md): 17. CryptoDuels-Specific Patterns, 18. Reference Map, 15. Anti-Pattern: Absolute hset to Persist Read-Modify-Write (added 2026-08-29).
