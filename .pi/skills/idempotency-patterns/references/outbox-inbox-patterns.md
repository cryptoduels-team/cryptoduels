# Outbox / Inbox Pattern (eventos on-chain → WebSocket)

Cuando el worker detecta `DuelResolved` on-chain y debe notificar a los jugadores via WS, el flujo tiene un **dual-write problem**: actualizar estado interno + push WS NO son atomicos. Si el push WS falla, el cliente nunca sabe el resultado.

## Patron Outbox (productor de notificaciones)

```typescript
// apps/worker/src/notifications/outbox.ts
// 1. Worker observa DuelResolved on-chain (idempotente via blockNumber + logIndex)
// 2. Insert atomico en Redis Stream "ws:outbox" con clave dedup = txHash:logIndex
// 3. Push WS lee del stream y entrega
// 4. Si push falla, mensaje queda en stream para retry

const OUTBOX_KEY = 'ws:outbox'
const PROCESSED_KEY = 'ws:processed'

async function enqueueWsNotification(event: DuelResolvedEvent) {
  // Idempotency key: txHash + logIndex es unico on-chain
  const dedupKey = `${event.transactionHash}:${event.logIndex}`

  // SETNX para evitar enqueue duplicado del mismo evento
  const claimed = await redis.set(`${PROCESSED_KEY}:${dedupKey}`, '1', 'EX', 86400, 'NX')
  if (!claimed) return  // Ya procesado

  await redis.xadd(OUTBOX_KEY, '*',
    'dedupKey', dedupKey,
    'duelId', event.duelId.toString(),
    'winner', event.winner,
    'prize', event.prize.toString(),
  )
}
```

## Patron Inbox (consumidor cliente WS)

```typescript
// apps/web/src/lib/ws-inbox.ts
// Cliente mantiene set de correlationIds + dedupKeys recibidos en sessionStorage.
// Si llega un mensaje con dedupKey ya visto, ignora.

const seenKeys = new Set<string>(JSON.parse(sessionStorage.getItem('ws:seen') ?? '[]'))

function onWsMessage(msg: WsMessage) {
  const dedupKey = msg.payload.dedupKey ?? msg.correlationId
  if (seenKeys.has(dedupKey)) return  // Duplicate, ignored

  seenKeys.add(dedupKey)
  // LRU: limit to 1000 keys
  if (seenKeys.size > 1000) {
    const keys = [...seenKeys]
    seenKeys.clear()
    keys.slice(-500).forEach(k => seenKeys.add(k))
  }
  sessionStorage.setItem('ws:seen', JSON.stringify([...seenKeys]))

  dispatch(msg)
}
```

**Por que Outbox + Inbox**: end-to-end exactly-once. Outbox garantiza que el evento se entrega al menos una vez (durable en Redis Stream); Inbox descarta duplicados en el cliente. Combinado con `DuelStatus` on-chain, hay **3 capas defensivas**.

Fuentes: [Transactional Outbox Pattern](https://james-carr.org/posts/2026-01-15-transactional-outbox-pattern/), [Exactly-once Delivery (OneUptime, 2026)](https://oneuptime.com/blog/post/2026-01-30-exactly-once-delivery/view).
