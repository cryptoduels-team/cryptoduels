# redis-patterns — material de referencia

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
| On-chain event checkpoints | `on-chain-event-listener` skill |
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
| `concurrency-patterns` | `.pi/skills/concurrency-patterns` |
| `caching-strategies` | `.pi/skills/caching-strategies` |
| `siwe-authentication` | `.pi/skills/siwe-authentication` |
| `on-chain-event-listener` | `.pi/skills/on-chain-event-listener` |
| `resilience-patterns` | `.pi/skills/resilience-patterns` |
| `ws-protocol` | `.pi/skills/ws-protocol` (when available) |
