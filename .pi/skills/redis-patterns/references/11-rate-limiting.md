# redis-patterns — material de referencia

> **Corregido 2026-11-17.** La implementacion real es **GCRA** con un unico Lua script en `apps/worker/src/infra/rate-limit-gateway.ts`, clave `cryptoduels:rl:{sha256(key)}`, hash `{ t, c }`, **fail-open** ante error de Redis. Ver §11 del `SKILL.md`. La tabla de abajo que atribuye "GCRA nativo" a Redis 8+ via ioredis es erronea: GCRA no es un comando de Redis, es un algoritmo que el worker implementa en Lua; ioredis no lo expone. Los nombres `rl:*` / `tb:*` / `ip:*:conn` no existen.

## 11. Rate Limiting

Rate limiting en CryptoDuels: un solo algoritmo (GCRA) sobre `cryptoduels:rl:{sha256}`.

| Algorithm | Use | Why |
|-----------|-----|-----|
| GCRA (Lua, `apps/worker/src/infra/rate-limit-gateway.ts`) | Todo | Exacto, memoria constante (2 campos), sin borde de ventana, un solo `EVAL` atomico |

Algoritmos descartados: sliding window log (memoria O(requests)), token bucket (necesita refill y no aporta sobre GCRA), ventana fija (`INCR`+`EXPIRE`, el doble de trafico en el borde), `INCREX` (8.8+, solo resuelve ventana fija).

### Limites reales (corregidos 2026-11-17)

**Capa 1 — por conexion, en memoria** (`apps/worker/src/ws/rate-limiter.ts`): token bucket por tipo de mensaje.

| Bucket | Capacidad | Refill |
|---|---|---|
| `auth` | 5 | 1 tok/s |
| `queue:join` | 3 | 1 tok/s |
| `queue:leave` | 3 | 1 tok/s |
| `duel:choose` | 2 | 1 tok/s |
| `pong:paddle_input` | 40 | 30 tok/s |
| default | 10 | 5 tok/s |
| **global por conexion** | 60 msg/min | 1 tok/s |

3 violaciones → `ws.close(4003)`. `pong:paddle_input` esta exento del global.

**Capa 2 — Redis GCRA** (`cryptoduels:rl:{sha256}`, `infra/rate-limit-gateway.ts`): limit/window los pasa el llamador por peticion; no hay tabla de limites fija en el codigo.

La tabla historica de este archivo (`auth` 3/60s, `join_queue` 5/60s, `tb:{addr}` token bucket global de 30/min burst 10, `ip:{ip}:conn` 100/60s) **no esta implementada**. Las claves `rl:*`, `tb:*`, `ip:*:conn` no existen en el keyspace.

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

ioredis v5.11.0+ expone **TracingChannel** via Node.js `diagnostics_channel` — un mechanismo de observabilidad de zero-cost que permite a error tracking SDKs (Datadog, Honeycomb), OpenTelemetry, y otras herramientas instrumentar actividad de Redis sin monkey-patching.

### Por que TracingChannel importa para CryptoDuels

Matchmaking tick y duel resolution crean traces distribuidos multi-servicio: WS receive → Redis ops → viem → Ronin RPC → VRF callback → WS notify. TracingChannel correlaciona Redis commands dentro de cada trace con latencia por comando, timeout detection, y cross-service span correlation.

**Cuando no hay subscribers**: `diagnostics_channel` NO emite eventos → overhead de CPU/memory = 0.

### Canales disponibles

| Canal | Emited cuando | Payload |
|-------|---------------|---------|
| `ioredis:command` (before/after) | Antes + despues de cada comando | `{ commandName, args, keyPrefix, callback, reply, latency }` |
| `ioredis:batch` (before/after) | Antes + despues de batch commands (pipeline/MULTI) | `{ commands: [{ commandName, args, ... }] }` |
| `ioredis:connect` (before/after) | Lifecycle de conexion | `{ connectionStatus, id }` |

### Integracion con error tracking (SDK genérico)

```typescript
// Tu SDK de error tracking se suscribe a TracingChannel automaticamente.
// Cada command de Redis aparece como span hijos del trace raiz.
```

Solo necesitas inicializar el SDK antes de crear el cliente Redis.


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

**Source**: TracingChannel fue introduced en ioredis v5.11.0 por <https://github.com/redis/ioredis/pull/2089>. Confirmado: TracingChannel soporta instrumentacion por observability SDKs (ej: OTel SDKs), OpenTelemetry, y custom listeners via `diagnostics_channel`. Zero-cost sin subscribers.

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
