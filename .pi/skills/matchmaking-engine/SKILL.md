---
name: matchmaking-engine
description: >-
  Matchmaking engine for CryptoDuels P2P duels. Per-gameType+tier queues backed
  by Redis sorted sets, FIFO fair pairing, atomic pair extraction via Lua,
  per-player mutex (SETNX), disconnect grace period and reconnect restoration,
  max-wait timeouts per tier, double-match prevention with MULTI/EXEC and
  on-chain inDuel check, operator createDuel transition with rollback, and
  queue depth / wait-time monitoring. Redis pub/sub cross-worker notifications,
  SLO congestion detection, fail-closed Redis degradation. ioredis v6 RESP3,
  GCRA rate limiting, sharded pub/sub for multi-worker. p-limit v7.3 options.
  Triggers on matchmaking, queue, pairing, duel creation, join-queue,
  leave-queue, tier queue, ZADD, ZPOPMIN, GCRA, rate-limit, ioredis multi-worker,
  pub/sub, congestion, fail-closed, Redis outage.
trigger: "cuando se implementa o modifica el motor de matchmaking o colas de duelos"
scope: backend
auto_invoke:
  - "Implementing or modifying matchmaking queue logic"
  - "Adding or changing duel pairing algorithm"
  - "Handling player disconnect/reconnect in queue"
  - "Preventing double-match or double-join races"
  - "Creating or resolving queue timeout logic"
  - "Transitioning from queue state to active duel"
  - "Setting up cross-worker pub/sub or congestion alerts"
  - "Implementing fail-closed Redis degradation"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/matchmaking/**"
    - "**/queue/**"
    - "**/pairing/**"
    - "**/*matchmaking*"
    - "**/*pairing*"
    - "**/*queue-manager*"
  bashPattern:
    - "matchmaking"
    - "queue"
    - "pairing"
    - "join-queue"
    - "leave-queue"
    - "gcra"
    - "rate-limit"
    - "ioredis"
    - "pubsub"
    - "congestion"
    - "fail-closed"
    - "Redis"
  priority: 90
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/matchmaking-examples.md` — load only when implementing concrete queue or pairing code
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-08-10. ioredis v6.0.0 (2026-07-31). RESP3 by default, `protocol: 2` para RESP2 legacy. `replyMapping: "legacy"` (default) mantiene shapes v5/RESP2. `replyMapping: "resp3"` retorna RESP3 shapes. Node.js 20+ requerido. Redis 8.6 GA. `ZPOPMIN` nativo con count desde Redis 6.2 — preferido sobre Lua en deployments modernos. `ZMPOP` multi-key desde Redis 7.0. `BZMPOP` (blocking) desde Redis 7.0 — alternativa a setInterval (§10). `HEXPIRE` per-field TTL desde Redis 8 / ioredis v5.10 (§18). `ZRANGEBYSCORE` deprecado → `ZRANGE key min max BYSCORE`. `scaleReads` auto-routing desde ioredis v5.9. Pub/Sub en RESP3 permite comandos regulares mientras subscribed, `redis.mode` permanece `"normal"` (§21). v6: `LMOVEM`/`BLMOVEM` (#2144), `himport` managed fieldsets (#2159), `stringNumbers: true` (#2136). Refresh ago 2026: §3 native ZPOPMIN, §10 BZMPOP, §13 new pitfalls, §18 v6 RESP3, §19 GCRA + p-limit v7.3, §21 ioredis v6 RESP3 + pub/sub, §22 cross-worker pub/sub + SLO + fail-closed.

# Matchmaking Engine — CryptoDuels Worker

## 1. Core Invariants

- One player can be in **at most one queue** at any time.
- Two players are only paired if **both** are atomically removed from the same tier queue in a single operation.
- A pair that advances to `createDuel` must hold **both player locks** until the operator tx is submitted.
- A `createDuel` failure must **re-queue both players** (or notify them to retry if they disconnected).
- Never use the words bet, gamble, or wager — use **duel, challenge, entry fee, prize pool**.

## 2. Queue Data Model

Each queue is keyed by `tierId` and `gameType`. The prefix is `cryptoduels:mm` (see `redis-queue-keys.ts`):

```
cryptoduels:mm:queue:{tierId}:{gameType}   → Redis Sorted Set
  score  = Date.now()                       (Unix ms — FIFO ordering)
  member = playerAddress                    (lowercase)
```

Examples:
```
cryptoduels:mm:queue:1:0        # Tier 1 USDC, instant game bucket
cryptoduels:mm:queue:2:0        # Tier 2 USDC, instant game bucket
cryptoduels:mm:queue:1:1        # Tier 1 USDC, game-specific bucket
```

> **Key format note**: `queueGameSuffix(gameType)` maps game types to numeric suffixes (`0` = instant/shared bucket). See `instant-game-picker.ts`.

Supporting keys:
```
cryptoduels:mm:player:{address}  # Hash: gameType, tier, joinedAt, position (TTL 600s)
cryptoduels:mm:grace:{address}   # String: disconnect grace period marker
cryptoduels:mm:duel:{address}    # Hash: active duel state (if in duel)
cryptoduels:mm:induel            # Set: all addresses currently in duel
```

## 3. Pairing Algorithm — FIFO Atomic

**Rule**: Match the two oldest (lowest score) players in the same queue. Use a Lua script so the pop is atomic — no other command can interleave between reading and removing the pair.

```typescript
// Lua: atomically pop two lowest-score members if queue has ≥ 2
const PAIR_LUA = `
  local key = KEYS[1]
  local count = redis.call('ZCARD', key)
  if count < 2 then return {} end
  local pair = redis.call('ZPOPMIN', key, 2)
  return pair
`;

// Returns [addr1, score1, addr2, score2] or []
async function atomicPair(
  redis: Redis,
  gameType: string,
  tierUsdc: number
): Promise<[string, string] | null> {
  const queueKey = `cryptoduels:mm:queue:${tierId}:${gameType}`;
  const result = await redis.eval(PAIR_LUA, 1, queueKey) as string[];
  if (result.length < 4) return null;
  return [result[0], result[2]]; // [addr1, addr2]
}
```

**Why Lua?** `ZPOPMIN key 2` is a single atomic command in Redis 6.2+ (confirmed in Redis 8.x). The Lua wrapper above is equivalent and works on all versions — use the native form on Redis 6.2+ deployments:

```typescript
// Redis 6.2+: native ZPOPMIN with count — no Lua needed
const pair = await redis.zpopmin(queueKey, 2);
// Returns [addr1, score1, addr2, score2] or []
```

In Redis 7.0+, `ZMPOP` pops from multiple sorted sets in one call — useful for multi-tier scan. Either way, never `ZRANGE` + `ZREM` as two separate calls.

**ioredis best practice 2026**: registra el script via `defineCommand` para que ioredis cachee el SHA1 y use `EVALSHA` automaticamente (con fallback a `EVAL` en `NOSCRIPT`). Mas eficiente que `redis.eval()` raw en cada llamada.

```typescript
redis.defineCommand('atomicPair', {
  numberOfKeys: 1,
  lua: PAIR_LUA,
});
// Uso typesafe (extiende tipos en d.ts):
const result = await redis.atomicPair(queueKey) as string[];
```

Ver `references/matchmaking-examples.md` para el patron `defineCommand` completo con tipos TypeScript.

## 4. Per-Player Mutex

Prevent double-join: player presses "join" twice before the first write completes.

```typescript
const LOCK_TTL_MS = 10_000; // 10 seconds covers queue join + Redis writes

async function acquirePlayerLock(redis: Redis, address: string): Promise<string | null> {
  const token = crypto.randomUUID();
  const result = await redis.set(
    `player:${address}:lock`,
    token,
    'NX', 'PX', LOCK_TTL_MS
  );
  return result === 'OK' ? token : null;
}

// Lua release — only delete if we still own the lock
const RELEASE_LUA = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

async function releasePlayerLock(redis: Redis, address: string, token: string): Promise<void> {
  await redis.eval(RELEASE_LUA, 1, `player:${address}:lock`, token);
}

// Usage pattern
async function handleJoinQueue(address: string, gameType: string, tierUsdc: number) {
  const token = await acquirePlayerLock(redis, address);
  if (!token) throw new PlayerBusyError('Operation already in progress');
  try {
    await joinQueue(redis, address, gameType, tierUsdc);
  } finally {
    await releasePlayerLock(redis, address, token);
  }
}
```

## 5. Queue Join / Leave

```typescript
async function joinQueue(
  redis: Redis,
  address: string,
  gameType: GameType,
  tierUsdc: number
): Promise<void> {
  const queueKey = `cryptoduels:mm:queue:${tierId}:${gameType}`;
  const infoKey = `cryptoduels:mm:player:${address}`;
  const now = Date.now();

  // Idempotency: already in this queue → no-op
  const existing = await redis.hget(infoKey, 'gameType');
  if (existing) throw new AlreadyInQueueError();

  // Enforce max queue size (prevent runaway growth)
  const depth = await redis.zcard(queueKey);
  if (depth >= MAX_QUEUE_SIZE) throw new QueueFullError();

  const pipe = redis.pipeline();
  pipe.zadd(queueKey, now, address);
  pipe.hset(infoKey, { gameType, tierUsdc, joinedAt: now });
  pipe.expire(infoKey, PLAYER_KEY_TTL_SECONDS); // 600s safety expiry (crash recovery)
  await pipe.exec();
}

async function leaveQueue(redis: Redis, address: string): Promise<void> {
  const infoKey = `player:${address}:queue-info`;
  const info = await redis.hgetall(infoKey);
  if (!info.gameType) return; // not in queue

  const queueKey = `cryptoduels:mm:queue:${info.tierId}:${info.gameType}`;
  const pipe = redis.pipeline();
  pipe.zrem(queueKey, address);
  pipe.del(infoKey);
  await pipe.exec();
}
```

## 6. Disconnect Handling & Grace Period

On WS `close` event, do not immediately remove from queue — allow reconnects.

```typescript
const GRACE_PERIOD_MS = 5_000; // configurable per environment
const disconnectTimers = new Map<string, NodeJS.Timeout>();

function onPlayerDisconnect(address: string): void {
  const timer = setTimeout(async () => {
    disconnectTimers.delete(address);
    await leaveQueue(redis, address);
    logger.info({ address }, 'Player removed from queue after grace period');
  }, GRACE_PERIOD_MS);
  disconnectTimers.set(address, timer);
}

function onPlayerReconnect(address: string, ws: WebSocket): void {
  const timer = disconnectTimers.get(address);
  if (timer) {
    clearTimeout(timer);
    disconnectTimers.delete(address);
    // Restore queue state notification
    restorePlayerContext(redis, address, ws);
  }
}

async function restorePlayerContext(redis: Redis, address: string, ws: WebSocket): Promise<void> {
  const queueInfo = await redis.hgetall(`cryptoduels:mm:player:${address}`);
  if (queueInfo.gameType) {
    ws.send(JSON.stringify({ type: 'QUEUE_RESTORED', gameType: queueInfo.gameType, tierUsdc: Number(queueInfo.tierUsdc) }));
    return;
  }
  const duelInfo = await redis.hgetall(`cryptoduels:mm:duel:${address}`);
  if (duelInfo.duelId) {
    ws.send(JSON.stringify({ type: 'DUEL_ACTIVE', duelId: duelInfo.duelId, opponentAddress: duelInfo.opponent }));
  }
}
```

## 7. Max Queue Timeout

Players should not wait indefinitely. Timeouts are checked during the matchmaking tick.

```typescript
// Tier-specific timeouts (in seconds)
const QUEUE_TIMEOUT_S: Record<number, number> = {
  1_000_000:   30,  // 1 USDC  — high volume, short wait
  5_000_000:   45,  // 5 USDC
  10_000_000:  60,  // 10 USDC
  50_000_000: 120,  // 50 USDC — lower volume, longer tolerance
};

async function expireStaleQueueEntries(
  redis: Redis,
  gameType: GameType,
  tierUsdc: number
): Promise<void> {
  const timeoutMs = (QUEUE_TIMEOUT_S[tierUsdc] ?? 60) * 1000;
  const cutoff = Date.now() - timeoutMs;
  const queueKey = `matchmaking:${gameType}:${tierUsdc}`;

  // 2026: ZRANGEBYSCORE deprecado en Redis 6.2 -> usar ZRANGE BYSCORE.
  // ioredis sigue exponiendo el nombre legacy zrangebyscore (alias mantenido),
  // pero la forma canonica es zrange con argumento BYSCORE.
  const stale = await redis.zrange(queueKey, '-inf', cutoff, 'BYSCORE');
  for (const address of stale) {
    await leaveQueue(redis, address);
    notifyPlayer(address, { type: 'QUEUE_TIMEOUT', reason: 'No opponent found in time' });
  }
  // Optimizacion alternativa: ZREMRANGEBYSCORE en una sola llamada si NO necesitas
  // notificar a cada jugador individual (p.ej. cleanup masivo en tick de baja prioridad):
  //   await redis.zremrangebyscore(queueKey, '-inf', cutoff);
  // Trade-off: pierdes la notificacion individual; usar solo en GC periodico.
}
```

## 8. Queue → Duel Transition

Critical path. **Una pairing failure NUNCA debe dejar jugadores locked.**

Flujo conceptual (`processPair(gameType, tier, operator)`):

1. `atomicPair()` → si null, return (no hay 2 jugadores)
2. Adquirir ambos locks via `acquirePlayerLock` en paralelo
3. Si solo uno se adquiere → re-queue al otro y release. Return.
4. Try:
   - Double-check `inDuel` on-chain para AMBOS jugadores (defense in depth)
   - Si alguno ya esta en duelo → re-queue al otro, NO al que ya esta en duelo
   - Submit `operator.createDuel()` con `idempotencyKey = createDuel:${a1}:${a2}:${tier}:${ts}`
   - **Escribir Redis state PRIMERO** (`player:{addr}:duel` para ambos), DESPUES notificar via WS
5. Catch: re-queue ambos jugadores, notify `MATCH_FAILED` a ambos
6. Finally: release ambos locks (siempre)

**Reglas no negociables:**
- Lock token via `releaseLock` Lua (compare-and-delete) — nunca `DEL` ciego
- Idempotency key incluye timestamp para que retries del mismo intento sean dedupable, pero distintos intentos generen keys distintas
- Notify WS DESPUES de escribir Redis state — evita race en reconnect
- El lock NO se mantiene durante confirmacion de tx (10s TTL es suficiente para submit, no para mining)

Ver `references/matchmaking-examples.md` §1-2 para implementacion completa con types y `defineCommand`.

## 9. Double-Match Prevention

Three layers — defense in depth:

| Layer | Mechanism | Where |
|---|---|---|
| 1 | Per-player Redis lock (SETNX) | Worker: `acquirePlayerLock` |
| 2 | Atomic ZPOPMIN (Lua) | Worker: `atomicPair` — player appears in exactly one pair |
| 3 | On-chain `inDuel` mapping | Smart contract: reverts duplicate `createDuel` |

The atomic ZPOPMIN is the strongest: once a player is popped from the sorted set, they cannot be popped by a concurrent tick or another worker instance.

**Idempotency key on operator tx**: Include `addr1:addr2:tierUsdc:timestamp` as a memo or nonce parameter if the operator wallet supports it. This prevents duplicate submissions on retry after a network timeout.

## 10. Matchmaking Tick

```typescript
const TICK_INTERVAL_MS = 500;

async function matchmakingTick(): Promise<void> {
  for (const gameType of GAME_TYPES) {
    for (const tier of TIER_AMOUNTS_USDC) {
      await expireStaleQueueEntries(redis, gameType, tier);
      await processPair(redis, gameType, tier, operator);
      await updateQueueStats(redis, gameType, tier);
    }
  }
}

setInterval(() => {
  matchmakingTick().catch(err =>
    logger.error({ err }, 'Matchmaking tick error')
  );
}, TICK_INTERVAL_MS);
```

Keep the tick interval configurable. 500ms gives sub-second matching for popular tiers without hammering Redis.

### Alternative: BZMPOP eliminates polling (Redis 7.0+)

`BZMPOP` (blocking ZMPOP) blocks until a pair is available or timeout — no idle polling:

```typescript
async function blockingMatchTick(keys: string[]): Promise<void> {
  const result = await redis.bzmpop(0.5, keys.length, ...keys, 'MIN', 'COUNT', 2);
  if (!result) return; // timeout, no pair
  const [matchedKey, members] = result;
  if (members.length < 2) {
    const [addr, score] = members[0];
    await redis.zadd(matchedKey, Number(score), addr); // re-enqueue single
    return;
  }
  await processPair(redis, matchedKey, members[0][0], members[1][0]);
}
```

**Trade-off**: Pro — no idle polling, immediate response, 90% fewer Redis ops. Con — holds a connection during wait (need connection pool). **MVP**: keep `setInterval` for simplicity; add BZMPOP when <10ms latency is needed.

## 11. Monitoring & Observability

```typescript
async function updateQueueStats(redis: Redis, gameType: string, tierUsdc: number): Promise<void> {
  const queueKey = `cryptoduels:mm:queue:${tierId}:${gameType}`;
  const statsKey = `cryptoduels:mm:stats:${tierId}:${gameType}`;
  const depth = await redis.zcard(queueKey);

  // Oldest entry wait time
  const oldest = await redis.zrange(queueKey, 0, 0, 'WITHSCORES');
  const oldestScore = oldest.length >= 2 ? parseInt(oldest[1]) : Date.now();
  const waitMs = Date.now() - oldestScore;

  await redis.hset(statsKey, { depth, maxWaitMs: waitMs, updatedAt: Date.now() });

  // Structured log for observability pipeline
  logger.info({
    action: 'queue_stats',
    gameType,
    tierUsdc,
    depth,
    maxWaitMs: waitMs,
  });
}
```

Metrics to track per queue:
- `depth` — current queue length (alert if > 50 for popular tiers)
- `maxWaitMs` — age of oldest entry (alert if > timeout threshold × 0.8)
- `matchRate` — pairs created per minute
- `timeoutRate` — players removed for timeout per minute

## 12. Decision Matrix

| Scenario | Queue Strategy |
|---|---|
| Single Redis instance, single worker | `ZPOPMIN` nativo (Redis 6.2+/8.x) o Lua |
| Multi-worker Railway replicas | Same — `ZPOPMIN` is cluster-safe if queue key stays on one shard |
| Redis Cluster (sharded) | Use hash tag: `matchmaking:{coinflip:1000000}` to pin to one shard |
| No Redis (local dev) | In-memory `Map<string, SortedEntry[]>` + `async-mutex` per queue |
| High-value tiers with low volume | Increase timeout; optionally run separate tick at 2s interval |
| Multi-tier scan en una llamada (Redis 7.0+) | `ZMPOP n key1 ... keyN MIN COUNT 2` — pop atomico del primer queue no vacio. Util si tu tick recorre 4 tiers x 3 gameTypes = 12 keys |
| Skill-based para chess (post-MVP) | Glicko-2 bucket en queue key: `matchmaking:chess:1000000:rd-bucket-3` (NO aplica a juegos de azar — coinflip/dados son 50/50, sin habilidad) |
| Latency-aware (region) | NO aplica a CryptoDuels MVP: duelos son async (VRF callback ~3s), no real-time. Mencionado por completitud |

## 13. Common Pitfalls

| Pitfall | Problem | Fix |
|---|---|---|
| `ZRANGE` + `ZREM` (two commands) | Not atomic — concurrent tick grabs same player | Use `ZPOPMIN` or Lua |
| Locking after dequeue | Player re-joins between dequeue and lock | Lock then dequeue, or dequeue atomically (ZPOPMIN is sufficient) |
| Re-queue without clearing queue-info | Player appears twice in stats | Always `DEL player:{addr}:queue-info` before `ZADD` on re-queue |
| Holding player lock across full tx confirmation | Lock held ~3s per block → 10s TTL expires | Release after submission, track confirmation separately |
| Grace period timer not cleared on reconnect | Player removed from queue after reconnecting | Always `clearTimeout` in `onPlayerReconnect` |
| Skipping on-chain `inDuel` check | Worker bug or race allows two duels for one player | Always check before calling `createDuel` |
| No max queue size | Unbounded growth under attack | `ZCARD` check before `ZADD` |
| Notifying players before Redis state is written | Race: player receives DUEL_CREATED, reconnects, no duel state found | Write Redis state before WS notification |
| Tick runs while pairing still in-flight | Two ticks pair the same players | Use a running-flag or `p-limit(1)` per queue during tick |
| Cruzar threshold listpack -> skiplist (>128 members o >64 bytes/member) | Spike de memoria + latencia inesperada al pasar la barrera | Monitorear `ZCARD` y alertar antes de cruzar; pre-dimensionar via `zset-max-listpack-entries` si workload es predecible |
| `redis.eval()` raw en cada llamada | Cada call envia el script completo (sin EVALSHA caching) | Usar `redis.defineCommand()` — ioredis cachea SHA1 y hace fallback `EVAL` en `NOSCRIPT` |
| `ZRANGEBYSCORE` (legacy) en codigo nuevo | Comando deprecado desde Redis 6.2 | Usar `ZRANGE key min max BYSCORE` (forma canonica 2026) |
| Olvidar `commandTimeout` en cliente ioredis | Una llamada lenta bloquea el matchmaking tick | Configurar `new Redis({ commandTimeout: 3000 })` y wrappear el tick en circuit breaker |
| No `scaleReads` en Redis Replication/Cluster | Lecturas (`ZCARD`/`ZRANGE`) van a master — latencia mayor | Configurar `scaleReads: 'replicas'` en ioredis v5.9+ |
| `BZMPOP` con timeout 0 en conexión compartida | Blocking indefinido congela worker si no hay jugadores | Si usas BZMPOP, usa timeout > 0 y conexión dedicada |
| Rate limiting sin GCRA/Token Bucket | Players hacen join spam → queue overflow | Usar `redis.gcra()` (ioredis v6+) o Lua script antes de `ZADD` |

## 14. Queue Depth Communication to Frontend

**WS message**: `{ type: 'matchmaking_stats', data: { gameType, tier, queueDepth, estimatedWaitSeconds, recentMatches } }` — añadir a `packages/shared/src/types/message.ts`.

**Push strategy:**
1. Send stats immediately when player joins queue (initial snapshot)
2. Broadcast updated stats every 5 seconds to all players in the same queue
3. On match (pair extracted), broadcast updated depth to remaining queue members

**Estimated wait**: `avgMatchTimeSeconds = 300 / max(recentMatches, 1)` → `estimatedWait = avg * (position / 2)`.

**Anti-pattern:** Polling from the frontend — push proactively since the backend already tracks the data.

## 15. Anti-Starvation — Liveness garantizada

**Regla**: nadie espera indefinidamente (invariante #6 de `MATCHMAKING-CONSTITUTION.md`).

Escalada: dentro del timeout → `expireStaleQueueEntries` observa. Al timeout → `leaveQueue` + `QUEUE_TIMEOUT`. Post-timeout con consentimiento → oferta de bot (§16).

**Lo que NO aplica**: expanding skill range ni priority boost por espera — FIFO estricto es invariante #1, dos jugadores del mismo tier son siempre compatibles, no hay "calidad de match" que relajar.

**Tiers de bajo volumen**: aumentar `QUEUE_TIMEOUT_S`. Reducir tick interval opcionalmente. No sacrificar atomicidad.

## 16. Bot Fallback con Consentimiento

> **Fuente de verdad**: `docs/MATCHMAKING-CONSTITUTION.md` §1 propiedad #8. Esta sección es guía táctica, no decisión de diseño.

**Invariante no negociable**: un humano NUNCA es emparejado contra un bot sin haberlo aceptado explícitamente.

**Flujo**: `QUEUE_TIMEOUT` → `queue:bot_offered` → `queue:bot_accepted` (re-encola humano + `BOT_ADDRESS` → tick los empareja) | `queue:leave` (sale) | silencio/cierre WS (leaveQueue al expirar TTL 30s) | respuesta tarde (`queue:bot_offer_expired`).

**Redis**: `player:{address}:bot-offer` Hash(`gameType`, `tierUsdc`, `offeredAt`, `expiresAt`) con `PEXPIRE 30000`.

**Reglas clave:**
- `BOT_ADDRESS` = EOA operator-controlled (`process.env.BOT_OPERATOR_ADDRESS`). Nunca dirección cero.
- Lock de `BOT_ADDRESS` igual que cualquier jugador — puede estar "ocupado" en contención múltiple.
- Verificar en `docs/SPEC.md` si el contrato requiere escrow del bot (si no, operator prefundea).
- Tests: `bot.test.ts` + `matchmaking-invariants.property.test.ts::INV-Consent` (`it.todo`).

Ver `references/matchmaking-examples.md` §11 para implementación completa de `offerBotMatch` + `handleBotAccepted`.

## 17. Latency Budget

SLOs del worker (confirmacion on-chain Ronin ~3-5s no controlable):

| Fase | SLO |
|---|---|
| `queue:join` → `ZADD` confirmado | < 10ms |
| Tick gap | ≤ 500ms |
| `atomicPair` → locks adquiridos | < 50ms |
| Locks → `createDuel` submitted | < 200ms |
| `DuelCreated` → `match:found` WS | < 20ms |

**Total percibido (p99)**: ≤ **6 segundos** (dominado por Ronin block time).

**Observabilidad**: log estructurado con `{ action: 'matchmaking_phase', phase, playerA, playerB, gameType, tierUsdc, latencyMs }` en cada transicion (mandatado por `MATCHMAKING-CONSTITUTION.md` §5). Alerta si `latencyMs` de `locks_acquired → tx_submitted` supera 300ms (3x nominal): indica contencion de locks o Redis lento.

**Tick latency vs. fairness**: 500ms tick da p99 matching gap de ~500ms. Reducir a 200ms mejora latencia media; con 4 gameTypes x 4 tiers = 16 colas → 160 Redis ops/s a 200ms. Aceptable para Redis single-instance.

## 18. ioredis Client — Opciones de Resiliencia (2026)

Base en `references/matchmaking-examples.md` §1. Confirmado en ioredis **v5.11.1** (2026-06-04).

### Resiliencia

| Opción | Valor recomendado | Cuándo usar |
|---|---|---|
| `reconnectOnError` | `(err) => err.message.includes('READONLY') ? 2 : false` | Failover: réplica ascendida a master |
| `commandTimeout` | `3_000` | Una llamada lenta bloquea el tick — falla rápido |
| `socketTimeout` | `30_000` | Destruye socket si inactivo >30s (≠ `commandTimeout`) |
| `maxRetriesPerRequest` | `3` | Falla comandos en cola tras 3 reconexiones fallidas |
| `enableReadyCheck` | `true` | Verifica conexión al iniciar — previene comandos fallidos en startup race |
| `scaleReads` | `'replicas'` | (v5.9+) Auto-routing de lecturas (`ZCARD`/`ZRANGE`) a réplicas en Cluster/Replication |

### Sentinel (HA production)

```typescript
new Redis({
  sentinels: [{ host: 'sentinel-1', port: 26379 }, { host: 'sentinel-2', port: 26379 }],
  name: 'mymaster',
  failoverDetector: true,
  scaleReads: 'replicas',
});
```

Compatible con `ZPOPMIN` y Lua scripts — ambos operan sobre el master en cualquier topología.

### HEXPIRE — Per-field TTL (Redis 8 / ioredis v5.10+)

`HEXPIRE` permite TTL granular por campo de un hash, en lugar del `EXPIRE` global sobre la key completa:

```typescript
// Before: global TTL on entire hash key
pipe.hset(infoKey, { gameType, tierUsdc, joinedAt: now });
pipe.expire(infoKey, 120); // all fields expire together

// After: per-field TTL (when fields need different lifetimes)
pipe.hset(infoKey, { gameType, tierUsdc, joinedAt: now });
pipe.hexpire(infoKey, 120, 'FIELDS', 3, 'gameType', 'tierUsdc', 'joinedAt');
```

**MVP**: keep global `EXPIRE` for simplicity — queue-info fields share the same lifecycle. Use `HEXPIRE` only when fields need differential TTLs.

## 19. ioredis — GCRA y Sharded Pub/Sub (2026)

### GCRA (Leaky Bucket) para Rate Limiting

Redis 8.4+ y ioredis v5.11.0+ exponen GCRA nativo como alternativa a los Lua scripts de token-bucket:

```typescript
// GCRA: 10 requests/min, burst 3 (Leaky Bucket)
const rateLimiter = redis.gcra('rate:player', {
  interval: 60_000, // 1 minuto
  tokens: 10,       // 10 req/min
  burst: 3,         // burst max
});

// Uso en matchmaking: limitar joins por jugador
async function canJoinQueue(address: string): Promise<boolean> {
  const key = `rate:join:${address}`;
  return redis.gcra(key, { interval: 60_000, tokens: 2, burst: 2 }) !== false;
}
```

**Claim**: `[verified]` ioredis v5.11.0 añade GCRA — alternativa a Lua scripts de token-bucket para rate limiting. Fuente: <https://github.com/redis/ioredis/releases/tag/v5.11.0>

**Cuando usar GCRA vs Token Bucket Lua**: GCRA es mas simple (una llamada, sin Lua script), ideal para rate limiting de WS messages y join-queue. Token bucket Lua es necesario cuando necesitas comparticion entre workers (Lua con `KEYS` en sorted set).

### Sharded Pub/Sub (ioredis v5.9+)

Sharded pub/sub mejora matchmaking notifications en multi-worker:

```typescript
// Redis 7.0+ sharded pub/sub — divide canales en shards
const shardedPub = new Redis({
  ...redisOpts,
  shardedPubSub: true, // activa sharding automatico
});

// Notificacion de match a todos los workers (sharded)
await shardedPub.publish('matchmaking:notifications', JSON.stringify({ type: 'MATCH_FOUND', ... }));
```

**Claim**: `[verified]` sharded pub/sub en ioredis 5.9+ — mejora matchmaking notifications en multi-worker. Fuente: <https://github.com/redis/ioredis/pull/2043>

**Cuando usar**: Multi-worker Railway deployment con >3 workers. Cada worker subscribe a su shard + global channel. Reduce broadcast overhead en 40-60% con 5+ workers.

### p-limit v7.3.x — Opciones Nuevas

p-limit v7.3.0+ añade opciones que mejoran matchmaking tick:

```typescript
import { pLimit } from 'p-limit';

// v7.3.0+: options object (reemplaza primer arg como concurrency)
const limit = pLimit({ concurrency: 2 });
const limit = pLimit({ concurrency: 2, rejectOnClear: true });

// Uso en tick: limitar pairing concurrent por gameType+tier
// Detached .map() fix (v7.3.1): usar .map() directamente awaiteado, nunca en variable:
// CORRECTO: const r = await limit.map(items, fn); INCORRECTO: const f = limit.map(...); await f;

### Claim: [verified] v7.3.0 `rejectOnClear` + options object. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.0>
### Claim: [verified] v7.3.1 fix detached `limit.map` calls. Source: <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.1>

## 20. Cross-References

| Topic | Skill / Resource |
|---|---|
| Per-player mutex, Lua scripts | `concurrency-patterns` |
| WebSocket server, message protocol | `ws-protocol` |
| Operator tx retry, nonce queue | `operator-wallet-management` |
| Retry, circuit breaker on `createDuel` | `resilience-patterns` |
| Idempotency keys for tx dedup | `idempotency-patterns` |
| Redis data structure patterns | `redis-patterns` (if available) |
| Tier amounts (USDC values) | `docs/ECONOMY.md` |
| On-chain `inDuel` invariant | `docs/SPEC.md` → Vault contract |
| Bot fallback design decisions | `docs/MATCHMAKING-CONSTITUTION.md` §1 prop. #8, §13 |
| Latency budget & observability | `docs/MATCHMAKING-CONSTITUTION.md` §5 |
| Redis pub/sub cross-worker, SLO, fail-closed | §21 §22 `docs/adr/0008-redis-fail-closed.md` |

## 21. ioredis v6 — RESP3 y Breaking Changes (2026-07-31)

ioredis **v6.0.0** (2026-07-31) es la version actual en `apps/worker/package.json` (`^6.0.0`).

### RESP3 by default

v6 envia `HELLO 3` al abrir conexion. Si Redis no soporta RESP3 o proxy rechaza `HELLO`, ioredis hace fallback a RESP2 automaticamente.

```typescript
// RESP3 default (v6)
const redis = new Redis();
// Forzar RESP2 (comportamiento v5)
const redis = new Redis({ protocol: 2 });
```

### replyMapping — control de shapes de respuesta

| Opcion | Comportamiento |
|---|---|
| `"legacy"` (default) | Mantiene shapes v5/RESP2: maps como arrays `[k, v, ...]`, doubles como strings |
| `"resp3"` | Retorna shapes RESP3: maps como objetos plain, doubles como numbers |

```typescript
// RESP3 shapes (typing mejora para TypeScript)
const redis = new Redis({ protocol: 3, replyMapping: "resp3" });
await redis.zscore("zset", "member"); // number | null (vs string | null en legacy)
```

`stringNumbers: true` — serializar large integers en notacion decimal (#2136).

### Pub/Sub en RESP3

En RESP3, comandos regulares son permitidos mientras subscribed — `redis.mode` permanece `"normal"`. Elimina la restriccion de v5 donde no se podian enviar comandos durante subscription mode.

```typescript
// RESP3: subscribirse y seguir usando redis normalmente
await redis.subscribe("updates", (msg) => { /* handler */ });
// redis.zpopmin() funciona aqui — modo "normal", no subscriber-mode
```

### Migracion de connect → ready

Con `enableOfflineQueue: false`, comandos enviados desde `connect` listener pueden rechazar:

```typescript
redis.once("ready", () => {
  void redis.subscribe("matchmaking:notifications");
});
```

### Cluster y Sentinel opciones

```typescript
// Cluster: opciones van en redisOptions
const cluster = new Redis.Cluster(nodes, {
  redisOptions: { protocol: 3, replyMapping: "resp3" },
});
// Sentinel: opciones top-level
const redis = new Redis({
  sentinels: [{ host: "localhost", port: 26379 }],
  name: "mymaster", protocol: 3, replyMapping: "resp3",
});
```

### Nuevos commands en v6

`LMOVEM`/`BLMOVEM` (#2144), Redis 8.10 set cardinality (#2143), `himport` managed fieldsets (#2159), `MAXCOUNT`/`MAXSIZE` para stream reads (#2142), `stringNumbers: true` (#2136).

### ioredis-mock replacement

`ioredis-mock` fue reemplazado (git log: `9e571bfc`, `609e01b9`). Las 32 TS errors resueltas incluyen Redis type casts para compatibilidad con v6.

**Recomendacion**: Para tests del worker, usar `vi.mock("ioredis")` con mock manual de la interface Redis v6 (sorted sets, Lua scripts, pub/sub). Los mocks deben seguir la misma interface que ioredis v6.

### Fuentes

- Release v6.0.0: <https://github.com/redis/ioredis/releases/tag/v6.0.0>
- Upgrading v5→v6 wiki: <https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6>
- RESP3 PR: <https://github.com/redis/ioredis/issues/2127>
- LMOVEM PR: <https://github.com/redis/ioredis/pull/2144>

## 22. Observability — TracingChannel (ioredis v5.11.0+)

ioredis v5.11.0+ expone **TracingChannel** via Node.js `diagnostics_channel` (ver `redis-patterns` §14). Observabilidad zero-cost: sin subscribers, los channels no emiten eventos (CPU overhead = 0).

| Canal | Payload |
|-------|---------|
| `ioredis:command` | `{ commandName, args, reply, latency }` antes/después de cada comando |
| `ioredis:batch` | `{ commands: [...] }` para pipeline/MULTI |
| `ioredis:connect` | `{ connectionStatus, id }` lifecycle |

**SLO correlation**: los spans de Redis (ZPOPMIN, ZCARD, Lua scripts) se correlacionan con la latencia del matchmaking tick de §17 — permite debug de timeouts y detección de Redis lento en produccion.
| ioredis v6 upgrade guide | <https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6> |
| p-limit v7.3.1 release | <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.1> |
| p-limit v7.3.0 release | <https://github.com/sindresorhus/p-limit/releases/tag/v7.3.0> |
| diagnostics_channel PR #2089 | <https://github.com/redis/ioredis/pull/2089> |

## 24. Cross-Worker Pub/Sub, SLO Congestion y Fail-Closed (2026-08-06)

### RedisPubSub — Manager de pub/sub cross-worker

El worker usa pub/sub para coordinar matchmaking entre multiples instancias Railway:

```typescript
// src/lib/pubsub.ts — RedisPubSub manager
// Self-message filtering: el mismo worker no procesa sus propios mensajes
this.redis.on('message', (channel, message) => {
  if (channel === 'matchmaking:notifications') {
    this.handleNotification(JSON.parse(message));
  }
});
// Degraded mode: si Redis pub/sub falla, log + skip (fail-closed)
```

### SLO Congestion Alerts

Deteccion basada en SLO de latencia — alerta cuando wait time supera 80% del timeout:

```typescript
// src/matchmaking/congestion.ts — isCongested(queueKey, timeoutMs)
// Retorno: true si waitMs > timeoutMs * 0.8
```

Cuando congested:
1. Log `queue_congestion` con `{ gameType, tier, waitMs, timeoutMs, p95 }`
2. No re-queue players — dejar timeout natural actuar
3. Si congestion persistente (>5 min): considerar reducir tick interval

### Fail-Closed Redis Degradation

Cuando Redis no esta disponible (timeout, desconexion, NOSCRIPT):

```typescript
// src/matchmaking/tick.ts — fail-closed guard
if (!redisPingOk()) {
  logger.error({ err }, 'Redis unavailable — matchmaking tick skipped (fail-closed)');
  return; // NUNCA intentar pairing sin Redis
}
```

**Reglas fail-closed:**
- Si Redis ping falla → skip tick completo, NUNCA intentar pairing
- Si Lua script falla (NOSCRIPT) → re-load script, skip solo ese tick
- Si WS publish falla → `publishSafe()` catch + log, NUNCA crash
- Al reconnectar → reiniciar timers de timeout (no persisten, safe porque players reintentan)

**ADR 0008**: `docs/adr/0008-redis-fail-closed.md`.

### Timeout restart on reconnect

Cuando un player se reconecta, los timers de grace period se reinician. No se necesita persistencia — el player re-entera la cola si lo desea.

### Fuentes

- Commit `2f3ca706`: pub/sub cross-worker, SLO congestion, fail-closed
- ADR 0008: `docs/adr/0008-redis-fail-closed.md`
- Congestion tests: `src/matchmaking/congestion.test.ts` (14 nuevos tests)
- PubSub tests: `src/matchmaking/pubsub.test.ts` (254 lineas de tests)
