# Streams + Cluster Mode — referencia detallada

> Cargar solo cuando: (a) implementando o debugging consumer groups en streams, o (b) preparando migracion a Redis Cluster.

## 1. Streams — Outbox y Consumer Groups

Redis Streams = log durable ordenado con consumer groups. Cada mensaje se acknowledge explicito; sin ACK se puede reclamar a otro consumer. **CryptoDuels usa Streams para el outbox de eventos on-chain** (ver `idempotency-patterns`) — patron exactly-once entre VRF callback → broadcast WS.

| Feature | Set (matchmaking queue) | Stream (outbox/eventos) |
|---------|--------------------------|--------|
| Durabilidad | Ninguna (lost en crash) | Persistente |
| Consumer groups | No | Si (consumidores paralelos) |
| Ack | No | `XACK` requerido |
| Orden | No | FIFO garantizado |
| Complejidad | Baja | Media |

### Two-phase consumer startup (CRITICO)

Cuando un worker arranca o se recupera de crash, NO leer directamente con `>` — primero drenar el PEL (Pending Entries List) propio:

```typescript
// Phase 1: drain PEL — mensajes asignados pero no ACKed
let pending = await redis.xreadgroup(
  "GROUP", "duel-events", consumerId,
  "COUNT", 100, "STREAMS", "duel:outbox", "0"  // "0" = mi PEL
)
// procesar y XACK lo del PEL...

// Phase 2: solo despues, leer mensajes nuevos
const fresh = await redis.xreadgroup(
  "GROUP", "duel-events", consumerId,
  "BLOCK", 5000, "COUNT", 10, "STREAMS", "duel:outbox", ">"  // ">" = nuevos
)
```

Saltar Phase 1 = mensajes pendientes nunca se procesan, lag crece.

### Janitor pattern: XAUTOCLAIM background

Si un worker muere sin XACK, sus mensajes quedan huerfanos en el PEL del consumer caido. Un janitor en cada worker reclama mensajes idle > N segundos:

```typescript
// background loop en cada consumer (cada ~30s)
const [nextId, claimed] = await redis.xautoclaim(
  "duel:outbox", "duel-events", consumerId,
  60000,  // min idle 60s
  "0",    // start from beginning
  "COUNT", 50
)
// procesar `claimed` igual que mensajes normales
```

Redis 8.4 simplifica esto con `XREADGROUP CLAIM <ms>`: lee nuevos Y reclama idle en una sola RT.

### Redis 8.8: XNACK — Liberar mensajes sin ACK

`XNACK` permite a un consumer liberar mensajes del PEL sin reconocerlos, devolviéndolos al grupo para re-delivery. Útil cuando un worker detecta un mensaje que no puede procesar (payload inválido, dependencia caída) sin querer perderlo ni reintentar infinitamente.

```typescript
// Liberar mensajes 1234-0 y 1235-0 de vuelta al grupo para otro consumer
await redis.call(
  "XNACK", "duel:outbox", "duel-events",
  "SILENT",   // SILENT = no error si el ID no existe en el PEL
  "IDS", 2,
  "1234-0", "1235-0",
)
// FAIL: error si algún ID no existe (útil para assertions)
// FATAL: libera Y reclama para re-deliver inmediatamente
```

**Comportamiento por mode:**
| Mode | Comportamiento |
|------|---------------|
| `SILENT` | Ignora IDs que no están en el PEL — idempotente |
| `FAIL` | Error si algún ID no existe en el PEL del consumer |
| `FATAL` | Libera Y re-entrega inmediatamente a otro consumer disponible |

**Pre-8.8**: la única alternativa era `XAUTOCLAIM` con un idle timeout (esperar que el mensaje quede huérfano), lo que introducía latencia artificial. `XNACK` permite liberar inmediatamente cuando el consumer sabe que no puede procesar.

### Redis 8.6 stream idempotency (NEW)

Redis 8.6 anadio dedup nativo en `XADD` para evitar entradas duplicadas en at-least-once delivery. Hasta entonces, dedup sigue siendo responsabilidad del producer (incluir `eventId` en el payload + verificar contra SET de procesados — ver `idempotency-patterns`).

### Redis 8.2: XDELEX y XACKDEL

Control fino de borrado con consumer groups:
- `XDELEX stream ACKED IDS n id1 id2` — borra solo si ya fue ACKed por todos los grupos
- `XACKDEL group IDS n id1 id2` — ACK + delete en una operacion

Util para outbox: tras procesar y broadcast, liberar memoria del stream sin esperar trim.

### Trimming

`XADD stream MAXLEN ~ 100000 *` (approximate trim, mucho mas barato que exact). Sin trim el stream crece infinito.

### Connection pool gotcha

`XREADGROUP ... BLOCK 5000` bloquea la conexion. **Si todos los workers usan el mismo pool con BLOCK, agotan el pool y otros comandos (cache GET, lock SETNX) cuelgan**. Usa una conexion ioredis dedicada para consumer loop, separada de la conexion de comandos generales.

Comandos clave: `XADD`, `XGROUP CREATE`, `XREADGROUP`, `XACK`, `XPENDING`, `XAUTOCLAIM`, `XDELEX` (8.2+), `XACKDEL` (8.2+).

---

## 2. Cluster Mode (Post-MVP)

CryptoDuels v1 corre Redis standalone en Railway. Cuando escalemos vertical (multi-shard) — probablemente nunca antes de mainnet — aplican estas reglas. Documentado para no caer en gotchas al escalar.

### Configuracion ioredis Cluster

```typescript
const cluster = new Redis.Cluster([
  { host: "redis-1", port: 6379 },
  { host: "redis-2", port: 6379 },
  { host: "redis-3", port: 6379 },
], {
  redisOptions: { password: process.env.REDIS_PASSWORD },
  clusterRetryStrategy: (times) => Math.min(times * 100, 3000),
  slotsRefreshInterval: 5000,  // ioredis v5 lo desactiva por default — habilitar explicito
  maxRedirections: 16,
  retryDelayOnFailover: 100,
  shardedSubscribers: true,    // habilitar sharded pub/sub
})
```

**Regla critica**: `retryDelayOnFailover * maxRedirections > cluster-node-timeout` (sino comandos fallan durante failover automatico).

### Hash tags para co-locar keys

Sin hash tags, keys del mismo dominio se distribuyen entre slots distintos → no MULTI, no pipeline, no script Lua sobre el conjunto. Hash tag = `{...}` en el nombre:

```
cryptoduels:saga:{0xabc...}              ← saga state
cryptoduels:lock:player:{0xabc...}        ← lock del mismo player
cryptoduels:session:{0xabc...}            ← session
```

Todos hashean al mismo slot porque comparten `{0xabc...}`. Permite operaciones atomicas sobre keys de un mismo player. Sin hash tag, el lock y la saga del mismo player podrian estar en shards distintos.

### Pipelines en cluster

ioredis crea **un pipeline por nodo** automaticamente — comandos se rutean al nodo correcto. **PERO** todos los comandos dentro de un mismo pipeline para keys de slots diferentes ejecutan en pipelines separados (no atomico entre nodos). Si necesitas atomicidad cross-key, usa hash tags.

### CLUSTER SLOT-STATS (Redis 8.2+)

`CLUSTER SLOT-STATS` da metricas por slot: keys, CPU time, network IO. Util para detectar slots calientes (un player con trafico anomalo creando hot key).

### Sharded Pub/Sub

Ver §5 del SKILL.md principal — usar `SSUBSCRIBE` / `SPUBLISH` en lugar de `SUBSCRIBE` / `PUBLISH` en cluster mode para evitar fan-out global.
