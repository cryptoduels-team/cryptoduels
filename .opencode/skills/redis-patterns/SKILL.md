---
name: redis-patterns
description: >-
  Redis data structure patterns for CryptoDuels worker. Unified Redis
  reference — data structures (strings, hashes, sets, sorted sets, streams),
  pub/sub for multi-instance workers, sorted sets for leaderboards,
  pipelining and batch operations, connection management with ioredis,
  key naming conventions, TTL strategies, memory management, rate limiting
  (sliding window log + token bucket Lua scripts, penalty escalation),
  and cross-reference map to Redis usage in other skills.
  Triggers on Redis, ioredis, sorted set, pub/sub, pipeline, ZADD,
  ZRANGE, leaderboard, streams, hash, key naming, memory, eviction,
  rate limit, sliding window, token bucket, rate limiting, Lua script.
trigger: "cuando se trabaja con Redis como data store del worker"
scope: backend
auto_invoke:
  - "Working with Redis data structures"
  - "Building leaderboards with sorted sets"
  - "Implementing pub/sub for multi-instance workers"
  - "Optimizing Redis operations with pipelining"
  - "Implementing Redis rate limiting"
  - "Building sliding window or token bucket rate limiters"
  - "Adding penalty escalation for rate limit abuse"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*redis*"
    - "**/*leaderboard*"
    - "**/*ranking*"
    - "**/*pubsub*"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/redis-examples.md` — load only when needing concrete ioredis pipeline, sorted set, or pub/sub code examples
> - `references/rate-limiting.md` — load only when implementing or debugging rate limiting (Lua scripts, algorithm comparison, penalty escalation)
> - `references/streams-cluster.md` — load only when (a) implementando consumer groups en Streams, o (b) preparando migracion a Redis Cluster
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-08-25. ioredis v6.0.0 (2026-07-31) — latest estable, sin versiones post-v6.0.0 (https://registry.npmjs.org/ioredis/latest, https://github.com/redis/ioredis/releases). Redis server latest: 8.10.1 (2026-08-17, https://github.com/redis/redis/releases/tag/8.10.1) — 10+ CVEs de seguridad (ver §10b). ioredis v6 breaking changes (ya documentados abajo): subscribe desde `ready` no `connect` (breaking), `blockingTimeout` option, `TracingChannel` support, `INCRX`/`MSETEX`/`XNACK`/`LMOVEM`/`BLMOVEM`/`himport`/`MAXCOUNT`/`MAXSIZE` commands, `ZInter`/`ZUnion` COUNT option, `VECTOR SETS` (VADD/VRANGE/VSCORE, https://github.com/redis/ioredis/pull/2116). RESP3 by default, `replyMapping:"legacy"` mantiene v5 shapes. Railway 7.x usa RESP2 por defecto — `protocol: 2` fuerza RESP2, `protocol: 3, replyMapping: "resp3"` activa RESP3. Redis 8.6 GA (feb 2026): >5x throughput vs 7.2, hashes -16.7% / sorted sets -30.5% memoria, **stream idempotency** (XADD dedupe IDs), LFM eviction policy, hot key detection, TLS cert auth. Redis 8.4: `XREADGROUP CLAIM` (claim+read atomico), `DELEX`/`MSETEX` strings. Redis 8.2: `XDELEX`/`XACKDEL`, `CLUSTER SLOT-STATS`. **Redis 8.0**: `HGETEX`/`HSETEX`/`HGETDEL` (field-level TTL en hashes), `ZMPOP`/`BZMPOP` (atomic pop from multiple sorted sets). **Redis 8.8**: compact hashes (encoding nuevo para hashes con schema compartido, reduce memoria al almacenar field names una sola vez — aplica a `cryptoduels:session:{addr}`, `cryptoduels:saga:{duelId}`, y todas las hashes del worker). Cluster mode (post-MVP): `shardedSubscribers: true` + `ssubscribe`/`spublish` escalan pub/sub mejor que clasico (fan-out global). **node-redis vs ioredis (2026)**: node-redis es la recomendación oficial para proyectos nuevos; ioredis sigue siendo la eleccion correcta para CryptoDuels (Cluster/Sentinel/Streams completo, BullMQ-compatible, maintenance score 100/100 — no hay valor en migrar). **ioredis-mock**: deprecated, sin mantenimiento desde 2023; usar testcontainers (integration) + vi.mock('ioredis') (unit). Source: https://github.com/SamVerschueren/ioredis-mock. Redis 8 series incluye fixes de RCE — mantener version actualizada y verificar siempre post-deploy (especialmente Railway 8.10.1). Release notes: https://redis.io/docs/latest/operate/oss_and_stack/stack-with-enterprise/release-notes/

> **ioredis v6.0.0 breaking changes (ya aplicados en package.json `^6.0.0`):** RESP3 by default — Railway 7.x usa RESP2, por lo que `replyMapping: "legacy"` mantiene v5 reply shapes sin cambios. Si algun dia subimos a Redis 8+ en Railway, cambiar a `protocol: 3, replyMapping: "resp3"` para RESP3 nativo con types tipados. New commands en v6: `LMOVEM`/`BLMOVEM`, `himport`, `MAXCOUNT`/`MAXSIZE` para streams, set cardinality commands. **`stringNumbers: true`** serializa large integers en notación decimal — útil para `zscore` con BigInt scores (USDC base units) donde ioredis v5 retorna números floats. Source: https://github.com/redis/ioredis/releases/tag/v6.0.0, https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6

# Redis Patterns — CryptoDuels Worker

## 1. Redis as the Worker's Only Data Store

Redis (via ioredis) is the **sole** persistent store for the worker process. There is no PostgreSQL, no SQLite. Everything lives in Redis:

| Domain | Data stored | Redis type | Skill owner |
|--------|-------------|------------|-------------|
| Concurrency | Player mutex locks | String (SET NX EX) | `concurrency-patterns` |
| Auth | SIWE nonces | String (SET EX) | `siwe-authentication` |
| Cache | RPC responses, contract reads | String / Hash | `caching-strategies` |
| Rate limiting | Request counters per IP/player | Sorted set + Hash + Lua | **this skill** §11 |
| Matchmaking queue | Players waiting per tier | Set | **this skill** |
| Saga state | Duel lifecycle steps | Hash | `saga-orchestration` |
| Event checkpoints | Last processed block number | String | `evm-event-listener` |
| Leaderboard | Win counts, earnings per player | Sorted Set | **this skill** |
| Pub/Sub | Cross-instance duel events | Pub/Sub channels | **this skill** |
| Sessions | Authenticated player state | Hash (with TTL) | **this skill** |

**This skill owns**: sorted sets, pub/sub, session hashes, pipelining, connection setup, key naming, memory management. Everything else cross-references the skill that owns it.

---

## 2. Data Structure Decision Tree

| Use case | Redis type | Command set |
|----------|------------|-------------|
| Single scalar (nonce, block number, flag) | String | GET / SET EX / INCR / INCRX (Redis 8.0+) |
| Object with named fields (session, saga state) | Hash | HGET / HSET / HMSET / HGETALL / HEXPIRE (8.0+) / HIMPORT (ioredis v6) |
| Unique unordered collection (matchmaking tier) | Set | SADD / SREM / SRANDMEMBER / SCARD / SUNIONCARD / SDIFFCARD (8.2+) |
| Vector membership (new: Redis 8.3+, ioredis 5.11.0+) | Vector | VADD / VRANGE / VSCORE — no disponible en Railway 7.x por ahora |
| Ranked collection (leaderboard) | Sorted Set | ZADD / ZINCRBY / ZREVRANGE / ZREVRANK |
| Append-only durable queue | Stream | XADD / XREADGROUP / XACK |
| Cross-process broadcast | Pub/Sub | PUBLISH / SUBSCRIBE |
| Temporary queue (FIFO/LIFO) | List | LPUSH / RPOP / BRPOP |

**Default rule**: reach for Hash when modeling an entity with fields (not a separate key per field).

---

## 3. Key Naming Convention

Pattern: `cryptoduels:{scope}:{identifier}[:{sub}]`

- Separator: colon `:`
- Case: lowercase
- No spaces, no binary characters
- Identifier is an Ethereum address (lowercase, with `0x` prefix) when per-player

### Unified Key Registry (ALL keys across all skills)

| Key | Type | TTL | Owner skill |
|-----|------|-----|-------------|
| `cryptoduels:lock:player:{address}` | String | 30 s | `concurrency-patterns` |
| `cryptoduels:nonce:{address}` | String | 10 min | `siwe-authentication` |
| `cryptoduels:session:{address}` | Hash | 24 h | **redis-patterns** |
| `cryptoduels:cache:block:{blockNumber}` | String | 60 s | `caching-strategies` |
| `cryptoduels:cache:balance:{address}` | String | 5 s | `caching-strategies` |
| `cryptoduels:ratelimit:{ip}:{window}` | String | window TTL | **this skill** §11 |
| `cryptoduels:queue:tier:{tierId}` | Set | none | **redis-patterns** |
| `cryptoduels:saga:{duelId}` | Hash | 1 h after resolve | `saga-orchestration` |
| `cryptoduels:checkpoint:block` | String | none (permanent) | `evm-event-listener` |
| `cryptoduels:leaderboard:wins` | Sorted Set | none (permanent) | **redis-patterns** |
| `cryptoduels:leaderboard:earned` | Sorted Set | none (permanent) | **redis-patterns** |

`keyPrefix` option in ioredis can automatically prepend `cryptoduels:` — see `references/redis-examples.md`.

---

## 4. Sorted Sets — Matchmaking Queues + Leaderboards

Sorted Sets en CryptoDuels tienen **dos usos primarios**:

1. **Matchmaking queues** (FIFO fair pairing): score = `joinedAt` timestamp ms. ZADD al unirse, atomic pair extraction via Lua. Detalle completo en `matchmaking-engine` skill — esta seccion documenta solo los comandos base.
2. **Leaderboards** (wins, earnings): score = win count o USDC ganado.

O(log N) writes, O(log N + K) reads. Redis 8.6 reduce memoria de sorted sets en **30.5%** vs versiones previas — relevante para queues con miles de miembros y leaderboards permanentes. **Redis 8.8 compact hashes** aplica a sorted sets (encoding optimizado para sets con schema compartido) — aplica a `cryptoduels:leaderboard:wins` y `cryptoduels:leaderboard:earned` cuando Railway suba a 8.8+.

### LMOVEM / BLMOVEM (ioredis v6.0.0+)

Nuevo comando Redis 8.2+ para mover elementos entre listas con score — no disponible en Railway 7.x. Solo documentado como referencia post-MVP.

```typescript
// Move elements from one list to another with SCORE
await redis.lmovem("sourceList", 1, { destination: "targetList", start: 0, stop: -1 })
// Blocking version with timeout in microseconds
await redis.blmovem("sourceList", 100000, 1, { destination: "targetList", start: 0, stop: -1 })
```

### SUNIONCARD / SDIFFCARD (Redis 8.2+)

Calcula cardinalidad de union/diferencia de sets sin full compute. Útil para cross-tier matchmaking queries o verificar intersection de sets de players — evita materializar el resultado completo. **Post-MVP**, aplica a operaciones de matchmaking que necesiten verificar si un jugador esta en multiples tiers simultaneamente.

```typescript
// Cardinality of union of two sets — no result materialization
const unionCount = await redis.sunioncard("cryptoduels:queue:tier:1", "cryptoduels:queue:tier:2")
// Cardinality of difference — players in tier 1 but NOT in tier 2
const diffCount = await redis.sdiffcard("cryptoduels:queue:tier:1", "cryptoduels:queue:tier:2")
```

Source: Redis 8.2.0 release notes — https://github.com/redis/redis/releases/tag/8.10.0

### Commands

```typescript
// Add a win for a player
await redis.zincrby("cryptoduels:leaderboard:wins", 1, address)

// Add earnings (in USDC base units — BigInt as string)
await redis.zincrby("cryptoduels:leaderboard:earned", Number(prizeAmount), address)

// Top 10 players by wins (descending)
const top10 = await redis.zrevrange("cryptoduels:leaderboard:wins", 0, 9, "WITHSCORES")

// Player's rank (0-based, rank 0 = first place)
const rank = await redis.zrevrank("cryptoduels:leaderboard:wins", address)
// null if player not in set

// Player's score
const wins = await redis.zscore("cryptoduels:leaderboard:wins", address)
```

### Multiple leaderboards

| Key | Score | Meaning |
|-----|-------|---------|
| `cryptoduels:leaderboard:wins` | win count | All-time wins |
| `cryptoduels:leaderboard:earned` | USDC prize amount (as number) | All-time earnings |

Win rate requires combining two sorted sets — compute in application layer, not Redis.

**Score storage note**: USDC uses 6 decimals. Store as integer (e.g., `1000000` = 1 USDC). JavaScript numbers handle up to 2^53 safely for USDC amounts at CryptoDuels scale.

> **ioredis v6 `stringNumbers: true`**: cuando Redis retorna scores como strings (ej. `zscore` retorna `"1000000"`), ioredis v6 con `stringNumbers: true` serializa large integers en notación decimal exacta. Para USDC base units en leaderboards, usar `stringNumbers: true` en config de ioredis para evitar pérdida de precisión por conversion float. Source: https://github.com/redis/ioredis/releases/tag/v6.0.0

Full example: `references/redis-examples.md` → `leaderboard.ts`

---

## 5. Pub/Sub for Multi-Instance Workers

When Railway scales the worker to 2+ replicas, a duel resolved on instance A must notify players connected to instance B. Redis Pub/Sub is the message bus.

### Critical constraint

A subscriber connection **cannot** execute regular commands. Always use two separate ioredis clients:

```typescript
const redis = new Redis(config)       // commands + publish
const redisSub = new Redis(config)    // subscribe only
```

> **RESP3 (ioredis v6+):** En RESP3, `redis.mode` se mantiene como `"normal"` y no se bloquea la ejecucion de comandos durante subscription (`SUBSCRIBE`/`unsubscribe` son operaciones async). Sin embargo, Railway 7.x usa RESP2 por defecto — la restriccion aplica. Al migrar a RESP3 (ver §ioredis v6 block arriba), un unico cliente podria subscribirse y ejecutar comandos simultaneamente, simplificando la arquitectura a un solo `Redis`.

### Channels

| Channel | Published by | Payload |
|---------|-------------|---------|
| `duel:resolved` | Worker (after VRF callback) | `{ duelId, winner, loser, prizeAmount }` |
| `player:connected` | Worker (on WS auth) | `{ address, instanceId }` |
| `matchmaking:paired` | Worker (on match found) | `{ duelId, player1, player2, tier }` |

### Pattern

```typescript
// Publish (uses regular redis client)
await redis.publish("duel:resolved", JSON.stringify({
  duelId,
  winner,
  loser,
  prizeAmount: prizeAmount.toString(),
}))

// Subscribe (uses dedicated sub client — entered subscriber mode)
redisSub.subscribe("duel:resolved", "matchmaking:paired")
redisSub.on("message", (channel, message) => {
  const payload = JSON.parse(message)
  // broadcast to local WS clients connected to THIS instance
})
```

**Self-message handling**: include `instanceId` in payload and discard if `payload.instanceId === process.env.INSTANCE_ID`.

### Pub/Sub vs Sharded Pub/Sub (cluster mode — post-MVP)

CryptoDuels v1 corre Redis standalone. Cuando escalemos a Redis Cluster (multi-shard), el Pub/Sub clasico hace **fan-out global**: cada `PUBLISH` se replica a TODOS los nodos por el cluster bus, sin importar slots — degrada a O(N nodos) por mensaje.

Solucion (Redis 7+): **Sharded Pub/Sub** con `SSUBSCRIBE` / `SPUBLISH` / `SUNSUBSCRIBE`. Las shard channels se hashean a slots como las keys, asi el mensaje solo viaja dentro del shard que owns el slot. ioredis 5.x lo soporta con flag explicito:

```typescript
const cluster = new Redis.Cluster(nodes, { shardedSubscribers: true })
cluster.on("smessage", (channel, message) => { /* ... */ })
await cluster.ssubscribe("duel{tier1}:resolved")  // todas las channels del mismo subscribe deben mapear al mismo slot ({tier1} = hash tag)
await cluster.spublish("duel{tier1}:resolved", payload)
```

**Cuando importa para CryptoDuels**: solo si pasamos a Redis Cluster con multiples shards. En standalone (Railway default) Pub/Sub clasico es perfecto. Documentado aqui para no caer en el anti-pattern al escalar.

Full example: `references/redis-examples.md` → `pubsub.ts`

---

## 6. Pipelining

Pipeline batches multiple commands into one TCP round trip — no atomicity guarantee, but dramatically fewer network calls.

```typescript
// Manual pipeline — explicit control
const results = await redis
  .pipeline()
  .hgetall(`cryptoduels:session:${addr1}`)
  .hgetall(`cryptoduels:session:${addr2}`)
  .zscore("cryptoduels:leaderboard:wins", addr1)
  .zscore("cryptoduels:leaderboard:wins", addr2)
  .exec()
// results: [[err, val], [err, val], ...]
```

**`enableAutoPipelining: true`** — zero code change, ioredis automatically batches all commands issued within the same event loop tick. ~35–50% throughput gain.

```typescript
const redis = new Redis({ ...config, enableAutoPipelining: true })
// All awaited commands in the same tick are auto-batched
```

| Approach | Code change | Gain | Use when |
|----------|-------------|------|----------|
| `enableAutoPipelining` | None (config only) | 35–50% | Always-on default |
| Manual `pipeline()` | Explicit | 50–300% | Startup bulk loads, batch balance checks |

**Batch size limit**: send ≤10k commands per pipeline to avoid server-side memory pressure.

Full examples: `references/redis-examples.md` → `pipeline-examples.ts`

---

## 7. Transactions (MULTI/EXEC)

MULTI/EXEC executes a block of commands **atomically** — all or nothing. Different from pipeline (pipeline doesn't guarantee atomicity).

```typescript
// Atomically update saga state + set TTL
const result = await redis
  .multi()
  .hset(`cryptoduels:saga:${duelId}`, "status", "RESOLVED", "resolvedAt", Date.now())
  .expire(`cryptoduels:saga:${duelId}`, 3600)
  .exec()
// result: [[null, 2], [null, 1]]
```

**WATCH for optimistic locking** (check-and-set pattern):

```typescript
const watchedRedis = redis.duplicate()
await watchedRedis.watch(`cryptoduels:saga:${duelId}`)
const sagaStatus = await watchedRedis.hget(`cryptoduels:saga:${duelId}`, "status")
if (sagaStatus !== "PENDING") { await watchedRedis.unwatch(); return }
const result = await watchedRedis.multi().hset(...).exec()
// result === null if key changed between WATCH and EXEC (retry)
```

Use MULTI/EXEC when: updating two related keys that must stay consistent. For single-key atomicity (lock acquisition), `SET NX EX` is sufficient — see `concurrency-patterns`.

### Hash Field-Level TTL (Redis 8.0+, Railway es 7.x) — `HGETEX` / `HSETEX` / `HGETDEL` / `HEXPIRE` / `HEXPIREAT` / `HEXPIRETIME`

Antes de Redis 8, TTL aplicaba a toda la key. Ahora cada campo puede tener TTL independiente (`HEXPIRE` en ioredis 5.10.0+). Ideal para matchmaking queues con expiracion por jugador y sesiones con campos de vida util variable:

| Comando | Operacion | Caso de uso en CryptoDuels |
|---------|-----------|---------------------------|
| `HSETEX key EX s FIELDS n f v` | SET campo + TTL atomico | OTP, temp_token expirable |
| `HGETEX key EX s FIELDS n f` | GET + refresh TTL atomico | Sliding session (address, role) |
| `HGETDEL key FIELDS n f` | GET + DELETE atomico | Consume-once (nonce SIWE, OTP) |
| `HEXPIRE key EX s FIELDS n f` | TTL atomico a campos existentes | Matchmaking queue per-player |
| `HEXPIREAT key UNIX_TIMESTAMP FIELDS n f` | TTL desde timestamp absoluto | Scheduled cleanup (reconstruccion al restart) |
| `HEXPIRETIME key FIELDS n f` | Leer TTL restante de campos | Debug/observacion (SLO match wait) |

**Patron**: `address`, `role` sin TTL + `otp`, `temp_token` con TTL corto en el mismo hash — elimina Lua script de atomicidad. Matchmaking: `HEXPIRE cryptoduels:queue:tier:1 300 FIELDS 1 playerAddress` para timeout 5 min por jugador. ioredis v5.4.0+ via `.call()` / `HEXPIRE`/`HEXPIREAT`/`HEXPIRETIME`. Ejemplo: `references/redis-examples.md` → `session-fieldttl.ts`

---

## 8. Streams — Outbox y Consumer Groups

Redis Streams = log durable ordenado con consumer groups. **CryptoDuels usa Streams para el outbox de eventos on-chain** (ver `idempotency-patterns`) — patron exactly-once entre VRF callback → broadcast WS.

Reglas clave (detalle completo en `references/streams-cluster.md`):
- **Two-phase startup**: `XREADGROUP ... 0` para drenar el PEL propio ANTES de leer `>` (mensajes nuevos). Saltarlo = mensajes pendientes nunca se procesan.
- **Janitor con XAUTOCLAIM**: background loop por consumer reclama mensajes huerfanos (idle > 60s) de workers caidos. Redis 8.4 unifica esto con `XREADGROUP CLAIM <ms>`.
- **Connection pool gotcha**: `BLOCK` bloquea la conexion entera — usa cliente ioredis dedicado para el consumer loop.
- **Trim obligatorio**: `XADD ... MAXLEN ~ N *` (approximate, mucho mas barato).
- **Redis 8.6**: stream idempotency nativo en XADD; antes de eso dedup es responsabilidad del producer (eventId + SET).
- **Redis 8.2**: `XDELEX` (borra si ACKed) y `XACKDEL` (ack+delete atomico) — liberar memoria del outbox sin esperar trim.
- **ioredis v6.0.0+**: `readStream.MAXCOUNT` y `readStream.MAXSIZE` limitan entries por read call (evita respuestas enormes en Streams grandes). Solo en XREAD/XREADGROUP.

Comandos: `XADD`, `XGROUP CREATE`, `XREADGROUP`, `XACK`, `XPENDING`, `XAUTOCLAIM`, `XDELEX` (8.2+), `XACKDEL` (8.2+).

---

## 9. Connection Management (ioredis)

```typescript
import { Redis } from "ioredis" // v5+ named import (default import deprecated)

const baseConfig = {
  host: process.env.REDIS_HOST ?? "127.0.0.1",
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD,
  enableReadyCheck: true,
  maxRetriesPerRequest: 3,
  enableAutoPipelining: true,
  // ioredis 5.9.1+: commandTimeout es opt-in por defecto.
  // Si necesitas timeout en comandos individuales (ej. slow SCAN), configuralo explicito:
  // commandTimeout: 5000,
  retryStrategy(times: number) {
    if (times > 10) return null        // stop retrying after 10 attempts
    return Math.min(times * 100, 2000) // exponential backoff, cap at 2s
  },
}

export const redis = new Redis(baseConfig)
export const redisSub = new Redis({ ...baseConfig, enableAutoPipelining: false })
// Sub client: disable auto-pipelining — subscriber mode doesn't batch
```

**Two clients always**: `redis` for all commands + publish, `redisSub` for subscribe only. Subscriber mode blocks all non-subscription commands on that connection.

**`enableReadyCheck: true`** — waits for Redis `READY` before resolving; prevents commands hitting a loading replica.

> **ioredis v6 breaking:** subscribe debe hacerse desde evento `ready` no `connect`. En v5, `connect` era seguro para subscribe; en v6, el cliente no está listo para operaciones de suscripción hasta el evento `ready`. Patrón correcto: `redis.on('ready', () => { redisSub.subscribe(...) })`. Source: https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6

> **ioredis-mock deprecated**: la librería de testing (`SamVerschueren/ioredis-mock`) no se mantiene desde 2023. Para tests del worker: usar `vi.mock('ioredis')` para unit tests (mockear ioredis directamente con viem patterns) y `testcontainers` para integration tests (Redis real en contenedor Docker). No usar ioredis-mock en nuevo código. Source: https://github.com/SamVerschueren/ioredis-mock

Full setup with error handling: `references/redis-examples.md` → `redis-client.ts`

---

## 10. Memory Management

**Rule: every key must have a TTL** — except permanent data (leaderboards, event checkpoints).

### Compact Hashes (Redis 8.8+)

Hashes con schema compartido (mismos campos en múltiples keys) usan un encoding compacto que almacena field names una sola vez en shared schema, reduciendo memoria de hashes en ~15-20%. **Aplica directamente a CryptoDuels**:

| Key prefix | Campos (schema) | Impacto |
|------------|-----------------|---------|
| `cryptoduels:session:{addr}` | `address`, `role`, `connectedAt`, `instanceId` | 100+ sessions simultaneas comparten schema |
| `cryptoduels:saga:{duelId}` | `status`, `step`, `stepData`, `resolvedAt` | ~500 sagas concurrentes con mismo schema |
| `cryptoduels:ratelimit:{ip}` | `count`, `firstSeen` | 1000+ IPs concurrentes |

Con compact hashes: ~15% menos memoria en hashes del worker → mas slots de Redis disponibles para matchmaking queues y caches sin aumentar maxmemory. Solo activo si Railway actualiza a 8.8+. Source: https://github.com/redis/redis/releases/tag/8.10.0 (compact hashes introducidos en 8.10.0).

| Key category | TTL rationale |
|-------------|---------------|
| Nonces | 10 min — SIWE window |
| Sessions | 24 h — re-auth daily |
| Sagas | 1 h after resolve — audit window |
| Cache entries | 5–60 s — data freshness |
| Rate limit counters | Window duration |
| Locks | 30 s — max op duration |
| Leaderboards | **No TTL** — permanent, append-only |
| Event checkpoints | **No TTL** — permanent, updated not expired |

### Eviction policy

```
maxmemory-policy allkeys-lru     # Redis 7 default for CryptoDuels
maxmemory-policy allkeys-lfm     # Redis 8.6+ — least recently MODIFIED
```

`allkeys-lru` evicta el key menos recientemente **leido**. Funciona para CryptoDuels porque keys permanentes (leaderboards, checkpoints) se leen regularmente.

**Redis 8.6+ alternativa: `allkeys-lfm`** (Least Recently Modified). Mejor para workloads donde un key se escribe una vez y se lee muchas veces — tipico de leaderboards. LRU los marca como "calientes" cada lectura aunque sean estables; LFM solo cuenta writes, dando ventaja a evictar caches volatiles antes que estructuras estables. Si pasamos a Redis 8.6 considerar `allkeys-lfm` para CryptoDuels.

### Hot key detection (Redis 8.6+)

`HOTKEYS` y comandos asociados detectan keys con trafico desbalanceado (un key recibiendo >X% de operaciones). Util para descubrir contention en `cryptoduels:queue:tier:1` si se vuelve cuello de botella, o `cryptoduels:lock:player:{addr}` si un player esta atascado en un loop.

### BACKUP MP-AOF (Redis 8.10+)

BACKUP node-side basado en multi-part AOF (MP-AOF) — Redis 8.10.0 introduce multi-part append-only file para backups distribuidos. **Post-MVP** si usamos replication + backups automatizados: MP-AOF reduce backup window y permite restore granular de sub-sets de logs. No aplica a Railway provisioned (ellos manejan backups). Source: https://github.com/redis/redis/releases/tag/8.10.0

**Monitor**: `MEMORY USAGE cryptoduels:leaderboard:wins` — sorted sets grow with player count. Redis 8.6 reduce sorted set memory ~30%, asi que 10k players ≈ 350 KB (antes 500 KB).

**NEVER use `KEYS *` in production** — it blocks Redis on the full keyspace. Use `SCAN` with a cursor instead.

### 🔴 Security — Redis 8.10.1 (Critical: 10+ CVEs)

**2026-08-17**: Redis 8.10.1 lanzado como security patch con 10+ CVEs de alta severidad. **Aplica directamente a CryptoDuels** porque Railway provisiona Redis y puede actualizar automaticamente.

| CVE | Vector | Impacto |
|-----|--------|---------|
| CVE-2026-62356 | Heap OOB write en CMSketch RDB loading | Memory corruption |
| CVE-2026-* | OOB en TopK heap cleanup | Crash / RCE |
| CVE-2026-* | Use-after-free en TLS pending-data list | RCE via TLS |
| CVE-2026-* | RDB payload attack con SLOT_INFO slot id inválido → memory corruption → RCE | RCE |
| CVE-2026-* | TLS cert bypass con NUL byte en Common Name → autentica como otro ACL user | Auth bypass |
| CVE-2026-* | Use-after-free en blocked-client list | Crash / RCE |
| CVE-2026-* | 3 vulnerabilities en Vector Sets | Crash / RCE |

**Source**: https://github.com/redis/redis/releases/tag/8.10.1

### 🔴 Security — Redis 8.8.2 / 8.6.6 / 8.4.6 (ACL Key Permission Bypass)

**2026-08-17**: Security patches para versiones anteriores a 8.10. Corrigen bypass de ACL key permissions en `SORT`, `GEORADIUS`, `XREAD`, `XREADGROUP`, y keyspec `KEYNUM` en `EVAL`. Un usuario con permisos limitados podia acceder a keys que no le correspondian via estos comandos.

**Impacto en CryptoDuels: BAJO** — Railway provisiona Redis con password auth (sin ACLs configurados), asi que estos bypasses no son explotables en nuestro entorno. Si Railway migra a ACLs en el futuro, verificar que la version de Redis sea >= 8.4.6 (o >= 8.8.2 para la rama 8.8).

**Source**: https://github.com/redis/redis/releases/tag/8.8.2, https://github.com/redis/redis/releases/tag/8.4.6

**Procedimiento Railway post-deploy obligatorio**: después de cada deploy a Railway, verificar que Redis no se haya actualizado automaticamente a una version vulnerable:

```bash
# Desde el worker al startup o como health check (usar password de Railway)
redis-cli -a "$REDIS_PASSWORD" INFO server | grep redis_version
# Debe reportar una version >= la ultima estable conocida NO vulnerable
# Si Railway auto-actualiza, verificar que la version no tenga los CVEs listados arriba
```

Si se detecta version vulnerable: alertar via Sentry y escalar a Railway support inmediatamente.

---

## 11. Rate Limiting

Rate limiting in CryptoDuels uses two Redis algorithms, applied per authenticated player address.

### Algorithms

| Algorithm | Use | Why |
|-----------|-----|-----|
| Sliding window log (sorted set + Lua) | Per-message-type limits (`auth`, `join_queue`, etc.) | Exact counting, low volume, must be accurate |
| Token bucket (hash + Lua) | Global per-player limit (30/min, burst 10) | Controlled burst, memory-efficient |
| GCRA (Leaky Bucket, Redis 8+ / ioredis 5.11.0+) | Server-side rate limiting on Redis | Native implementation, no Lua scripts. Better accuracy for burst control. ioredis 5.11.0 añade typed GCRA support via https://github.com/redis/ioredis/pull/2094. Post-MVP: migrar de Lua token-bucket a GCRA nativo si Railway actualiza a Redis 8+ |

### CryptoDuels Limits

| Message type | Limit | Window |
|---|---|---|
| `auth` | 3 | 60s |
| `join_queue` | 5 | 60s |
| `leave_queue` | 10 | 60s |
| `ping` | 2 | 60s |
| `chat` / unknown | 20 | 60s |
| **Global per-player** | 30/min | Token bucket, burst=10 |
| **Connection rate per IP** | 100 | 60s |

Redis key patterns:
- Per-type: `rl:{playerAddress}:{messageType}` (sorted set)
- Global player: `tb:{playerAddress}` (hash: `tokens`, `lastRefill`)
- IP connections: `ip:{ipAddress}:conn` (counter with TTL)

### Multi-tier check order

Apply cheapest check first: type-specific sliding window → global token bucket. If either check fails, record a penalty violation. Penalty escalation: warn (1st hit) → throttle 1s delay (3+ in 5min) → disconnect 4011 (10+ in 5min).

**Fail open**: if Redis is unreachable, log the error and allow the message through. A Redis outage causing total traffic block is worse than briefly allowing excess messages.

> **Full detail**: Lua scripts, `defineCommand` integration, `PenaltyManager` class, monitoring metrics → `references/rate-limiting.md`

### Lua Scripts vs Redis Functions (Redis 7.0+)

Los scripts de rate limiting usan `defineCommand` (EVALSHA). Alternativa: **Redis Functions** (`FUNCTION LOAD` + `FCALL`):

| Aspecto | `defineCommand` (EVALSHA) | Redis Functions (FCALL) |
|---------|--------------------------|------------------------|
| Persistencia | Cache solo — se pierde en restart | RDB/AOF — survives restarts, replicado |
| API ioredis | `redis.myCommand(...)` (typed) | `redis.fcall('myFunc', numkeys, ...args)` |
| Debug / CI | Recarga en cada startup | `FUNCTION DUMP`/`RESTORE` — portabilidad CI |
| Railway 7.x | Si | Si |

**CryptoDuels hoy**: `defineCommand` es suficiente — scripts se recargan al startup. Con Redis HA/replicas: migrar a Functions garantiza disponibilidad en failover; `FCALL_RO` corre read-only en replicas. Ejemplo: `references/redis-examples.md` → `redis-functions.ts`

---

## 12. Cross-Reference Map

| Redis usage | Detail |
|-------------|--------|
| Mutex locks (player, operator nonce queue) | `concurrency-patterns` skill |
| Cache (balance, RPC, contract reads) | `caching-strategies` skill |
| Rate limiting (IP, player, endpoint) | **this skill** §11 + `references/rate-limiting.md` |
| SIWE nonce storage | `siwe-authentication` skill |
| Duel saga state machine | `saga-orchestration` skill |
| On-chain event checkpoints | `evm-event-listener` skill |
| Leaderboard sorted sets | **this skill** §4 |
| Multi-instance pub/sub | **this skill** §5 |
| Pipelining / transactions | **this skill** §6–7 |
| Connection setup | **this skill** §9 |
| Memory / eviction | **this skill** §10 |
| Key naming registry | **this skill** §3 |
| Streams (outbox) | **this skill** §8 + `idempotency-patterns` |

---

## 13. Cluster Mode (Post-MVP)

CryptoDuels v1 corre Redis standalone. Documentado para no caer en gotchas si escalamos a multi-shard. Detalle en `references/streams-cluster.md`.

Reglas no negociables si pasamos a cluster:
- **`slotsRefreshInterval`**: ioredis v5 lo desactiva por default — habilitar explicito (5000ms).
- **`retryDelayOnFailover * maxRedirections > cluster-node-timeout`**: sino comandos fallan durante failover.
- **Hash tags `{playerAddress}`**: keys del mismo player deben compartir hash tag para que MULTI / pipeline / Lua funcionen (sino CROSSSLOT).
- **Sharded Pub/Sub**: usa `SSUBSCRIBE`/`SPUBLISH` (ver §5) — Pub/Sub clasico hace fan-out global a TODOS los nodos.
- **`CLUSTER SLOT-STATS`** (Redis 8.2+): metricas per-slot (keys, CPU, IO) — detectar slots calientes.

| Anti-Pattern | Problem | Fix |
|-------------|---------|-----|
| One ioredis client for pub/sub + commands | Subscriber mode blocks all commands | Use two separate clients |
| `KEYS *` in production | Blocks Redis event loop; O(N) scan | Use `SCAN` with cursor |
| Storing BigInt score in sorted set as string | ioredis sends as string, Redis parses as float — may lose precision for huge values | Store as number; USDC amounts fit in float64 up to ~9 × 10^15 units |
| No TTL on transient keys | Memory grows unbounded | EXPIRE on every non-permanent key |
| Storing per-field data as separate string keys | N keys × overhead vs 1 hash | Use HSET for objects |
| Pipeline > 10k commands | Server queues all replies in memory | Break into 10k-command batches |
| Relying on Pub/Sub for durable delivery | Pub/Sub messages are fire-and-forget; missed if subscriber is down | Use Streams for durability |
| `maxRetriesPerRequest: null` | Commands retry forever, masking connectivity issues | Set to 3; let callers handle errors |
| Sharing `redisSub` for both subscribe and publish | After subscribe(), only sub-management commands work | Use `redis` for publish() |
| Using `ZADD` with `NX` flag for score increment | NX skips update if member exists | Use `ZINCRBY` for incremental updates |
| Hardcoding key strings across files | Typos, inconsistency, hard to rename | Use typed key registry — `key-registry.ts` |
| No error handler on ioredis instance | Unhandled 'error' events crash Node.js | Always attach `.on('error', ...)` |
| Pub/Sub clasico en Redis Cluster | Fan-out global a todos los nodos = O(N nodos) por mensaje | Sharded Pub/Sub (`SSUBSCRIBE`/`SPUBLISH`) — §5 / §13 |
| `XREADGROUP BLOCK` en pool compartido | Cuelga toda la pool, GETs simples esperan eternamente | Conexion ioredis dedicada para consumer loop |
| Saltar Phase 1 (drain PEL) en consumer startup | Mensajes pending nunca se procesan tras reinicio | Two-phase: `XREADGROUP ... 0` antes que `>` — §8 |
| Stream sin trim ni consumer ack | Crece infinito, memoria explota | `XADD MAXLEN ~ N` + XACK explicito tras procesar |
| Cluster sin hash tags entre keys del mismo player | MULTI/script Lua falla con CROSSSLOT | Hash tag `{playerAddress}` en keys relacionadas — §13 |
| `slotsRefreshInterval: 0` en ioredis 5 cluster | Cluster topology cambia y cliente queda desactualizado | Habilitar explicitamente (`5000`ms tipico) — §13 |
| Asumir Redis 7 features en Railway | Railway puede provisionar 6.x o 7.x — features 8.x faltan | Validar con `INFO server` al startup, fallback paths |
| `commandTimeout` default en ioredis 5.9.0 | Antes de 5.9.1, comandos sin respuesta se hanguean hasta cierre de conn. 5.9.1 lo cambio a opt-in. Si tu config no especifica `commandTimeout`, el default deshabilitado es seguro, pero explicitar evita confusiones al migrar | Ver §9 — comentar `commandTimeout` explicito si se necesita |
| Migrar a ioredis v6 sin validar Railway | v6 requiere Node 20+, cambia wire protocol a RESP3 por defecto, nuevos tipos de reply. `protocol: 2` mantiene compatibilidad pero `replyMapping: "resp3"` cambia return types de TS. NO migrar hasta validar Redis versión en Railway y Node version del worker | §ioredis v6 block — verificar compatibilidad antes de `npm update ioredis` |

---

## 14. Observability — TracingChannel (ioredis v5.11.0+)

ioredis v5.11.0+ expone **TracingChannel** via Node.js `diagnostics_channel` — un mechanismo de observabilidad de zero-cost que permite a Sentry, OpenTelemetry, y otras herramientas instrumentar actividad de Redis sin monkey-patching.

### Por que TracingChannel importa para CryptoDuels

Matchmaking tick y duel resolution crean traces distribuidos multi-servicio: WS receive → Redis ops → viem → Ronin RPC → VRF callback → WS notify. TracingChannel correlaciona Redis commands dentro de cada trace con latencia por comando, timeout detection, y cross-service span correlation.

**Cuando no hay subscribers**: `diagnostics_channel` NO emite eventos → overhead de CPU/memory = 0.

### Canales disponibles

| Canal | Emited cuando | Payload |
|-------|---------------|---------|
| `ioredis:command` (before/after) | Antes + despues de cada comando | `{ commandName, args, keyPrefix, callback, reply, latency }` |
| `ioredis:batch` (before/after) | Antes + despues de batch commands (pipeline/MULTI) | `{ commands: [{ commandName, args, ... }] }` |
| `ioredis:connect` (before/after) | Lifecycle de conexion | `{ connectionStatus, id }` |

### Integracion con Sentry (Sentry Node SDK 7.x+)

```typescript
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 1.0,
});
// Sentry Node SDK 7.x+ usa ioredis TracingChannel automaticamente — no necesita config adicional.
// Cada command de Redis aparece como span hijos del trace raiz.
```

### Integracion con OpenTelemetry

```typescript
import { NodeSDK } from '@opentelemetry/sdk-node';
import { IORedisInstrumentation } from '@opentelemetry/instrumentation-ioredis';

const sdk = new NodeSDK({
  instrumentations: [new IORedisInstrumentation()],
});
sdk.start();
// OTEL se suscribe a TracingChannel events de ioredis — no necesita config en el cliente Redis.
```

### Monitorizacion de SLOs de latencia

Con TracingChannel, los spans de Redis se correlacionan con los SLOs del matchmaking tick (§17):

| Comando Redis | SLO relacionado | Latencia max |
|---------------|-----------------|--------------|
| `ZPOPMIN` / `ZADD` | queue → duel transition | < 50ms total (§17) |
| `ZCARD` (depth check) | queue join | < 10ms |
| `HGET`/`HEXIST` (info) | reconnect restore | < 5ms |
| `PUBLISH` (notificaciones) | WS fan-out post-match | < 20ms |

**Pattern**: log structured events con la correlacionID del trace para debugging de latencias en produccion (Railway logs).

**Source**: TracingChannel fue introduced en ioredis v5.11.0 por <https://github.com/redis/ioredis/pull/2089>. Confirmado: TracingChannel soporta instrumentacion por @sentry/node, OpenTelemetry, y custom listeners via `diagnostics_channel`. Zero-cost sin subscribers.

| File | Contents |
|------|----------|
| `references/redis-examples.md` | Full TypeScript: client setup, leaderboard, pub/sub, key registry, pipeline examples |
| `references/rate-limiting.md` | Lua scripts (sliding window + token bucket), algorithm comparison, PenaltyManager, monitoring metrics |
| `references/streams-cluster.md` | Streams consumer groups (two-phase, janitor, XAUTOCLAIM, Redis 8.x XDELEX/XACKDEL/idempotency) + Cluster mode (hash tags, sharded pub/sub, slotsRefreshInterval) |

### Related skills

| Skill | Path |
|-------|------|
| `concurrency-patterns` | `.opencode/skills/concurrency-patterns` |
| `caching-strategies` | `.opencode/skills/caching-strategies` |
| `siwe-authentication` | `.opencode/skills/siwe-authentication` |
| `evm-event-listener` | `.opencode/skills/evm-event-listener` |
| `resilience-patterns` | `.opencode/skills/resilience-patterns` |
| `ws-protocol` | `.opencode/skills/ws-protocol` (when available) |
