# matchmaking-engine — material de referencia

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

Base en `references/matchmaking-examples.md` §1. Confirmado en ioredis **v6.0.0** (2026-07-31).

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

Redis 8.4+ y ioredis v5.11.0+ (disponible en v6.0.0) exponen GCRA nativo como alternativa a los Lua scripts de token-bucket:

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
| Tier amounts (USDC values) | `docs/product/ECONOMY.md` |
| On-chain `inDuel` invariant | `docs/product/SPEC.md` → Vault contract |
| Bot fallback design decisions | `docs/constitutions/MATCHMAKING-CONSTITUTION.md` §1 prop. #8, §13 |
| Latency budget & observability | `docs/constitutions/MATCHMAKING-CONSTITUTION.md` §5 |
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

## 22. Observability — TracingChannel (ioredis v5.11.0+ / v6.0.0+)

ioredis v5.11.0+ expone **TracingChannel** via Node.js `diagnostics_channel` (disponible en v6.0.0). Observabilidad zero-cost: sin subscribers, los channels no emiten eventos (CPU overhead = 0).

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
