---
name: idempotency-patterns
description: Patrones de idempotencia para operaciones on-chain, VRF callbacks, y WebSocket handlers en TypeScript. Exactly-once semantics, deduplicacion, retry-safe operations.
trigger: "cuando implementes idempotencia, deduplicacion, retry-safe, o exactly-once semantics"
scope: shared
auto_invoke:
  - "implementar idempotencia"
  - "disenar operaciones retry-safe"
  - "deduplicar VRF callbacks"
  - "exactly-once en WebSocket handlers"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/stripe-pattern.md` — load only when implementing idempotency key patterns inspired by Stripe's API design
> - `examples/idempotency-examples.md` — load only when the user asks for concrete code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-01. Stack: Solidity 0.8.28 (Hardhat 3), Node.js worker (viem 2.21.0 + ioredis), frontend (viem 2.47.5), Ronin VRF nativo. Adaptado a CryptoDuels.
>
> **Refresh 2026-05-01**: añadidas secciones WS message dedup (correlationId), viem 2.x `createNonceManager` nativo como alternativa al `async-mutex` manual, Outbox/Inbox pattern para eventos on-chain → WS, EIP-3009 nonces para replay protection permanente. Sub-files Python en `references/` y `examples/` siguen siendo conceptualmente válidos pero el stack del proyecto es TypeScript — adaptar al portarlos.

# Idempotency Patterns

Patrones para garantizar que operaciones pueden reintentarse sin efectos secundarios no deseados.

### Aplicabilidad en CryptoDuels

| Operacion | Necesita idempotency? | Razon |
|-----------|:---------------------:|-------|
| `ACTIVE → RESOLVED` (VRF callback) | SI | Late callback duplicada = doble pago al ganador |
| `createDuel` (operator tx) | SI | Retry de tx no debe crear 2 duelos |
| `withdraw` (player) | SI | Re-envio no debe duplicar transferencia |
| Matchmaking (join queue) | Recomendado | Retry del WS no debe crear entradas duplicadas |
| Lectura (balances, history) | NO | Naturalmente idempotente |

## Idempotency Key Generation

Hash determinista SHA-256 con `node:crypto`. Misma entrada = misma clave siempre.

```typescript
// apps/worker/src/lib/idempotency.ts
import { createHash } from 'node:crypto'

/** Genera clave de idempotencia determinista. */
export function generateIdempotencyKey(opts: {
  entityId: string
  action: string
  params?: Record<string, unknown>
}): string {
  let content = `${opts.entityId}:${opts.action}`
  if (opts.params) {
    const sorted = JSON.stringify(opts.params, Object.keys(opts.params).sort())
    content += `:${sorted}`
  }
  return createHash('sha256').update(content).digest('hex').slice(0, 32)
}

// Ejemplo
const key = generateIdempotencyKey({
  entityId: 'duel-42',
  action: 'resolve',
  params: { winner: '0xabc...', seed: '12345' },
})
```

## On-Chain Idempotency (Smart Contract)

El contrato CryptoDuelsVault tiene idempotencia nativa via `DuelStatus`:

```solidity
// contracts/src/CryptoDuelsVault.sol
function _fulfillRandomSeed(bytes32 requestId, uint256 randomSeed) internal override {
    uint256 duelId = requestIdToDuelId[requestId];
    Duel storage duel = duels[duelId];

    // IDEMPOTENCY: solo procesar si el duelo sigue ACTIVE
    if (duel.status != DuelStatus.ACTIVE) return; // Late/duplicate callback — silently ignore

    // Resolver el duelo
    address winner = GameResolver.resolve(duel.gameType, randomSeed, duel.player1, duel.player2);
    duel.status = DuelStatus.RESOLVED;
    duel.winner = winner;

    // Transferir prize (fee ya descontado en createDuel)
    uint256 prize = duel.amount * 2 - duel.fee;
    balances[winner] += prize;

    emit DuelResolved(duelId, winner, prize);
}
```

**Propiedad clave**: `DuelStatus.ACTIVE` es el guard. Una vez resuelto, callbacks duplicadas son no-ops.

## Redis-Backed Idempotency (Worker)

Para operaciones del worker que no son atomicas on-chain:

```typescript
// apps/worker/src/lib/with-idempotency.ts
import { Redis } from 'ioredis'

const redis = new Redis(process.env.REDIS_URL!)
const PREFIX = 'idem:'

interface IdempotencyOptions {
  ttlSeconds?: number   // Default: 3600 (1h)
}

/**
 * Execute an operation idempotently using Redis as dedup store.
 * Pattern: SET NX (atomic claim) → execute → keep key as proof.
 * If key exists → operation already processed, return cached result.
 */
export async function withIdempotency<T>(
  key: string,
  handler: () => Promise<T>,
  options: IdempotencyOptions = {},
): Promise<{ result: T; wasDuplicate: boolean }> {
  const { ttlSeconds = 3600 } = options
  const cacheKey = `${PREFIX}${key}`

  // Check for cached result
  const cached = await redis.get(cacheKey)
  if (cached) {
    return { result: JSON.parse(cached), wasDuplicate: true }
  }

  // Atomic claim with SET NX (prevents race conditions)
  const claimed = await redis.set(cacheKey, JSON.stringify({ processing: true }), 'EX', 60, 'NX')
  if (!claimed) {
    // Another worker is processing this — wait and return
    await new Promise(r => setTimeout(r, 1000))
    const result = await redis.get(cacheKey)
    if (result) return { result: JSON.parse(result), wasDuplicate: true }
    throw new Error(`Idempotency key ${key} claimed but no result after wait`)
  }

  try {
    const result = await handler()
    // Store result with TTL
    await redis.set(cacheKey, JSON.stringify(result), 'EX', ttlSeconds)
    return { result, wasDuplicate: false }
  } catch (error) {
    // Delete claim to allow retry
    await redis.del(cacheKey)
    throw error
  }
}
```

### Uso en VRF callback handler

```typescript
// apps/worker/src/handlers/vrf-callback.ts
import { withIdempotency, generateIdempotencyKey } from '../lib/idempotency'

async function handleVRFCallback(requestId: string, randomSeed: bigint) {
  const key = generateIdempotencyKey({
    entityId: requestId,
    action: 'vrf_callback',
    params: { seed: randomSeed.toString() },
  })

  const { result, wasDuplicate } = await withIdempotency(key, async () => {
    // On-chain the contract also checks DuelStatus.ACTIVE — defense in depth
    const duelId = await vaultContract.read.requestIdToDuelId([requestId])
    const duel = await vaultContract.read.duels([duelId])

    if (duel.status !== DuelStatus.ACTIVE) {
      return { duelId: duelId.toString(), skipped: true, reason: 'not_active' }
    }

    // The contract handles the resolution atomically
    // Worker just needs to notify players via WebSocket
    notifyDuelResolved(duelId, duel)
    return { duelId: duelId.toString(), resolved: true }
  })

  if (wasDuplicate) {
    logger.info('Duplicate VRF callback ignored', { requestId })
  }
}
```

## Operator Nonce Queue (Transaction Idempotency)

El operator envia transacciones on-chain — para evitar nonce collisions y duplicados, dos opciones:

- **Opcion A (recomendada)**: viem 2.x `nonceManager` nativo (>= 2.16). Account-level, automatico, in-memory.
- **Opcion B**: Mutex manual con `async-mutex` cuando necesitas control total (reset on failure, instrumentacion custom).

Tradeoff clave: viem nativo es in-memory; si necesitas persistencia entre restarts del worker (multi-instance), combinar con Redis INCR — ver skill `operator-wallet-management`.

> Ver detalle completo (ambas implementaciones, codigo) en `references/viem-nonce-manager.md`.

## WebSocket Message Dedup (correlationId)

Los WS no garantizan exactly-once: reconexion + replay del cliente, broker re-delivery, o doble handler en el server pueden duplicar mensajes. Para CryptoDuels (joinQueue, leaveQueue, ackResolve), enforce idempotencia con `correlationId` por mensaje.

### Envelope con correlationId

```typescript
// packages/shared/src/ws-protocol.ts
export interface WsMessage<T = unknown> {
  type: string
  version: number
  correlationId: string  // UUIDv4 generado por el cliente — clave de idempotencia
  timestamp: number
  payload: T
}
```

### Server-side enforcement (worker)

```typescript
// apps/worker/src/ws/dedup.ts
import { Redis } from 'ioredis'

const redis = new Redis(process.env.REDIS_URL!)
const WS_DEDUP_PREFIX = 'ws:dedup:'
const WS_DEDUP_TTL = 300  // 5 min — ventana suficiente para reconnect

/**
 * Returns true if message is a duplicate (already seen).
 * Uses SET NX with TTL — atomic claim per correlationId.
 */
export async function isDuplicateWsMessage(
  playerId: string,
  correlationId: string,
): Promise<boolean> {
  const key = `${WS_DEDUP_PREFIX}${playerId}:${correlationId}`
  const claimed = await redis.set(key, '1', 'EX', WS_DEDUP_TTL, 'NX')
  return claimed === null  // null = key already exists = duplicate
}

// Uso en handler
async function handleWsMessage(ws: WebSocket, raw: string) {
  const msg: WsMessage = JSON.parse(raw)
  const playerId = ws.playerId  // resuelto post-SIWE

  if (await isDuplicateWsMessage(playerId, msg.correlationId)) {
    logger.info('Duplicate WS message ignored', {
      playerId, correlationId: msg.correlationId, type: msg.type,
    })
    // Opcional: re-emitir respuesta cacheada (vease siguiente seccion)
    return
  }

  await dispatch(msg, ws)
}
```

**Scope clave**: `${playerId}:${correlationId}`. NUNCA usar solo `correlationId` global — colisiones entre clientes.

### Cachear respuestas (opcional, recomendado para `joinQueue`)

```typescript
// apps/worker/src/ws/dedup.ts
const WS_RESPONSE_PREFIX = 'ws:resp:'

export async function getCachedWsResponse(
  playerId: string,
  correlationId: string,
): Promise<WsMessage | null> {
  const cached = await redis.get(`${WS_RESPONSE_PREFIX}${playerId}:${correlationId}`)
  return cached ? JSON.parse(cached) : null
}

export async function cacheWsResponse(
  playerId: string,
  correlationId: string,
  response: WsMessage,
): Promise<void> {
  await redis.set(
    `${WS_RESPONSE_PREFIX}${playerId}:${correlationId}`,
    JSON.stringify(response),
    'EX', WS_DEDUP_TTL,
  )
}

// Handler con response replay
async function handleWsMessage(ws: WebSocket, raw: string) {
  const msg: WsMessage = JSON.parse(raw)
  const playerId = ws.playerId

  // Si es duplicado, replay de la respuesta original
  const cached = await getCachedWsResponse(playerId, msg.correlationId)
  if (cached) {
    ws.send(JSON.stringify({ ...cached, replayed: true }))
    return
  }

  // Claim + procesar
  if (await isDuplicateWsMessage(playerId, msg.correlationId)) {
    return  // En proceso por otra request — el cliente reintentara
  }

  const response = await dispatch(msg, ws)
  await cacheWsResponse(playerId, msg.correlationId, response)
  ws.send(JSON.stringify(response))
}
```

**Por que esto importa en CryptoDuels**: si `joinQueue` se duplica por reconnect, el jugador podria entrar a 2 colas y crear 2 duelos con el mismo opponent. Con dedup + response replay, el segundo `joinQueue` retorna la misma `queuePosition` que el primero — semantica idempotente exacta.

Ver tambien: `message-protocol-design`, `ws-protocol`, `websocket-client-react`.

## Key Decisions

| Aspecto | Recomendacion | Razon |
|---------|---------------|-------|
| Key generation | Hash determinista SHA-256 | Misma entrada = misma clave siempre |
| Storage | Redis (worker) + on-chain status (contract) | Redis para velocidad, contract para durabilidad |
| TTL | 1-24 horas (Redis) | Balance almacenamiento vs ventana de replay |
| Lock strategy | Redis SET NX (worker), DuelStatus check (contract) | Maneja race conditions sin locks distribuidos |
| Response caching | Solo operaciones exitosas | Errores deben poder reintentarse |
| Defense in depth | Worker dedup + contract status check | Doble barrera contra duplicados |

## Anti-Patterns (PROHIBIDO)

```typescript
// NUNCA usar claves no-deterministas
const bad1 = () => crypto.randomUUID()           // Diferente cada vez!

// NUNCA incluir timestamps en claves
const bad2 = (id: string) => `${id}:${Date.now()}`  // Timestamp varia!

// NUNCA check-then-act sin locking
async function bad3(duelId: bigint) {
  const duel = await vaultContract.read.duels([duelId])
  if (duel.status === DuelStatus.ACTIVE) {  // Race condition entre check y act!
    await resolve(duelId)
  }
}

// NUNCA omitir idempotencia en operaciones financieras (prize distribution)
async function bad4(requestId: string, seed: bigint) {
  await distributePrize(requestId, seed)  // Retry = premio doble!
}

// NUNCA cachear errores
if (failed) {
  await redis.set(cacheKey, errorResult)  // Errores deben poder reintentarse
}
```

## Anti-patrones

- **NO usar catch-all para discriminar Redis errors** — Un `catch` que asume "key exists = duplicado" para CUALQUIER error de Redis silencia fallos de infraestructura (connection timeout, pool exhaustion). Fix: verificar error type antes de marcar como duplicado; otros errores → degradacion graceful.

## Outbox / Inbox Pattern (eventos on-chain → WebSocket)

Cuando el worker detecta `DuelResolved` on-chain y debe notificar a los jugadores via WS, el flujo tiene un **dual-write problem**: actualizar estado interno + push WS NO son atomicos. Si el push WS falla, el cliente nunca sabe el resultado.

- **Outbox (worker)**: clave dedup `txHash:logIndex`, persistido en Redis Stream `ws:outbox` con SETNX antes de enqueue. Si push WS falla, el mensaje queda en stream para retry.
- **Inbox (cliente)**: set de `dedupKey`/`correlationId` en `sessionStorage`, LRU 1000 keys. Mensajes con dedupKey ya visto se descartan.

**Resultado**: end-to-end exactly-once. Outbox garantiza at-least-once durable; Inbox descarta duplicados. Combinado con `DuelStatus` on-chain, hay **3 capas defensivas**.

> Ver detalle completo (codigo Outbox + Inbox, fuentes) en `references/outbox-inbox-patterns.md`.

## Replay Protection On-Chain (post-MVP) y Standards HTTP

CryptoDuels MVP no usa firmas off-chain de jugadores (operator hace todas las tx). Si en el futuro se agregan firmas (gasless deposits, meta-transactions), aplicar EIP-712 + per-user nonces / Permit2 bitmap / EIP-3009 segun caso.

Standards HTTP (post-MVP, si exponemos REST): IETF Idempotency-Key Header, HTTP 409 Conflict para in-flight, modelo Stripe (24h window).

> Ver detalle (matriz EIP-712/3009/1344, antipatron ECDSA malleability, RFC links, Stripe pattern) en `references/onchain-replay-protection.md` y `references/stripe-pattern.md`.

## Related Skills

- `api-patterns` — Patrones REST, WebSocket handlers
- `error-handling-patterns` — Contract errors, circuit breaker, retry
- `state-machine-patterns` — DuelStatus transitions

## CryptoDuels Cross-References

| Necesidad | Skill |
|-----------|-------|
| Mutex y atomic operations para nonce queue | `concurrency-patterns` |
| Retry con backoff en tx failures | `resilience-patterns` |
| Redis TTL, SET NX, cache invalidation | `caching-strategies` |
| Nonce queue del operator wallet | `operator-wallet-management` |
| Deduplicar VRF callbacks via on-chain events | `on-chain-event-listener` |
