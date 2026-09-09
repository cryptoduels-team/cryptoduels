# Exactly-Once Effects + Outbox (Recovery-Safe)

> Lazy-load: only read this file when implementing the dedupe inbox, atomic checkpoint+state pattern, or outbox via Redis Streams.

**Premisa**: exactly-once *delivery* es imposible en sistemas distribuidos (Two Generals Problem). Lo que sí se puede garantizar son **exactly-once effects** — el efecto de negocio (acreditar pot, marcar duelo resuelto) ocurre una sola vez, aunque el evento se reentregue N veces.

## Receta CryptoDuels — 3 capas idempotentes

1. **Dedupe inbox** — al recibir un log on-chain (replay o WS), check `processed:{txHash}:{logIndex}` en Redis antes de procesar. Si existe → skip.
2. **State updates idempotentes** — `Map.set(duelId, ...)` y `Map.delete(duelId)` son naturalmente idempotentes. Para Redis, `SET` (no `INCR`/`SADD` sin check).
3. **Outbox pattern** para side-effects (notificaciones WS, métricas) — escribir el efecto en Redis Stream `outbox:notifications` *en la misma transacción* que el state update; consumer aparte despacha.

```typescript
const DEDUPE_TTL_SECONDS = 86400; // 24h — cubre la ventana máxima de replay

async function processLogIdempotent(
  redis: Redis,
  log: Log,
  handler: (l: Log) => Promise<void>
) {
  const key = `processed:${log.transactionHash}:${log.logIndex}`;
  // SET NX → solo si no existe; devuelve 'OK' o null
  const acquired = await redis.set(key, '1', 'EX', DEDUPE_TTL_SECONDS, 'NX');
  if (!acquired) {
    return; // ya procesado — skip silencioso
  }
  await handler(log);
}
```

## Atomic checkpoint+state (patrón Envio)

Persistir el `lastBlock` checkpoint *junto con* el state update en una sola transacción evita la divergencia clásica donde el state se actualiza pero el checkpoint no, causando reproceso al reiniciar. En Redis: usar `MULTI/EXEC` (pipeline transaccional):

```typescript
const tx = redis.multi();
tx.hset(`duel:${duelId}`, 'status', 'RESOLVED', 'winner', winner);
tx.set(CHECKPOINT_KEY, blockNumber.toString());
tx.set(`processed:${txHash}:${logIndex}`, '1', 'EX', DEDUPE_TTL_SECONDS);
await tx.exec(); // todo o nada
```

**Nota Redis MULTI**: no es full ACID (no rollback en errores de runtime), pero garantiza atomicidad de comando — todos los comandos se ejecutan o ninguno (en la práctica del flow normal).

## Outbox via Redis Streams (recovery-safe notifications)

Producer escribe la notificación en el stream durante el handler (replay o WS). Consumer worker (separate process, restartable) la procesa con consumer groups. Si el consumer crashea, **XAUTOCLAIM** (Redis 6.2+) rescata mensajes huérfanos.

```typescript
// Producer (durante replay o WS handler)
await redis.xadd(
  'outbox:notifications',
  '*',
  'type', 'duel_resolved',
  'duelId', duelId,
  'winner', winner
);

// Consumer worker (separate process, restartable)
// XAUTOCLAIM rescata mensajes huérfanos de consumers caídos
const claimed = await redis.xautoclaim(
  'outbox:notifications',
  'notify-group',
  'worker-1',
  60_000, // min idle ms — claim tras 60s sin ack
  '0',    // start cursor
  'COUNT', 100
);
// Procesar claimed[1] (entries) → ack con XACK
```

## Dedupe TTL — por qué 24h

- Cubre el peor caso de full rebuild post-deploy (~2h replay).
- Cubre reorgs (~minutos pre-L2, ~30 min post-L2 hasta `finalized`).
- Cubre Railway pod swap + Redis fail-over.
- Más allá de 24h: el evento ya está en `safe`/`finalized` block tag → reorg imposible → no puede llegar duplicado.

Si necesitas TTL más largo (auditoría), usa una segunda key `processed:audit:{txHash}:{logIndex}` sin TTL en una DB persistente — no Redis.

## Anti-patrones

| Anti-pattern | Por qué falla |
|---|---|
| Confiar en exactly-once delivery del provider RPC | Imposible matemáticamente; mode switches WS↔HTTP crean overlap |
| Dedupe key sin `logIndex` | Una tx puede emitir N eventos del mismo tipo |
| Dedupe sin TTL | Redis crece sin límite |
| Outbox vía pub/sub en lugar de Streams | Pub/sub es fire-and-forget; sin durabilidad ni replay |
| State update SIN checkpoint atómico | Crash entre los 2 → reproceso al reiniciar → posible doble efecto si el state update no es 100% idempotente |
| `INCR` o `SADD` como state update | No idempotente; reproceso suma de más |

## Referencias cruzadas

- `idempotency-patterns` — patrón completo (productor/consumidor, idempotency keys, retry policies)
- `redis-patterns` — Streams, consumer groups, PEL, XAUTOCLAIM, XINFO
- `on-chain-event-listener` — punto de entrada donde se aplica la dedupe key
