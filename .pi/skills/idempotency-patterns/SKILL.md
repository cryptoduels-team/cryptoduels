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

> Verificado: 2026-08-26. Stack: Solidity 0.8.28 (Hardhat 3), Node.js worker (viem 2.55.x + ioredis 6.0.0 / Redis 8.x), frontend (viem 2.55.x), Ronin VRF nativo. Adaptado a CryptoDuels.
>
> **Refresh 2026-08-26**: ioredis actualizado a 6.0.0 (RESP3 default, ver nota abajo). Se agrega Redis 8.x stream idempotency. (Fuente: https://github.com/redis/ioredis/releases/tag/v6.0.0, https://redis.io/docs/latest/develop/whats-new/8-6)

# Idempotency Patterns

Patrones para garantizar que operaciones pueden reintentarse sin efectos secundarios no deseados.

> **Invariante crítico CryptoDuels — NUNCA violar**:
> - NUNCA double-deposit: un depósito ya procesado debe ser silenciosamente ignorado.
> - NUNCA double-resolve: un duelo ya resuelto no puede distribuir el premio dos veces.
> - Si llega un duplicado: **log estructurado + skip silencioso**. No lanzar error visible al cliente — la primera operación fue exitosa.
>
> Cualquier patrón de esta skill que no respete esta invariante es un bug de producción con pérdida económica real.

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

Esta función actúa también como **request fingerprint**: si el mismo `key` llega con parámetros distintos, es un uso incorrecto (el cliente cambió el intent). Stripe devuelve HTTP 400 en ese caso — mismo comportamiento recomendado aquí. Ver `references/stripe-pattern.md`.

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

## On-Chain Event Dedup (Worker — eventKey)

Cada evento EVM es globalmente único por `txHash + logIndex`. El worker usa esta clave natural como guard de idempotencia en Redis.

```typescript
// apps/worker/src/events/event-dedup.ts
const EVENT_SET_KEY = 'events:processed'
const EVENT_TTL_SECONDS = 7 * 24 * 3600  // 7 días

export async function isEventProcessed(
  redis: Redis,
  txHash: string,
  logIndex: number,
): Promise<boolean> {
  const eventKey = `${txHash}:${logIndex}`
  const already = await redis.sismember(EVENT_SET_KEY, eventKey)
  return already === 1
}

export async function markEventProcessed(
  redis: Redis,
  txHash: string,
  logIndex: number,
): Promise<void> {
  const eventKey = `${txHash}:${logIndex}`
  await redis.sadd(EVENT_SET_KEY, eventKey)
  await redis.expire(EVENT_SET_KEY, EVENT_TTL_SECONDS)  // renueva TTL en cada insert
}
```

**Importante**: renovar el TTL con cada `SADD` extiende la ventana completa. Si prefieres TTL fijo por evento, usa `SET NX EX` con clave `events:${eventKey}` en lugar del Set global.

**Atención con reorgs**: verificar siempre el campo `removed: true` del log antes de procesar — un evento `removed` indica rollback por reorganización de cadena. Nunca procesar logs con `removed: true`.

> Patrón completo con pipeline transaccional → `saga-orchestration §6`. El patrón SISMEMBER aquí es el guard del worker antes de iniciar cualquier saga.

## Redis-Backed Idempotency (Worker)

Para operaciones del worker que no son atomicas on-chain:

> **ioredis 6.0.0 — RESP3 default** (BREAKING para connexiones existentes):
> ioredis 6.x cambia el wire protocol a RESP3 por defecto. Para mantener RESP2
> (el protocolo que usan todos los ejemplos de esta skill), configurar explícitamente:
>
> ```typescript
> const redis = new Redis({
>   protocol: 2,  // Mantener RESP2 (default en ioredis 5.x)
> })
> ```
>
> Sin esta configuracion, las llamadas a comandos pueden recibir respuestas con
> formato serializado diferente (arrays map vs array plain). Ver:
> https://github.com/redis/ioredis/releases/tag/v6.0.0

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

## Redis 8.x Stream Idempotency (nuevo)

Redis 8.6 (Q1 2026) introdujo idempotencia nativa via streams — `XADD` con el flag `NOMKSTREAM` y `XADD ... MAXLEN ~ N` combinado con consumer groups permiten deduplicacion de eventos con semantica de exactly-once integrada en el motor de Redis.

Para CryptoDuels, esto podria reemplazar el patron manual de `SISMEMBER` en `events:processed` por un Redis Stream con consumer group dedicado para el event listener del worker. La ventaja: Redis gestiona el ack de idempotencia internamente en lugar de un Set manual.

> **Estado actual (MVP)**: El patron `SISMEMBER` de la seccion "On-Chain Event Dedup" sigue siendo valido y suficiente. Migrar a streams de Redis 8.x cuando se actualice el Redis server a 8.6+.
>
> Fuente: https://redis.io/docs/latest/develop/whats-new/8-6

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

## Idempotency Window (Deadline)

Toda clave de idempotencia tiene una **ventana de validez** — pasada esa ventana, el server puede tratar la operación como nueva.

| Operación | TTL recomendado | Motivo |
|-----------|:--------------:|--------|
| Evento on-chain (`eventKey`) | 7 días | Máxima ventana de re-delivery del RPC listener |
| Mensaje WS (`correlationId`) | 5 min | Ventana de reconnect |
| HTTP `Idempotency-Key` | 24 h | Estándar Stripe / IETF draft |
| Saga step (approve receipt) | 24 h | Ventana de retry de transacción |
| VRF callback (Redis `withIdempotency`) | 1 h | Callbacks tardíos > 1h son anomalías on-chain |

**Regla**: siempre usar `SET key val NX EX ttl` (atómico) en lugar de `SETNX` + `EXPIRE` separados. Un crash entre los dos comandos deja la clave sin TTL — deadlock permanente.

## HTTP Idempotency-Key (si se añaden endpoints REST)

El worker actual es WS-only. Si en el futuro se expone REST, implementar el patrón estándar:

```typescript
// Middleware Express/Hono — aplica solo a POST/PATCH/PUT
async function idempotencyMiddleware(req, res, next) {
  const key = req.headers['idempotency-key']
  if (!key) return next()  // GET/DELETE son idempotentes por definición

  const cacheKey = `http:idem:${key}`
  const cached = await redis.get(cacheKey)
  if (cached) {
    const { status, body } = JSON.parse(cached)
    return res.status(status).set('X-Idempotent-Replay', 'true').json(body)
  }

  // Capturar respuesta y almacenar
  const originalJson = res.json.bind(res)
  res.json = (body) => {
    if (res.statusCode < 500) {
      redis.set(cacheKey, JSON.stringify({ status: res.statusCode, body }), 'EX', 86400)
    }
    return originalJson(body)
  }
  next()
}
```

TTL: 24 horas (estándar Stripe / IETF RFC draft). El header `X-Idempotent-Replay: true` indica al cliente que la respuesta es un replay.

> Patrón completo con request fingerprinting y manejo de 409 Conflict → `references/stripe-pattern.md`.

## Replay Protection On-Chain (post-MVP)

CryptoDuels MVP no usa firmas off-chain de jugadores (operator hace todas las tx). Si en el futuro se agregan firmas (gasless deposits, meta-transactions), aplicar EIP-712 + per-user nonces / Permit2 bitmap / EIP-3009 según caso.

> Ver detalle (matriz EIP-712/3009/1344, antipatrón ECDSA malleability, RFC links) en `references/onchain-replay-protection.md`.

## Related Skills

- `api-patterns` — Patrones REST, WebSocket handlers
- `error-handling-patterns` — Contract errors, circuit breaker, retry
- `state-machine-patterns` — DuelStatus transitions

## CryptoDuels Cross-References

| Necesidad | Skill / Sección |
|-----------|----------------|
| Nonce queue serializada (operator tx) | `concurrency-patterns §17a` |
| In-flight WS dedupe (`Set<string>` por jugador) | `concurrency-patterns §17b` |
| VRF callback status double-check + sort anti-deadlock | `concurrency-patterns §17d` |
| eventKey SISMEMBER en pipeline de saga | `saga-orchestration §6` |
| Saga steps idempotentes (SETNX approve receipt) | `saga-orchestration §6` |
| Mutex y atomic operations para nonce queue | `concurrency-patterns` |
| Retry con backoff en tx failures | `resilience-patterns` |
| Redis TTL, SET NX, cache invalidation | `caching-strategies` |
| Nonce queue del operator wallet | `operator-wallet-management` |
| Deduplicar VRF callbacks via on-chain events | `on-chain-event-listener` |
| HTTP Idempotency-Key pattern completo | `references/stripe-pattern.md` |
