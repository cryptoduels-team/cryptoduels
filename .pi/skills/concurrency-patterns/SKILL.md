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
  debounce for balance refresh, VRF callback status double-check,
  await using / Symbol.asyncDispose for deterministic mutex release.
  Triggers on mutex, lock, race condition, concurrent, parallel,
  SETNX, Redlock, p-limit, async-mutex, matchmaking, double-join,
  bounded concurrency, atomic, Lua script, pessimistic, optimistic,
  nonce, vrf, debounce, dedupe, using, Symbol.dispose, Symbol.asyncDispose,
  z.validate, hot path, boolean validation, Effect migration, rc.115.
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

> **Refresh 2026-11-05 (deep)** — Effect-TS `4.1.2` es la última stable (2026-11-02); el pin del worker sigue en `4.0.0-rc.115`. LTS: bug fixes hasta sep-2029, security hasta sep-2031 ([blog 4.0](https://effect.website/blog/releases/effect/40), [CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/opentelemetry/CHANGELOG.md)). Renames de la migración rc→stable que tocan este skill: `FiberRef` → `Context.Reference` y `Services` → `Context.Service` ([migration guide](https://effect.website/docs/migration)); los campos derivados de contexto viven bajo `fiber.cache`. El fiber runtime reescrito da ~5× throughput y ~86% menos heap — importa aquí porque el bounded parallelism de matchmaking y el drain de shutdown corren sobre `Effect.fork`. `Effect.tx` (STM: `TxRef`, `TxQueue`, `TxSemaphore`) es alternativa intra-proceso al mutex Redis SETNX para locks que no cruzan workers. ioredis `v6.0.0` corrige serialización de enteros grandes en notación decimal — relevante para el boundary BigInt→string del worker ([release](https://github.com/redis/ioredis/releases/tag/v6.0.0)). `ioredis` `v5.11.0` ya exponía GCRA e INCREX nativos; Redis 8.8 formaliza `INCREX` como window counter, sustituyendo el patrón `INCR`+`EXPIRE` en Lua para rate limiting ([INCREX](https://redis.io/docs/latest/commands/increx/)). viem `2.57.15`: `NonceManager.reset` acepta `nonce` opcional y `sendTransaction`/`sendTransactionSync` propagan el nonce consumido cuando el envío falla tras `consume` (#5373) — cierra un hueco de la nonce queue del operator ([release](https://github.com/wevm/viem/releases/tag/viem@2.57.15)); además `sendTransactionSync`/`writeContractSync` dejan de filtrar nonce cuando el nodo acepta la tx pero falla antes del receipt (#5377).
>
> Verificado: 2026-10-19. Node.js 24 LTS: `AsyncLocalStorage` usa `AsyncContextFrame` por defecto. `AbortSignal.any()` / `AbortSignal.timeout()` estables. ioredis v6.0.0 (RESP3 default, `protocol: 2` para wire v5, `replyMapping: "legacy"` default). **p-limit v7.3.3**: `.map()` unhandled rejection fix (v7.3.3), `rejectOnClear` + options object (v7.3.2), detached `.map()` fix (v7.3.1), v7.2.0 `concurrency` opt per-batch + iterables, v7.1.0 `.map()` index param. **ioredis GCRA**: rate limiting nativo. **ioredis-mock**: deprecated (unmaintained since 2023); usar testcontainers para integration tests o vi.mock para unit tests. **Effect 4.0.5 STABLE** (desde 4.0.3): rc→STABLE migration — `Effect.race` ahora interrumpe losers (beneficial para shutdown drain), `Effect.cached` interruption = abandonment, `Queue.takeN` suspension, fix infinite atom rebuilds (late reads), fix AsyncResult.all failures.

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
| Timer callback + WS message handler | `redis.set(key, val, 'NX', 'EX', 30)` (one call) |
| Redis GET → ... → SET (two awaits) | Read-only calls with eventual-consistency OK |

**Key insight**: `await A(); await B()` looks sequential but can be interleaved between A and B.

## 3. Per-Player Mutex — THE Key Pattern

**Problem**: Player A's browser fires two "join" messages → both arrive before either is processed.

**Solution**: Redis `SET player:{address}:lock {token} NX EX 30` atomically acquires a lock with
auto-expiry. If the key already exists, `NX` causes the command to return `null` — lock denied.

```typescript
// Quick inline usage — full implementation in references/concurrency-examples.md
const token = crypto.randomUUID();
const acquired = await redis.set(
  `player:${address}:lock`,
  token,
  'NX', 'EX', 30          // NX = only if not exists; EX = expire in 30s
);
if (!acquired) throw new Error('Player operation already in progress');
try {
  // critical section
} finally {
  await releaseLock(redis, `player:${address}:lock`, token); // Lua — only delete if we own it
}
```

**Token matters**: without UUID value, your `DEL` on a TTL-expired lock would release someone
else's lock. The Lua release script checks ownership before deleting.
**TTL**: 2–3× expected duration. Matchmaking (~2s): 10s. Operator tx (~5s): 30s.

Full typed `PlayerLock` class → `references/concurrency-examples.md` → `player-mutex.ts`.

## 4. In-Process Mutex (async-mutex)

Use when: single-process worker with no Redis, or Redis is unavailable as a fallback.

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
→ RPC rate limit hit (Ronin: 100 req/s HTTP, 10 req/s WS).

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
| Operator tx submission | 8–10 | Ronin RPC: 100/s HTTP, nonce sequencing |
| Balance / state reads | 20 | Read-only, higher throughput |
| VRF request checks | 5 | Webhook / callback processing |
| WebSocket event fan-out | 50 | In-process, not RPC-bound |

**Library alternatives (2026)**: `p-limit` (default), `p-map` con `stopOnError:false` para batch reads, `p-queue` para pause/resume. Tabla completa → `references/concurrency-examples.md` → `bounded-parallelism-libs.md`. Full `bounded-sender.ts` in same file.

**p-limit v7.3.3 (2026)** — breaking change: requires Node.js 20+, `activeCount` now increments when tasks actually start (not when queued). New APIs:

| API | Version | CryptoDuels use case |
|---|---|---|
| `pLimit({ concurrency })` options object | v7.3.2 | Construct limiter with options — `pLimit({ concurrency: 8 })` preferred over `pLimit(8)` for readability |
| `rejectOnClear: true` | v7.3.2 | Graceful shutdown — pending operator tx submissions abort with `AbortError` instead of hanging |
| `limitFunction(fn, { concurrency })` | v6.2.0 | Per-function concurrency control — operator tx submission from any handler |
| `.map(iterable, mapperFn, { concurrency })` | v7.2.0 | Batch processing — accepts any iterable, not just arrays; concurrent option overrides global limit for this batch |
| `.map(iterable, mapperFn)` | v7.1.0 | Index parameter added to mapper: `(item, index) => ...` for batch position tracking |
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

// Concurrent override per-batch — this batch limited to 5, not global 10
const readResults = await readLimit.map(items, fetchBalance, { concurrency: 5 });
```

**Graceful shutdown pattern**:
```typescript
// v7.3.2+ — prefer options object syntax
const txLimit = pLimit({ concurrency: 8, rejectOnClear: true });
// On SIGTERM:
txLimit.clearQueue(); // pending tasks reject with AbortError → fast shutdown
```

**p-limit v7.3.3 (2026-09-18)**: fix for unhandled rejections in `limit.map()` when the iterable throws. Always await `.map()` directly to surface errors properly.

**p-limit v7.3.2 (2026-08-31)**: fix for `limitFunction` queue clearing (was not cleared on `clearQueue()` call — #109). This affects any code calling `clearQueue()` on a limiter created via `limitFunction`.

**p-limit v7.3.1 (2026-07-20)**: fix for detached `limit.map` calls — previously `limit.map()` called outside a `Promise.all()` context could lose concurrency bounds. Ensure `.map()` is awaited directly or chained on the limit instance (never stored in a variable and called later).

**Claim**: `[verified]` v7.3.3 unhandled rejection fix. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.3>
**Claim**: `[verified]` v7.3.2 `limitFunction` queue clearing fix. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.2>
**Claim**: `[verified]` v7.3.1 detached `.map()` fix. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.1>

## 7.5. Effect 4.0 STABLE — Migration Notes (rc.115 → 4.0.5)

Effect-TS 4.0.3 STABLE (latest: 4.0.5) breaks from the rc.115 line. For CryptoDuels worker:

| Change | Impact | Action |
|---|---|---|
| `Effect.race` ahora interrumpe losers | ✅ Beneficial — tasks perdedoras (RPC calls, HTTP fetches) se cancelan correctamente en shutdown drain | Ninguna — mejora automática |
| `Effect.cached` interruption = abandonment | ⚠️ Cached computation no se cancela al abortar el race — si `cached` se usa en un race, el computation perdedor corre a finish | Verificar que `Effect.cached` no se usa en hot-path races que deban cancelarse |
| `Queue.takeN` suspension behavior | ⚠️ takeN puede suspender hasta n elements — si se espera n resultados inmediatos, cambia semántica | Verificar consumers de queue que esperan cantidad exacta |
| Fix infinite atom rebuilds (late reads) | ✅ Bug fix crítico — si el worker usa Context con late dependencies, ahora no causa rebuild infinito | Aplicar bump sin riesgo |
| Fix AsyncResult.all failures | ✅ Bug fix — si se usa `AsyncResult.all`, las fallas se manejan correctamente | Aplicar bump sin riesgo |

**CryptoDuels decision**: bump a 4.0.5 STABLE. El worker no usa `Effect.cached` ni `Queue.takeN` directamente en hot-paths que requieran cancelación semántica. Las mejoras de race interruption son beneficiosas para graceful shutdown. **Riesgo mínimo**: rc→STABLE migration, pero las breaking changes verificadas son NULAS para el worker actual (no se usan las APIs con semántica cambiante).

Source: [Effect-TS changelog](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)
Source: [race interrupt fix #8607](https://github.com/Effect-TS/effect/pull/8607)
Source: [optimized Context.pick #8998 (4.0.4)](https://github.com/Effect-TS/effect/pull/8998)
Source: [fix infinite atom rebuilds #9105 (4.0.5)](https://github.com/Effect-TS/effect/pull/9105)
Source: [fix AsyncResult.all #9110 (4.0.5)](https://github.com/Effect-TS/effect/pull/9110)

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
| Long operation exceeds lock TTL | Lock renewal / extend Lua script (§8) |
| Stale lock after TTL expiry on fund ops | Fencing token (§11) |
| Fund operation (deposit/withdraw) | Pessimistic lock + fencing token (§11, §12) |
| Queue join with low contention | Optimistic lock with WATCH (§12) |
| Cancelar matchmaking on disconnect | `AbortSignal.any([wsSignal, timeoutSignal])` (§13) |
| Timeout en RPC reads sin orphan tasks | `AbortSignal.timeout(ms)` (§13, NO `Promise.race`) |
| Combinar player disconnect + worker shutdown | `AbortSignal.any([...])` (§13) |
| Mutex release sin try/finally (ES2022) | `await using _lock = await acquireUsing(mutex)` (§16) |
| Prevent operator nonce race | Serialized promise chain per operator address (§17a) |
| Duplicate WS message (network retry) | In-flight dedupe `Set<string>` (§17b) |
| Balance refresh flooding RPC on accountChanged | Debounce 300ms with `setTimeout` cancel (§17c) |
| VRF callback arrives twice | Status double-check inside player mutex (§17d) |
| Batch ops donde fallos parciales son tolerables | `Promise.allSettled` + classify ok/failed (§7) |
| Boolean hot-path WS validation (sin errores) | `z.validate(schema, data)` 35x más rápido (ver `zod-4`) |
| Upgrade Effect-TS rc→STABLE sin riesgo | Effect 4.0.5 race interruption beneficiosa, NULAS breaking changes para worker (§7.5) |

## 15. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|---|---|---|
| `SETNX key` then `EXPIRE key` (two calls) | Not atomic — crash between calls = deadlock | Use `SET key val NX EX ttl` |
| `DEL key` to release without value check | Releases another client's lock on TTL race | Use Lua check-then-delete |
| No TTL on lock | Crash = permanent deadlock | Always set `EX` / `PX` |
| Sharing one `Mutex` across all players | Serializes the entire worker globally | Use per-player `Map<string, Mutex>` |
| `Promise.all` without p-limit on RPC calls | Hits Ronin rate limit (100 req/s) | Wrap with `pLimit(8)` |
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
| Balance refresh sin debounce en `accountChanged` | Spam RPC → rate limit 100 req/s Ronin | Debounce 300ms, cancelar timer anterior (§17c) |
| VRF callback sin status re-check dentro del lock | Segunda entrega resuelve duel ya cerrado → double-spend potencial | Re-fetch status dentro del lock, verificar `=== 'awaiting_vrf'` (§17d) |
| `operator.sendTx()` sin serializar por nonce | Nonce race → un tx reverts, fondos bloqueados temporalmente | Promise chain por operator address (§17a) |
| `using` sin wrapper en async-mutex 0.5.0 | `Symbol.asyncDispose` undefined → TypeError en runtime | Usar `acquireUsing` wrapper hasta que lib lo implemente nativo (§16) |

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

## Reference material

El contenido de profundidad de este documento vive en [`references/17-cryptoduels-specific-patterns.md`](references/17-cryptoduels-specific-patterns.md): 17. CryptoDuels-Specific Patterns, 18. Reference Map, 15. Anti-Pattern: Absolute hset to Persist Read-Modify-Write (added 2026-08-29).
