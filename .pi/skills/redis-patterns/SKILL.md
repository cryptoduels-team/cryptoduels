---
name: redis-patterns
description: >-
  Redis data structure patterns for CryptoDuels worker. Unified Redis
  reference — data structures (strings, hashes, sets, sorted sets, streams),
  pub/sub for multi-instance workers, sorted sets for leaderboards,
  pipelining and batch operations, connection management with ioredis,
  key naming conventions, TTL strategies, memory management, rate limiting
  (GCRA en Lua sobre cryptoduels:rl:{sha256}, fail-open ante caida de Redis),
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
  - "Implementing or debugging GCRA rate limiting"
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
> - `references/rate-limiting.md` — load only when comparing algorithms (sliding window / token bucket / GCRA). **La implementacion real es GCRA y vive en §11 de este SKILL.md; ese archivo es comparativa, no codigo.**
> - `references/streams-cluster.md` — load only when (a) implementando consumer groups en Streams, o (b) preparando migracion a Redis Cluster
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-11-24 (version)** — ioredis **6.1.0 es estable** (publicada 2026-11-23, `dist-tags.latest`; [release](https://github.com/redis/ioredis/releases/tag/v6.1.0), [registry](https://registry.npmjs.org/ioredis)): obsoleta la nota del refresh 2026-11-05 de que "6.1.0-beta.1 es beta, no adoptar". El pin `^6.0.0` del worker (`apps/worker/package.json`) **resuelve a 6.1.0 en el próximo install** — semver-compatible, sin breaking changes (features + bugfixes). Relevante para CryptoDuels: (1) **smart client handoffs** (`maintNotifications`, `maintEndpointType`, `maintRelaxedCommandTimeout`, [PR #2165](https://github.com/redis/ioredis/pull/2165)) — handoffs de operaciones in-flight durante maintenance windows de Railway en vez de reconnect storm; (2) **`SUNSUBSCRIBE` sin argumentos** ([#2137](https://github.com/redis/ioredis/pull/2137)) — la sección §5 lo citaba como motivo para no adoptar la beta; ahora es stable; (3) **fix de decodificación de doubles RESP3 como `Number`** ([#2150](https://github.com/redis/ioredis/pull/2150), en §5) — al migrar a `replyMapping: "resp3"`, verificar tipos de retorno de `zscore`/`zrevrange` antes y después; (4) enteros exactos hasta `MAX_SAFE_INTEGER` ([#2164](https://github.com/redis/ioredis/pull/2164)); (5) comandos Redis 8.12 (SADDEX/SEXPIRE set-member expiration, ZMOVE/BZMOVE). Deps 6.1.0: `@ioredis/commands` 2.4.0, `cluster-key-slot` vendoreado ([#2172](https://github.com/redis/ioredis/pull/2172)). Supply chain: npm trusted publishing + SLSA provenance desde 6.1.0 (#2226/#2303). **CVE-2026-93435** (High, 2026-09-18, unreviewed): DoS en el parser RESP de `redis-parser` ≤3.0.0 — `redis-parser` **no es dependencia de ioredis 6.x** ([deps 6.1.0](https://registry.npmjs.org/ioredis/6.1.0)), impacto: ninguno. Concepto y método sin cambios: RESP3 por defecto + `replyMapping: "legacy"`, subscribe desde `ready`, dos clientes y auto-pipelining siguen vigentes; la wiki v5→v6 sigue siendo la guía de migración.
>
> **Refresh 2026-11-17 (drift contra código real)** — Cinco correcciones de concepto, todas verificadas en el repo: (1) la cola de matchmaking es **Sorted set** (`cryptoduels:mm:queue:{tierId}:{game}`, `apps/worker/src/matchmaking/redis-queue-keys.ts`), nunca un Set — `SUNIONCARD`/`SDIFFCARD` **no aplican**; (2) los canales de pub/sub reales son `worker:broadcast` y `worker:notify:{address}` (`apps/worker/src/infra/redis-pubsub.ts`), no `duel:resolved`/`player:connected`/`matchmaking:paired`; (3) el rate limiting real es **GCRA** en un solo script Lua sobre `cryptoduels:rl:{sha256}` (`apps/worker/src/infra/rate-limit-gateway.ts`) y **falla abierto** ante error de Redis — no es sliding window log ni token bucket, y por eso `INCREX` ([8.8+](https://redis.io/docs/latest/commands/increx/)) no lo sustituye: `INCREX` reemplaza `INCR`+`EXPIRE` de ventana fija, no un GCRA; (4) el mutex por jugador es `lock:player:{addr}` con `SET ... PX 10000 NX` y release compare-and-delete en Lua (`apps/worker/src/infra/player-mutex.ts`, congelado por `docs/constitutions/INFRA-CONSTITUTION.md` INV-MutexNXSemantics) — precedente explícito a la convención `cryptoduels:` y **10 s, no 30 s**; (5) los Streams sí se usan: `ws:outbox` con dedup `ws:processed:{txHash}:{logIndex}` TTL 24 h (`apps/worker/src/Notifications/outbox.ts`), sin `MAXLEN` y sin consumer group todavía. Redis latest estable pasa a **8.10.3** (2026-10-26, heap buffer overflow al propagar `PUBLISH`/`SPUBLISH` >4 GB por el cluster bus — en single-node no aplica, pero fija el piso) ([release](https://github.com/redis/redis/releases/tag/8.10.3)); `XREAD`/`XREADGROUP` ganan `MAXCOUNT`/`MAXSIZE` para acotar el reply al drenar el outbox ([what's new 8.10](https://redis.io/docs/latest/develop/whats-new/8-10/)).
>
> **Refresh 2026-11-05 (deep)** — (el párrafo sobre `v6.1.0-beta.1` queda obsoleto: 6.1.0 es estable desde 2026-11-23, ver refresh 2026-11-24). Redis 8.8 añade **`INCREX`** (window counter nativo que sustituye el patrón `INCR`+`EXPIRE` en Lua para rate limiting), **notificaciones a nivel de field de hash** (subkey notifications, granularidad más fina que `__keyspace@`), **`XNACK`** (el consumidor libera explícitamente mensajes pendientes), agregador **`COUNT`** en `ZUNION`/`ZINTER`/`ZUNIONSTORE`/`ZINTERSTORE` y un tipo de dato **Array** nativo ([what's new 8.8](https://redis.io/docs/latest/develop/whats-new/8-8/), [INCREX](https://redis.io/docs/latest/commands/increx/)). Redis 8.10 añade `SUNIONCARD`/`SDIFFCARD`, `LMOVEM`/`BLMOVEM`, **compact hashes** (reduce memoria almacenando los field names una sola vez — aplica a `cryptoduels:mm:player:{addr}` y `cryptoduels:saga:{duelId}`), `XREAD`/`XREADGROUP` con `MAXCOUNT`/`MAXSIZE` y `BACKUP` node-side ([what's new 8.10](https://redis.io/docs/latest/develop/whats-new/8-10/)). Redis 8.10.1 es security patch; 8.12-RC1 está en RC, no adoptar. ioredis `v6.1.0-beta.1` (2026-10-12) es **beta, no adoptar**: sharded pub/sub (`SUNSUBSCRIBE` sin argumentos), Smart client handoffs, rol de nodo configurable para subscribers en cluster, y correcciones de decodificación RESP3 (doubles como `Number`, enteros exactos hasta `MAX_SAFE_INTEGER`, attribute replies que ya no rompen la conexión) ([release](https://github.com/redis/ioredis/releases/tag/v6.1.0-beta.1)). Confirmado: `EVAL`/`EVALSHA` **no** están deprecados; Redis Functions (`FCALL`) son complemento, no reemplazo — los Lua scripts de rate limiting del worker siguen válidos ([release notes 8.10](https://redis.io/docs/latest/operate/oss_and_stack/stack-with-enterprise/release-notes/redisce/redisos-8.10-release-notes/)).
>
> Verificado: 2026-11-24. ioredis **v6.1.0** (2026-11-23) — latest estable; pin real del worker (`apps/worker/package.json`: `"ioredis": "^6.0.0"`) resuelve a 6.1.0 por semver, sin breaking. Redis server latest: **8.10.3** (2026-10-26, https://github.com/redis/redis/releases/tag/8.10.3); 8.12 sigue en RC. La serie 8.10.x incluye los CVEs de §10b (8.10.2) más el fix de 8.10.3. **Versión medida en producción: `redis:8.2` → `redis_version: 8.2.11`** (ver §10, no cumple el piso 8.10.x): todo lo marcado 8.8+/8.10+ en este skill está documentado como no disponible en runtime, no como disponible. ioredis v6 breaking changes (ya documentados abajo): subscribe desde `ready` no `connect` (breaking), `blockingTimeout` option, `TracingChannel` support, `INCRX`/`MSETEX`/`XNACK`/`LMOVEM`/`BLMOVEM`/`himport`/`MAXCOUNT`/`MAXSIZE` commands, `ZInter`/`ZUnion` COUNT option, `VECTOR SETS` (VADD/VRANGE/VSCORE, https://github.com/redis/ioredis/pull/2116). RESP3 by default (`protocol: 3`, `replyMapping: "legacy"` — default real de ioredis v6, verificado en `lib/redis/RedisOptions.ts` v6.0.0), que mantiene las formas de reply de v5. (Correccion 2026-11-17: la version anterior de esta linea decia que Railway usa RESP2 — falso. El servidor es 8.2.11 y el cliente ya habla RESP3 por default; lo pendiente es `replyMapping: "resp3"`, ver §5.) Redis 8.6 GA (feb 2026): >5x throughput vs 7.2, hashes -16.7% / sorted sets -30.5% memoria, **stream idempotency** (XADD dedupe IDs), LFM eviction policy, hot key detection, TLS cert auth. Redis 8.4: `XREADGROUP CLAIM` (claim+read atomico), `DELEX`/`MSETEX` strings. Redis 8.2: `XDELEX`/`XACKDEL`, `CLUSTER SLOT-STATS`. **Redis 8.0**: `HGETEX`/`HSETEX`/`HGETDEL` (field-level TTL en hashes), `ZMPOP`/`BZMPOP` (atomic pop from multiple sorted sets). **Redis 8.8**: compact hashes (encoding nuevo para hashes con schema compartido, reduce memoria al almacenar field names una sola vez — aplica a `cryptoduels:saga:{duelId}`, `cryptoduels:mm:player:{addr}` y `cryptoduels:rl:{sha256}` del worker). Cluster mode (post-MVP): `shardedSubscribers: true` + `ssubscribe`/`spublish` escalan pub/sub mejor que clasico (fan-out global). **node-redis vs ioredis (2026)**: node-redis es la recomendación oficial para proyectos nuevos; ioredis sigue siendo la eleccion correcta para CryptoDuels (Cluster/Sentinel/Streams completo, BullMQ-compatible, maintenance score 100/100 — no hay valor en migrar). **ioredis-mock**: deprecated, sin mantenimiento desde 2023; usar testcontainers (integration) + vi.mock('ioredis') (unit). Source: https://github.com/SamVerschueren/ioredis-mock. Redis 8 series incluye fixes de RCE — mantener version actualizada y verificar siempre post-deploy (especialmente Railway ≥8.10.2). Release notes: https://redis.io/docs/latest/operate/oss_and_stack/stack-with-enterprise/release-notes/

> **ioredis v6.0.0 breaking changes (ya aplicados en package.json `^6.0.0`):** RESP3 por defecto (`protocol: 3`, `replyMapping: "legacy"`), asi que las formas de reply siguen siendo las de v5. **La precision sobre RESP2/v5 de bloques anteriores era incorrecta**: el cliente ya habla RESP3 contra el servidor 8.2.11; lo que queda pendiente es `replyMapping: "resp3"`, que **cambia tipos** y es una migracion de codigo, no un flag. New commands en v6: `LMOVEM`/`BLMOVEM`, `himport`, `MAXCOUNT`/`MAXSIZE` para streams, set cardinality commands. **`stringNumbers: true`** serializa large integers en notación decimal — útil para `zscore` con scores de USDC en base units; **no esta activo** en `getRedisClient`, asi que un score grande hoy vuelve como `Number`. Source: https://github.com/redis/ioredis/releases/tag/v6.0.0, https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6

# Redis Patterns — CryptoDuels Worker

## 1. Redis as the Worker's Only Data Store

Redis (via ioredis) is the **sole** persistent store for the worker process. There is no PostgreSQL, no SQLite. Everything lives in Redis:

| Domain | Data stored | Redis type | Skill owner |
|--------|-------------|------------|-------------|
| Concurrency | Player mutex locks | String (`SET NX PX`, 10 s) | `concurrency-patterns` |
| Auth | SIWE nonces | String (SET EX) | `siwe-authentication` |
| Cache | RPC responses, contract reads | String / Hash | `caching-strategies` |
| Rate limiting | GCRA counter per key (hash `t`/`c`) | Hash + Lua | **this skill** §11 |
| Matchmaking queue | Players waiting per tier+game | **Sorted set** (`joinedAt`) | `matchmaking-engine` |
| Matchmaking intents | Pending pairing intents | **Sorted set** (`expiresAt`) | `matchmaking-engine` |
| Saga state | Duel lifecycle steps | Hash | `saga-orchestration` |
| Event checkpoints | Last processed block number | String | `on-chain-event-listener` |
| Leaderboard | Win counts, earnings per player | Sorted Set | **this skill** (diseño, no implementado) |
| Pub/Sub | Cross-instance duel events | Pub/Sub channels | **this skill** |
| Sessions | Authenticated player state | **En memoria del proceso** (`Map`), no Redis | `ws-protocol` |

**This skill owns**: sorted sets, pub/sub, pipelining, connection setup, key naming, memory management, TTL policy. Everything else cross-references the skill that owns it.

---

## 2. Data Structure Decision Tree

| Use case | Redis type | Command set |
|----------|------------|-------------|
| Single scalar (nonce, block number, flag) | String | GET / SET EX / INCR / INCREX (8.8+, no en prod) |
| Object with named fields (mm player, saga state) | Hash | HGET / HSET / HGETALL / HEXPIRE (8.0+, disponible en 8.2.11) |
| Unique unordered collection (tier membership, `cryptoduels:mm:induel`) | Set | SADD / SREM / SRANDMEMBER / SCARD / SUNIONCARD / SDIFFCARD (8.10+) |
| Ordered queue (matchmaking, expiración por score) | **Sorted set** | ZADD / ZPOPMIN / ZREM / ZREMRANGEBYSCORE |
| Rate-limit counter | Hash (`t`, `c`) + Lua GCRA | HGET / HSET dentro de `EVAL` |
| Vector membership (Redis 8.3+, ioredis v6 expone `VADD`/`VRANGE`/`VSCORE`) | Vector | Sin caso de uso en CryptoDuels: no modelamos embeddings en Redis |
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

### Unified Key Registry

**El inventario autoritativo vive en [`docs/product/REDIS-KEYSPACE.md`](../../../../docs/product/REDIS-KEYSPACE.md)**
(clase N): cada familia con su tipo, TTL, dueño, clase de durabilidad y acción de
reconstrucción, más la política de cambio de forma y la deuda conocida. No se duplica aquí:
una segunda copia se desincroniza, y la que se desincronizó fue esta.

Lo que sí es norma de este skill:

- **`cryptoduels:{scope}:{id}[:{sub}]` es obligatorio en toda familia nueva.** El prefijo se
escribe en el constructor de la clave.
- **No hay `keyPrefix` en el cliente**: `getRedisClient` (`apps/worker/src/infra/redis.ts`)
no configura esa opción. Una clave que no escribe `cryptoduels:` a mano vive fuera del
namespace y no la encuentra un `SCAN cryptoduels:*`.
- **Una familia, un constructor.** Dos literales para la misma clave en dos archivos es un
defecto: el día que uno cambie, el otro escribe en el limbo.
- **`pnpm test:redis-keyspace`** falla si el código construye una familia que el documento
no declara, o si el documento declara una que el código ya no escribe.
- **Familias sin prefijo `cryptoduels:` que existen y no se renombran desde aquí** (todas declaradas en REDIS-KEYSPACE.md salvo las marcadas): `lock:player:{addr}` (10 s), `worker:lastProcessedBlock`, `siwe:nonce:{nonce}` (300 s), `ws:dedup:*` / `ws:processed:*` / `ws:resume:{hash}` / **`ws:outbox` (deuda: se escribe y el documento no lo declara)**, `idem:req|out:*` y `duel:resolution-lock:{duelId}` (10 s). `lock:player:` está además congelada por contrato (INV-MutexNXSemantics en `docs/constitutions/INFRA-CONSTITUTION.md`). La convención obliga a **toda familia nueva**; los renombrados son migraciones de tres pasos (§2.1 del documento), no un find-and-replace.

---

## 4. Sorted Sets — Matchmaking Queues + Leaderboards

Sorted Sets en CryptoDuels tienen **dos usos reales hoy**, ambos en matchmaking, más uno de diseño (leaderboard):

1. **Cola de matchmaking** (`cryptoduels:mm:queue:{tierId}:{game}`): score = `joinedAt` (epoch ms, FIFO), member = address. El pop es atómico: un único Lua hace `ZPOPMIN` x2 + `SADD cryptoduels:mm:induel` + `DEL` de ambas `mm:player:{addr}` (`apps/worker/src/matchmaking/redis-queue.ts`). Detalle completo en `matchmaking-engine` — aquí solo los comandos base.
2. **Índice de intents** (`cryptoduels:mm:intents:{gameType}:{tierId}`): score = `expiresAt` (segundos), poda con `ZREMRANGEBYSCORE -inf now` (`apps/worker/src/matchmaking/intent-index.ts`). Dos ZSETs con semantica de score distinta: uno ordena por llegada, el otro por caducidad. Confundirlos rompe la justicia del emparejamiento.
3. **Leaderboards** (wins, earnings): score = win count o USDC ganado. **No implementado todavía** — existe `apps/worker/src/health/server.ts` como único consumidor del término, no hay `ZADD` de leaderboard en el worker. La sección siguiente es el diseño a seguir, no una descripción del código.

O(log N) writes, O(log N + K) reads. Redis 8.6 reduce memoria de sorted sets en **30.5%** vs versiones previas — relevante para queues con miles de miembros. La instancia de producción es 8.2.11 (§10), así que hoy **no** contamos con esa reducción ni con compact hashes.

### LMOVEM / BLMOVEM (disponible en 8.2.11, sin caso de uso)

Mueve elementos entre listas en un solo comando. Existe en el runtime actual y en ioredis v6, pero CryptoDuels **no usa listas** como cola: el matchmaking es un ZSET por fairness FIFO y el outbox es un Stream. Se deja documentado para no reinventarlo si algun dia aparece una cola de trabajo real.

```typescript
// Move elements from one list to another with SCORE
await redis.lmovem("sourceList", 1, { destination: "targetList", start: 0, stop: -1 })
// Blocking version with timeout in microseconds
await redis.blmovem("sourceList", 100000, 1, { destination: "targetList", start: 0, stop: -1 })
```

### SUNIONCARD / SDIFFCARD (Redis 8.10+)

Calcula cardinalidad de union/diferencia **de Sets** sin materializar el resultado. **No aplica a las colas de matchmaking del worker**: son ZSET, y estas variantes de `S*` no existen para sorted sets. El único Set real del keyspace de matchmaking es `cryptoduels:mm:induel` (jugadores en duelo), donde `SCARD` ya basta para el conteo.

```typescript
// Único caso legítimo en el worker: jugadores en duelo, Set real
const inDuel = await redis.scard("cryptoduels:mm:induel")
```

Si en el futuro hay dos Sets de jugadores y se necesita la intersección ("en tier 1 y en tier 2" a la vez), `SINTERCARD` es el comando correcto y también evita materializar. Fuente: https://redis.io/docs/latest/commands/sunioncard/

### Commands (diseño — el worker todavía no escribe un leaderboard)

```typescript
// Add a win for a player
await redis.zincrby("cryptoduels:leaderboard:wins", 1, address)

// Add earnings (USDC base units). Redis scores son float64: por encima de 2^53
// base units (≈ 9 000 millones de USDC) el score pierde precisión. A esta escala
// alcanza; si algun día no, el score pasa a ser un bucket y el monto exacto vive
// en un hash aparte.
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

**Score storage note**: USDC uses 6 decimals. Store as integer base units (e.g., `1000000` = 1 USDC). Hasta 2^53 base units (≈ 9 000 millones de USDC) el float64 de Redis representa el score exacto; por debajo de eso el redondeo no existe.

> **`stringNumbers: true` no esta activo** en `getRedisClient`: los enteros grandes vuelven como `Number`. Para un leaderboard de USDC es aceptable mientras no pase de 2^53; si se activa, cambia el tipo de retorno de **muchos** comandos (`zscore`, `incr`, `llen`) y es una migracion, no un flag. Source: https://github.com/redis/ioredis/releases/tag/v6.0.0

Full example: `references/redis-examples.md` → `leaderboard.ts`

---

## 5. Pub/Sub for Multi-Instance Workers

When Railway scales the worker to 2+ replicas, a duel resolved on instance A must notify players connected to instance B. Redis Pub/Sub is the message bus.

### Critical constraint

A subscriber connection **cannot** execute regular commands **in RESP2**. En RESP3 (el que usa el worker, ver nota siguiente) si se puede — pero seguimos usando dos clientes porque separa responsabilidades y evita que un `BLOCK` de un consumer loop congele todo un cliente. Siempre dos clientes ioredis:

```typescript
const redis = new Redis(config)       // commands + publish
const redisSub = new Redis(config)    // subscribe only
```

> **RESP3 (ioredis v6+): corrijo una afirmacion anterior de este skill.** El worker corre **RESP3**, no RESP2: el default de ioredis v6 es `protocol: 3` con `replyMapping: "legacy"` (`lib/redis/RedisOptions.ts` en [v6.0.0](https://github.com/redis/ioredis/blob/v6.0.0/lib/redis/RedisOptions.ts), RESP3 añadido en [#2127](https://github.com/redis/ioredis/releases/tag/v6.0.0)), y `getRedisClient` no sobrescribe esas opciones. Redis 8.2.11 soporta RESP3 desde 6.0. La conclusion practica no cambia: **seguimos usando dos clientes** porque es mas simple de razonar y porque `replyMapping: "legacy"` mantiene las formas v5; pero ya no es una restriccion del protocolo. Cambiar a `replyMapping: "resp3"` cambia los tipos de reply (doubles como `Number`, maps reales) y es una migracion de codigo, no un flag.

> **RESP3 double precision** (ioredis `#2150`, **fix general en 6.1.0 estable**, [release](https://github.com/redis/ioredis/releases/tag/v6.1.0)): con `replyMapping: "resp3"` los doubles se decodifican como `Number` nativo en vez de string, y los enteros exactos llegan hasta `MAX_SAFE_INTEGER` (#2164). Hoy el cliente usa `replyMapping: "legacy"`, asi que **no** tenemos ese cambio de tipo; es una migracion aparte — al hacerla, verificar los tipos de retorno de `zscore`/`zrevrange`/`zincrby` antes y después (los scores de leaderboard y queue dependen de ellos). Source: https://github.com/redis/ioredis/pull/2150

### Channels (los reales, `apps/worker/src/infra/redis-pubsub.ts`)

| Channel | Published by | Payload |
|---------|-------------|---------|
| `worker:broadcast` | Cualquier instancia | Coordinacion global (p.ej. shutdown); todas escuchan |
| `worker:notify:{address}` | Instancia que resolvio el duelo | Notificacion por jugador: llega solo a la instancia donde ese jugador tiene el WS |

El fan-out por jugador, no por evento, es lo que aguanta miles de concurrentes: `worker:broadcast` es el unico canal que toca todas las instancias, y un `PUBLISH` por duelo resuelto escala con el numero de duetos, no con el de replicas. Un `PUBLISH` a `worker:broadcast` por cada evento si seria O(replicas) por evento.

Aqui viven **dos mecanismos de deduplicacion distintos**, y conviene no confundirlos:

- `apps/worker/src/infra/redis-pubsub.ts` (el que usa el worker hoy): **local-first**. `notifyPlayer` intenta la entrega en el `Map` de sesiones de esta instancia y **solo publica a Redis si el jugador no esta aqui**; cada instancia se suscribe a `worker:notify:{addr}` cuando ese jugador se conecta a ella (`subscribePlayer`). Sin ese local-first, el jugador conectado a la instancia que publica recibiria el mensaje dos veces.
- `apps/worker/src/infra/pubsub.ts` (`PubSubBus`): **self-filtering por `instanceId`** en el sobre — descarta el mensaje si `message.instanceId === this.ownInstanceId`, y ademas marca `degraded` en vez de lanzar.

### Pattern

```typescript
// Publish (uses regular redis client)
await publisher.publish(`worker:notify:${address}`, JSON.stringify({
  instanceId: process.env.INSTANCE_ID,
  type: "duel:resolved",
  duelId,
  prizeAmount: prizeAmount.toString(), // BigInt nunca como number por JSON
}))

// Subscribe (uses dedicated sub client — entered subscriber mode)
await subscriber.subscribe(`worker:notify:${address}`, "worker:broadcast")
subscriber.on("message", (channel, message) => {
  const payload = JSON.parse(message)
  // broadcast to local WS clients connected to THIS instance
})
```

**Fail-closed, no fail-open**: `PubSubBus.publish` no lanza si el bus esta caido — marca `degraded`, loguea `pubsub:publish_error` y sigue. Es deliberado: tumbar el duelo porque el bus fallo seria peor. El detalle que hay que cablear antes de correr 2+ instancias es que el consumidor consulte `isDegraded()` y degrade a notificacion solo-local en vez de asumir entrega.

> Contraste con rate limiting (§11): ahi un error de Redis hace **fail-open** (mas trafico del configurado) porque una caida de Redis no puede tumbar rutas de usuario. Dos politicas opuestas a proposito: el limite es proteccion, la notificacion es funcionalidad.

### Pub/Sub vs Sharded Pub/Sub (cluster mode — post-MVP)

CryptoDuels v1 corre Redis standalone. Cuando escalemos a Redis Cluster (multi-shard), el Pub/Sub clasico hace **fan-out global**: cada `PUBLISH` se replica a TODOS los nodos por el cluster bus, sin importar slots — degrada a O(N nodos) por mensaje.

Solucion (Redis 7+): **Sharded Pub/Sub** con `SSUBSCRIBE` / `SPUBLISH` / `SUNSUBSCRIBE`. Las shard channels se hashean a slots como las keys, asi el mensaje solo viaja dentro del shard que owns el slot. ioredis lo soporta con flag explicito (`shardedSubscribers: true`); 6.1.0 estable añade `SUNSUBSCRIBE` sin argumentos ([#2137](https://github.com/redis/ioredis/pull/2137)):

```typescript
const cluster = new Redis.Cluster(nodes, { shardedSubscribers: true })
cluster.on("smessage", (channel, message) => { /* ... */ })
await cluster.ssubscribe("worker{0xabc}:notify")  // hash tag = mismo slot que el resto de claves de ese jugador
await cluster.spublish("worker{0xabc}:notify", payload)
```

**Cuando importa para CryptoDuels**: solo si pasamos a Redis Cluster con multiples shards. En standalone (Railway default) Pub/Sub clasico es correcto y los nombres de canal no llevan hash tag — anadirlo hoy seria ruido sin efecto.

Full example: `references/redis-examples.md` → `pubsub.ts`

---

## 6. Pipelining

Pipeline batches multiple commands into one TCP round trip — no atomicity guarantee, but dramatically fewer network calls.

```typescript
// Manual pipeline — explicit control
const results = await redis
  .pipeline()
  .hgetall(`cryptoduels:mm:player:${addr1}`)
  .hgetall(`cryptoduels:mm:player:${addr2}`)
  .ttl(`cryptoduels:rl:${sha256(addr1)}`)
  .ttl(`cryptoduels:rl:${sha256(addr2)}`)
  .exec()
// results: [[err, val], [err, val], ...]
```

Las sesiones WS **no** se leen de Redis: viven en un `Map` del proceso (`ws/sessions.ts`). Pipeline de sesión no existe. El uso realista es estado de cola + TTL de claves de rate limit (auditoria de memoria, §11).

**`enableAutoPipelining: true`** — zero code change, ioredis agrupa automaticamente los comandos emitidos en el mismo tick del event loop ([docs](https://github.com/redis/ioredis#auto-pipelining)). El worker lo tiene activo en el cliente de comandos y **desactivado en el subscriber**. Mejora el throughput porque sustituye N round-trips por uno; **el porcentaje no esta medido en este repo** — no citamos cifras inventadas. Lo que si es cierto y verificable: con multiples instancias y miles de operaciones por segundo, cada round-trip ahorrado es latencia directamente restada del p95.

```typescript
const redis = new Redis({ ...config, enableAutoPipelining: true })
// All awaited commands in the same tick are auto-batched
```

| Approach | Code change | Use when |
|----------|-------------|----------|
| `enableAutoPipelining` | None (config only) | Siempre en el cliente de comandos |
| Manual `pipeline()` | Explicit | Cargas de arranque, auditoria de TTL en lote |

**Batch size limit**: send ≤10k commands per pipeline to avoid server-side memory pressure.

Full examples: `references/redis-examples.md` → `pipeline-examples.ts`

---

## 7. Transactions (MULTI/EXEC)

MULTI/EXEC executes a block of commands **atomically** — all or nothing. Different from pipeline (pipeline doesn't guarantee atomicity).

```typescript
// Atomically update saga state + set TTL
// Familia real: cryptoduels:saga:create-duel:{sagaId} (TTL 86 400 s, REDIS-KEYSPACE.md)
const result = await redis
  .multi()
  .hset(`cryptoduels:saga:create-duel:${sagaId}`, "status", "RESOLVED", "resolvedAt", Date.now())
  .expire(`cryptoduels:saga:create-duel:${sagaId}`, 3600)
  .exec()
// result: [[null, 2], [null, 1]]
```

**WATCH for optimistic locking** (check-and-set pattern):

```typescript
const watchedRedis = redis.duplicate()
await watchedRedis.watch(`cryptoduels:saga:create-duel:${sagaId}`)
const sagaStatus = await watchedRedis.hget(`cryptoduels:saga:create-duel:${sagaId}`, "status")
if (sagaStatus !== "PENDING") { await watchedRedis.unwatch(); return }
const result = await watchedRedis.multi().hset(...).exec()
// result === null if key changed between WATCH and EXEC (retry)
```

Use MULTI/EXEC when: updating two related keys that must stay consistent. For single-key atomicity (lock acquisition), `SET NX EX` is sufficient — see `concurrency-patterns`.

### Hash Field-Level TTL (Redis 8.0+ — **disponible** en producción 8.2.11) — `HGETEX` / `HSETEX` / `HGETDEL` / `HEXPIRE` / `HEXPIREAT` / `HEXPIRETIME`

Antes de Redis 8, TTL aplicaba a toda la key. Ahora cada campo puede tener TTL independiente (`HEXPIRE` en ioredis 5.10.0+). Ideal para matchmaking queues con expiracion por jugador y sesiones con campos de vida util variable:

| Comando | Operacion | Caso de uso en CryptoDuels |
|---------|-----------|---------------------------|
| `HSETEX key EX s FIELDS n f v` | SET campo + TTL atomico | OTP, temp_token expirable |
| `HGETEX key EX s FIELDS n f` | GET + refresh TTL atomico | Sliding session (address, role) |
| `HGETDEL key FIELDS n f` | GET + DELETE atomico | Consume-once (nonce SIWE, OTP) |
| `HEXPIRE key EX s FIELDS n f` | TTL atomico a campos existentes | Matchmaking queue per-player |
| `HEXPIREAT key UNIX_TIMESTAMP FIELDS n f` | TTL desde timestamp absoluto | Scheduled cleanup (reconstruccion al restart) |
| `HEXPIRETIME key FIELDS n f` | Leer TTL restante de campos | Debug/observacion (SLO match wait) |

**Patron**: `address`, `role` sin TTL + `otp`, `temp_token` con TTL corto en el mismo hash — elimina Lua script de atomicidad. Cola de matchmaking: **no** uses `HEXPIRE` sobre la cola — la cola es un ZSET sin TTL por diseno (expirar la clave borra a los jugadores vivos que la comparten); el TTL vive por jugador en `cryptoduels:mm:player:{addr}` (600 s, REDIS-KEYSPACE.md). ioredis v5.4.0+ via `.call()`. Ejemplo: `references/redis-examples.md` → `session-fieldttl.ts` (ejemplo generico: no corresponde a ninguna clave real del worker).

---

## 8. Streams — Outbox (estado real: productor sin consumer group)

Redis Streams = log durable ordenado con consumer groups. **CryptoDuels escribe un outbox en `ws:outbox`** (`apps/worker/src/Notifications/outbox.ts`) para no perder la notificacion de un evento on-chain si el broadcast WS falla. Estado medido hoy, sin adornos:

| Pieza | Realidad en el repo |
|---|---|
| Productor | `enqueueNotification`: `SET ws:processed:{txHash}:{logIndex} NX EX 86400` como claim de idempotencia, y si gana hace `XADD ws:outbox * <fields>` |
| `MAXLEN` | **Ninguno.** El `XADD` no trimea: el stream crece mientras el proceso viva |
| Consumer group | **Ninguno.** No hay `XGROUP`/`XREADGROUP` en el worker; nadie drena `ws:outbox` |
| Trim | No hay `XTRIM` ni `XDELEX` |

**Consecuencia operativa**: `ws:outbox` es una clave sin TTL y sin consumidor, exactamente el patron de "crece hasta llenar `maxmemory`" que §10 prohibe. Al estar `maxmemory-policy noeviction`, la memoria llena se convierte en **escrituras fallidas**, y la primera que falle sera `SET` de un claim o un `ZADD` de matchmaking, no el `XADD`. Antes de escalar: o se drena con consumer group, o se pone `MAXLEN ~ <N>` en el `XADD`. Un solo `XADD` con trim es una linea; un consumer group es trabajo de diseno.

Reglas para cuando se cablee el consumidor (detalle en `references/streams-cluster.md`):
- **Two-phase startup**: `XREADGROUP ... 0` para drenar el PEL propio ANTES de leer `>` (mensajes nuevos). Saltarlo = mensajes pendientes nunca se procesan.
- **Janitor con XAUTOCLAIM**: background loop por consumer reclama mensajes huerfanos (idle > 60s) de workers caidos. Redis 8.4+ unifica esto con `XREADGROUP CLAIM <ms>` (no disponible en 8.2.11).
- **Connection pool gotcha**: `BLOCK` bloquea la conexion entera — usa cliente ioredis dedicado para el consumer loop.
- **Trim obligatorio**: `XADD ... MAXLEN ~ N *` (approximate, mucho mas barato).
- **`MAXCOUNT`/`MAXSIZE` en `XREAD`/`XREADGROUP`** ([Redis 8.10](https://redis.io/docs/latest/develop/whats-new/8-10/)): acotan el reply acumulado al drenar. Relevante con miles de eventos backfilled: sin tope, un `XREADGROUP` de un PEL grande devuelve miles de entries en un solo frame y bloquea el event loop del worker (`apps/worker/src` es Node single-thread).
- **Backfill de idempotencia**: `ws:processed:*` ya existe con TTL 24 h; el consumidor debe respetar ese TTL o el dedup se pierde antes que el mensaje.

Comandos: `XADD`, `XGROUP CREATE`, `XREADGROUP`, `XACK`, `XPENDING`, `XAUTOCLAIM`, `XDELEX` (8.2+), `XACKDEL` (8.2+).

---

## 9. Connection Management (ioredis)

```typescript
import { Redis } from "ioredis" // named import (default import deprecated)
// Forma real del worker (apps/worker/src/infra/redis.ts): URL única, no host/port sueltos.

const baseConfig = {
  // family: 0 = dual-stack DNS (IPv6 primero, fallback IPv4). OBLIGATORIO en Railway:
  // su red interna es IPv6-only e ioredis defaultea a family: 4 → ECONNREFUSED/ENOTFOUND.
  family: 0,
  lazyConnect: true,                 // el constructor nunca lanza; conecta al bootstrap
  enableAutoPipelining: true,
  commandTimeout: 3_000,
  blockingTimeout: 30_000,           // ioredis v6: timeout de comandos bloqueantes
  maxRetriesPerRequest: 3,
  retryStrategy(times: number) {
    if (times > 10) return null     // corta: 10 intentos y se declara caido
    return Math.min(times * 200, 5_000)
  },
  reconnectOnError: (err: Error) => err.message.includes("READONLY"), // failover
}

export const redis = new Redis(process.env.REDIS_URL!, baseConfig)
// Sub client: enableAutoPipelining OFF — subscriber mode no batchea
```

**Two clients always**: `redis` for all commands + publish, `redisSub` for subscribe only. En el repo los expone `getRedisClient()` / `getRedisSubscriber()`, ambos singleton con `lazyConnect`. En RESP2 una conexion suscrita no puede ejecutar comandos; en RESP3 (lo que corre hoy, §5) si puede, pero seguimos separando porque un `BLOCK` de consumer loop congelaria el cliente entero.

**`error` handler obligatorio**: sin `.on('error')` un ECONNRESET de ioredis emite un evento no manejado y **tumba el proceso** — con miles de conexiones concurrentes eso es un reinicio por minuto durante un blip de red, no una excepcion rara. Ambos clientes loguean `redis:error` / `redis:subscriber:error`.

> **ioredis 6.1.0+ smart handoffs** (`maintNotifications`, `maintEndpointType`, `maintRelaxedCommandTimeout`/`maintRelaxedSocketTimeout`, [#2165](https://github.com/redis/ioredis/pull/2165)): durante un maintenance window el cliente puede hacer handoff de operaciones in-flight en vez de lanzarlas y reconectar. Útil cuando Railway hace mantenimiento del nodo Redis; solo disponible una vez el install resuelva a 6.1.0 (el pin `^6.0.0` ya lo hace).

> **ioredis v6 breaking:** subscribe debe hacerse desde evento `ready` no `connect`. En v5, `connect` era seguro para subscribe; en v6, el cliente no está listo para operaciones de suscripción hasta el evento `ready`. Patrón correcto: `redis.on('ready', () => { redisSub.subscribe(...) })`. Source: https://github.com/redis/ioredis/wiki/Upgrading-from-v5-to-v6

> **ioredis-mock deprecated**: la libreria de testing (`SamVerschueren/ioredis-mock`) no se mantiene desde 2023 ([registry](https://registry.npmjs.org/ioredis-mock)). Ruta vigente en el repo: **`vi.fn()` factories** para unit tests (el worker inyecta el cliente por constructor, no hace falta mock module-level) y **testcontainers** con Redis real para integration (`*.wire.test.ts`). Ver `vitest-worker-testing`.

Full setup with error handling: `references/redis-examples.md` → `redis-client.ts`

---

## 10. Memory Management

**Rule: every key must have a TTL** — except permanent data (leaderboards, event checkpoints).

### Compact Hashes (Redis 8.8+)

Hashes con schema compartido (mismos campos en múltiples keys) usan un encoding compacto que almacena field names una sola vez en shared schema, reduciendo memoria de hashes en ~15-20%. **Aplica directamente a CryptoDuels**:

| Key prefix | Campos (schema) | Impacto |
|------------|-----------------|---------|
| `cryptoduels:mm:player:{addr}` | `tierId`, `gameType`, `joinedAt` | Una por jugador en cola; mismo schema siempre |
| `cryptoduels:saga:{duelId}` | `status`, `step`, `stepData`, `resolvedAt` | ~500 sagas concurrentes con mismo schema |
| `cryptoduels:rl:{sha256}` | `t`, `c` (GCRA) | Una por clave limitada: miles con mismo schema, y cada campo se repite en todas |
| `cryptoduels:mm:intent:{intentId}` | campos del intent | Alta cardinalidad mientras haya cola |

> **No aplica a `cryptoduels:session:{addr}`**: las sesiones WS viven en un `Map` en memoria del proceso (`apps/worker/src/ws/sessions.ts`), no en Redis. Ese diseño es el que permite notificar solo a la instancia correcta via `worker:notify:{addr}`; si algun dia se mueven a Redis, se evalua compact hashes ahi, no antes.

Con compact hashes: ~15% menos memoria en hashes del worker → mas slots de Redis disponibles para matchmaking queues y caches sin aumentar maxmemory. Solo activo si Railway actualiza a 8.8+. Source: https://github.com/redis/redis/releases/tag/8.8.0 (compact hashes introducidos en 8.8.0).

| Key category | TTL rationale |
|-------------|---------------|
| Nonces | 10 min — SIWE window |
| Sessions | 24 h — re-auth daily |
| Sagas | 1 h after resolve — audit window |
| Cache entries | 5–60 s — data freshness |
| Rate limit counters | GCRA: **deberia ser la ventana**, y hoy **no tiene TTL** (ver §11) — la excepcion no es una decision de diseno, es deuda |
| Locks | 10 s — `SET PX 10000` en `lock:player:{addr}`; cubre join/leave, no una operacion larga |
| Leaderboards | **No TTL** — permanent, append-only |
| Event checkpoints | **No TTL** — permanent, updated not expired |
| `ws:outbox` | **No TTL y sin consumidor** (§8) — la unica clave del keyspace que crece sin freno conocido |

### Eviction policy

```
maxmemory-policy noeviction     # MEDIDO 2026-11-08 en el Redis gestionado de Railway
```

**Medido, no supuesto:** la instancia provisionada tiene `noeviction`, no `allkeys-lru`.
Consecuencia doble: no se pierden claves por evicción silenciosa, pero al llenarse la memoria
las **escrituras fallan** (`OOM command not allowed when used memory > 'maxmemory'`). Un worker
que ignore esos errores deja de persistir sin ruido, así que el path de escritura debe tratar
el OOM como error explícito y alertar — no reintentar en loop.

Con `noeviction`, toda la politica de memoria recae en el codigo: cada familia sin TTL es una
fuga que nadie va a recoger (§8 `ws:outbox`, §11 `cryptoduels:rl:*`). Cambiar la politica es
decision de infraestructura, no del codigo; si se cambiara a `allkeys-lfu` habria que revisar
que ninguna clave permanente (leaderboards, `worker:lastProcessedBlock`) pueda ser evictada.

### Hot key detection (Redis 8.6+)

`HOTKEYS` y comandos asociados detectan keys con trafico desbalanceado (un key recibiendo >X% de operaciones). Util para descubrir contention en `cryptoduels:mm:queue:{tierId}:{game}` si una tier se vuelve cuello de botella, o `lock:player:{addr}` si un player esta atascado en un loop. No disponible en 8.2.11 (runtime actual).

### BACKUP MP-AOF (Redis 8.10+)

BACKUP node-side basado en multi-part AOF (MP-AOF) — Redis 8.10.0 introduce multi-part append-only file para backups distribuidos. **Post-MVP** si usamos replication + backups automatizados: MP-AOF reduce backup window y permite restore granular de sub-sets de logs. No aplica a Railway provisioned (ellos manejan backups). Source: https://github.com/redis/redis/releases/tag/8.10.0

**Railway requirement — MEDIDO 2026-11-08, NO CUMPLIDO**: la instancia provisionada debe
correr ≥8.10.3 para incluir los patches de la serie 8.10.x (8.10.2 CVEs + el fix de cluster
bus de 8.10.3, [release](https://github.com/redis/redis/releases/tag/8.10.3)). **La realidad es
`redis:8.2`**: el despliegue de producción del 2026-10-24 tiene `image: redis:8.2` en sus
metadatos, y la instancia medida del mismo template reporta `redis_version: 8.2.11`. Railway
**no** actualiza solo: el tag está pinneado a la línea 8.2. Verificar post-deploy con
`redis-cli INFO server | grep redis_version`, y tratar la subida de versión como una decisión
con downtime, no como una deriva que se arregla sola. Mientras siga en 8.2.11, todo lo marcado
8.6+/8.8+/8.10+ en este skill es documentación de upgrade, no capacidad disponible.

**Monitor**: `MEMORY USAGE cryptoduels:leaderboard:wins` — sorted sets grow with player count. Redis 8.6 reduce sorted set memory ~30%, asi que 10k players ≈ 350 KB (antes 500 KB). **No activo en 8.2.11**: hoy sigue siendo ~500 KB por cada 10k miembros.

**Claves sin TTL que hoy existen y no son permanentes por diseno**: `ws:outbox` (§8, sin consumidor) y `cryptoduels:mm:duel:{addr}` (declarada sin TTL en REDIS-KEYSPACE.md). Un `SCAN` con `TTL` en revision de capacidad las encuentra primero: `SCAN 0 MATCH cryptoduels:* COUNT 500` + `TTL` sobre la muestra, nunca `KEYS`.

**NEVER use `KEYS *` in production** — it blocks Redis on the full keyspace. Use `SCAN` with a cursor instead.

### 🔴 Security — Redis 8.10.3 (latest estable) y 8.10.2

**2026-10-26**: **8.10.3** corrige un heap buffer overflow al propagar `PUBLISH`/`SPUBLISH` de mas de 4 GB por el cluster bus ([release](https://github.com/redis/redis/releases/tag/8.10.3)). **En single-node (Railway) no es explotable** — no hay cluster bus — pero fija el piso: cualquier plan de Redis Cluster (post-MVP, §5) arranca en >=8.10.3, no en 8.10.2. 8.12 sigue en RC, no adoptar.

**2026-09-17**: Redis 8.10.2 lanzado como security patch (continuation de la serie 8.10.x). Aplica directamente a CryptoDuels porque Railway provisiona Redis y puede actualizar automaticamente. **La instancia de Redis DEBE correr ≥8.10.2**, y ≥8.10.3 si algun dia hay cluster.

| CVE | Vector | Impacto |
|-----|--------|---------|
| CVE-2026-62356 | Heap OOB write en CMSketch RDB loading | Memory corruption |
| CVE-2026-* | OOB en TopK heap cleanup | Crash / RCE |
| CVE-2026-* | Use-after-free en TLS pending-data list | RCE via TLS |
| CVE-2026-* | RDB payload attack con SLOT_INFO slot id inválido → memory corruption → RCE | RCE |
| CVE-2026-* | TLS cert bypass con NUL byte en Common Name → autentica como otro ACL user | Auth bypass |
| CVE-2026-* | Use-after-free en blocked-client list | Crash / RCE |
| CVE-2026-* | 3 vulnerabilities en Vector Sets | Crash / RCE |

**Source**: https://github.com/redis/redis/releases/tag/8.10.2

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

Si se detecta version vulnerable: alertar via error tracking y escalar a Railway support inmediatamente.

---

## 11. Rate Limiting — GCRA (estado real)

El worker limita con **GCRA** (Generic Cell Rate Algorithm) en un solo script Lua atomico, en `apps/worker/src/infra/rate-limit-gateway.ts`. **No** es sliding window log ni token bucket: esos dos aparecen en `references/rate-limiting.md` como comparativa historica, no como codigo.

```
cryptoduels:rl:{sha256(key)}   Hash { t: last_t (epoch ms), c: counter }
```

**Dos capas, dos stores** — y confundirlas rompe el multi-instancia:

| Capa | Store | Alcance | Codigo |
|---|---|---|---|
| Por conexion WS | `WeakMap` en memoria (token bucket por tipo + global 60 msg/min) | Una conexion = una instancia, asi que memoria local es correcta y barata | `apps/worker/src/ws/rate-limiter.ts`, invocado en `server.ts` para `auth:siwe` |
| Cruzando procesos | Redis GCRA | Cualquier clave que deba valer para todas las replicas | `apps/worker/src/infra/rate-limit-gateway.ts`, expuesto como endpoint en `health/server.ts` |

Consecuencia directa: **un limite global por jugador no puede vivir en la capa 1**. Con N replicas, cada una tendria su propio contador y el limite real seria N veces el configurado. El bucket en memoria solo es correcto porque su unidad es la conexion, no el jugador.

Buckets reales (capa 1): `auth` 5 capacidad / 1 tok/s, `queue:join` 3/1, `queue:leave` 3/1, `duel:choose` 2/1, `pong:paddle_input` 40/30, default 10/5; global 60 msg/min por conexion; 3 violaciones → `ws.close(4003)`. `pong:paddle_input` es la excepcion documentada al global: 30 Hz de input excede cualquier cap razonable por minuto, por eso exento.

- `limit` = peticiones por ventana; `period = ceil(windowMs / limit)`; `theta = windowMs`.
- Una peticion pasa si `counter + period <= theta`; `remaining = floor((theta - counter) / period)`; `retryAfterMs` sale del propio script. Un solo `EVAL` decide, aplica y devuelve el veredicto: sin round-trip entre "leer" y "escribir", que es lo que rompe los limitadores hechos a mano bajo concurrencia.
- La clave que el llamador pasa **se hashea con SHA-256** antes de tocar Redis: direcciones de jugador no aparecen en texto plano en el keyspace, y una clave arbitraria del cliente no puede inyectar `:` y escribir fuera de la familia. `createHash` + `createHmac` sobre el payload interno, ambos en `node:crypto`.
- **Fail-open**: si Redis falla, `checkRateLimit` devuelve `allowed: true`, incrementa `ratelimitDegraded` y loguea `ratelimit:degraded`. Un Redis caido relaja el limite; no tumba rutas de usuario. Es la politica opuesta al pub/sub (§5, fail-closed) y es intencional.

**Por que GCRA y no un counter**: con miles de concurrentes por segundo, una ventana fija permite el doble de trafico en el borde entre ventanas (el burst clasico de boundary), y un sliding window log guarda un timestamp por peticion — memoria O(requests). GCRA guarda **dos campos** (`t`, `c`) por clave y no tiene borde explotable: la precision sale del estado acumulado, no del conteo. Coste: una hash de 2 campos por clave limitada.

**`INCREX` (Redis 8.8+) no lo sustituye** ([docs](https://redis.io/docs/latest/commands/increx/)): `INCREX` es un counter con expiracion en una sola llamada — reemplaza el patron `INCR`+`EXPIRE` de ventana fija, que es justo el que GCRA evita. Adoptarlo aqui seria un downgrade de precision, ademas de imposible en 8.2.11.

**Deuda abierta verificada: la hash del GCRA no tiene TTL.** `GCRA_LUA` hace `HSET` de `t` y `c` y nada mas (`rate-limit-gateway.ts:208-209`); no hay `PEXPIRE`. Resultado: una hash de dos campos por cada clave alguna vez limitada, para siempre. Con miles de jugadores diarios son cientos de miles de hashes que nadie vuelve a leer, y `noeviction` (§10) las convierte en escrituras fallidas cuando llenan la memoria. El fix es una linea dentro del mismo script — atomica, sin round-trip extra:

```lua
redis.call('HSET', key, 't', tostring(last_t))
redis.call('HSET', key, 'c', tostring(counter))
redis.call('PEXPIRE', key, theta)   -- el estado completo caduca con la ventana
```

`theta = windowMs`: pasado una ventana sin peticiones, el contador vuelve a cero de todas formas, asi que el TTL no cambia ninguna decision — solo libera memoria. **No** lo hagas con un `expire` desde JS: seria un segundo comando, y entre el `EVALSHA` y el `EXPIRE` una caida de red deja la clave sin TTL otra vez.

**Penalty escalation** (bloqueo progresivo por reincidencia) **no esta implementado** en la capa Redis: no hay contador de violaciones persistido por jugador. Lo unico que existe es el corte de conexion a las 3 violaciones de la capa 1, que se pierde al reconectar. Si se anade, va en su propia familia `cryptoduels:rl:penalty:{sha256}` con TTL, nunca en la hash del GCRA — mezclar estado de decision con estado de castigo hace que un `DEL` de limpieza borre la memoria del abuso.

## Material de referencia

El contenido de profundidad vive en `references/`:

- [`references/11-rate-limiting.md`](references/11-rate-limiting.md) — limites por tipo de mensaje, 12. Cross-Reference Map, 13. Cluster Mode (Post-MVP), 14. Observability — TracingChannel.
- [`references/rate-limiting.md`](references/rate-limiting.md) — comparativa de algoritmos. Corregido 2026-11-17: lo que describe no es lo que corre.
- [`references/streams-cluster.md`](references/streams-cluster.md) — consumer groups y cluster. **Ojo**: su inventario de claves es de diseno; el real es §8 + `docs/product/REDIS-KEYSPACE.md`.
- [`references/redis-examples.md`](references/redis-examples.md) — ejemplos de codigo. Verificar nombres de clave contra `redis-queue-keys.ts` antes de copiar: los ejemplos pueden ir por detras.
