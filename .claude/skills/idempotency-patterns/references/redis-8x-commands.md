# Redis 8.x — Comandos de idempotencia (referencia)

> Introducido en el refresh 2026-05-29. Prerequisito: Redis 8.6+ para `IDMP`, Redis 8.8+ para `INCREX`.
> Stack actual del proyecto usa ioredis 5.x; comandos nuevos requieren `redis.call(...)` o upgrade a ioredis 6.x con soporte nativo.

## INCREX (Redis 8.8) — Contador atómico con TTL y bounds

`INCREX` combina `INCR` + `INCRBY` + bounds opcionales + expiración en un solo comando atómico. No requiere Lua script.

**Sintaxis**: `INCREX key increment [BYFLOAT] [ENX | EX seconds | EXAT timestamp | PX ms | PXAT ms] [LBOUND lb] [UBOUND ub] [SATURATE]`

**Devuelve**: array de dos elementos `[new_value, actual_increment]`.

- `ENX`: fija TTL solo si la clave **no tiene** TTL activo — garantiza que la ventana de rate limiting no se reinicia en cada incremento.
- `UBOUND n`: si el resultado superaría `n`, el incremento no se aplica y devuelve `[current_value, 0]`. Con `SATURATE`, se clampea al bound en lugar de rechazar.

### Caso de uso: rate limiting de retries del operator wallet

```typescript
// apps/worker/src/operator/nonce-queue.ts
// Limitar reintentos de tx fallidas por playerId (max 5 en 5 min)
async function checkRetryAllowed(playerId: string): Promise<boolean> {
  const [_count, increment] = await redis.call(
    'INCREX', `retry:${playerId}`, 1,
    'ENX', 'EX', 300,   // ventana de 5 min; TTL solo se fija la primera vez
    'UBOUND', 5,        // máx 5 retries; increment=0 si ya en el límite
  ) as [number, number]

  return increment > 0   // false = límite alcanzado
}
```

**Comparación con INCR + EXPIRE separados**:
```typescript
// ANTIGUO — bug potencial: si el worker crashea entre INCR y EXPIRE,
// la clave queda sin TTL (deadlock permanente)
await redis.incr(key)
await redis.expire(key, 300)

// NUEVO con INCREX — atómico, sin race condition
await redis.call('INCREX', key, 1, 'ENX', 'EX', 300, 'UBOUND', 5)
```

> **Para dedup de eventos y WS**: continúa usando `SET NX EX`. `INCREX` es para rate limiting / contadores acotados, no para locks idempotentes.

---

## Redis Streams IDMP / IDMPAUTO (Redis 8.6) — Dedup nativa de productores

Desde Redis 8.6, `XADD` acepta un par `(pid, iid)` para deduplicar entradas en el lado del productor. Si `pid + iid` ya se procesó dentro de la ventana configurada, `XADD` devuelve el ID de la entrada original en lugar de crear una nueva.

- `IDMP pid iid`: el productor proporciona su propio ID idempotente. Si `pid + iid` ya existe → devuelve ID original.
- `IDMPAUTO pid`: Redis genera el `iid` basado en el contenido del mensaje.

### Patrón Outbox con dedup nativa (Redis 8.6+)

```typescript
// apps/worker/src/notifications/outbox.ts
// Versión simplificada vs el patrón SETNX + XADD actual

const OUTBOX_KEY = 'ws:outbox'

async function enqueueWsNotificationV2(event: DuelResolvedEvent) {
  const pid = process.env.WORKER_ID ?? 'worker-1'           // producer ID estable
  const iid = `${event.transactionHash}:${event.logIndex}`  // idempotent ID único on-chain

  // XADD con IDMP: si (pid, iid) ya existe, devuelve ID original sin insertar duplicado
  // Elimina la necesidad del SET NX EX previo en ws:processed
  const entryId = await redis.call(
    'XADD', OUTBOX_KEY,
    'IDMP', pid, iid,
    '*',
    'duelId', event.duelId.toString(),
    'winner', event.winner,
    'prize', event.prize.toString(),
  ) as string

  return entryId  // ID original si era duplicado, nuevo ID si era fresco
}
```

### Configurar ventana de dedup por stream

```bash
# Configurar antes de usar el stream (o al crearlo)
XCFGSET ws:outbox IDMP-DURATION 86400  # retener iids 24h (max 86400s)
XCFGSET ws:outbox IDMP-MAXSIZE 10000   # máx 10K iids por productor
```

### Comparación con patrón actual del proyecto

| Aspecto | Patrón actual (Redis 7.x) | Con IDMP (Redis 8.6+) |
|---------|--------------------------|----------------------|
| Dedup command | `SET ws:processed:txHash:logIndex NX EX 86400` | Integrado en `XADD IDMP` |
| Atomicidad | 2 comandos (SETNX + XADD) | 1 comando |
| Race condition | Mínima (SETNX es atómico) | Ninguna |
| Prerequisito | Redis 7.x+ | Redis 8.6+ |
| Migración | — | Eliminar `ws:processed` prefix |

**Prerequisito de migración**: actualizar a Redis 8.6+ en Railway. En tanto, el patrón SETNX+XADD actual sigue siendo correcto y sin bugs.

### Persistencia de iids tras restart

Los pares `(pid, iid)` persisten en RDB/AOF. Usar el mismo `pid` tras restart para mantener la ventana de dedup activa.

---

## Fuentes

- [INCREX | Redis Docs](https://redis.io/docs/latest/commands/increx/)
- [Idempotent message processing | Redis Streams Docs](https://redis.io/docs/latest/develop/data-types/streams/idempotency/)
- [Announcing Redis 8.6](https://redis.io/blog/announcing-redis-86-performance-improvements-streams/)
- [Data deduplication with Redis](https://redis.io/tutorials/data-deduplication-with-redis/)
