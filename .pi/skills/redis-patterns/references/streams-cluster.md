# Streams + Cluster Mode — referencia detallada

> Cargar solo cuando: (a) implementando o debugging consumer groups en streams, o (b) preparando migracion a Redis Cluster.
>
> **Corregido 2026-11-17 contra el codigo real**: hoy el outbox `ws:outbox` (`apps/worker/src/Notifications/outbox.ts`) tiene **productor solamente** — `XADD` sin `MAXLEN`, sin `XGROUP`, sin consumidor. Todo lo de consumer groups aqui es el plan a implementar, no una descripcion del worker. La seccion de Cluster es post-MVP: la instancia real es single-node `redis:8.2.11`.

## 1. Streams — Outbox y Consumer Groups

Redis Streams = log durable ordenado con consumer groups. Cada mensaje se acknowledge explicito; sin ACK se puede reclamar a otro consumer. **CryptoDuels escribe el outbox de eventos on-chain en `ws:outbox`** (ver `idempotency-patterns`) — el objetivo es exactly-once entre VRF callback → broadcast WS, pero falta el consumidor.

| Feature | Sorted set (matchmaking queue) | Stream (outbox/eventos) |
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
lock:player:{0xabc...}                   ← lock del mismo player (prefijo real, no cryptoduels:*)
cryptoduels:mm:player:{0xabc...}         ← estado en cola del mismo player
```

> Las sesiones WS **no** estan en Redis: viven en un `Map` del proceso (`apps/worker/src/ws/sessions.ts`). No hay `cryptoduels:session:*` que co-locar.

Todos hashean al mismo slot porque comparten `{0xabc...}`. Permite operaciones atomicas sobre keys de un mismo player. Sin hash tag, el lock y la saga del mismo player podrian estar en shards distintos. En single-node (hoy) el hash tag no hace nada; se anade el dia que haya cluster, no antes — YAGNI.

### Pipelines en cluster

ioredis crea **un pipeline por nodo** automaticamente — comandos se rutean al nodo correcto. **PERO** todos los comandos dentro de un mismo pipeline para keys de slots diferentes ejecutan en pipelines separados (no atomico entre nodos). Si necesitas atomicidad cross-key, usa hash tags.

### CLUSTER SLOT-STATS (Redis 8.2+)

`CLUSTER SLOT-STATS` da metricas por slot: keys, CPU time, network IO. Util para detectar slots calientes (un player con trafico anomalo creando hot key).

### Sharded Pub/Sub

Ver §5 del SKILL.md principal — usar `SSUBSCRIBE` / `SPUBLISH` en lugar de `SUBSCRIBE` / `PUBLISH` en cluster mode para evitar fan-out global.
