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

> Verificado: 2026-03-18. Stack: Solidity (Hardhat), Node.js worker, Redis, viem. Adaptado a CryptoDuels.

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

El operator envia transacciones on-chain. Para evitar nonce collisions y duplicados:

```typescript
// apps/worker/src/lib/nonce-queue.ts
import { Mutex } from 'async-mutex'

const nonceMutex = new Mutex()
let currentNonce: number | null = null

/**
 * Send a transaction with managed nonce.
 * Mutex ensures sequential nonce assignment — no gaps, no duplicates.
 */
export async function sendTransaction(
  fn: (nonce: number) => Promise<`0x${string}`>,
): Promise<`0x${string}`> {
  return nonceMutex.runExclusive(async () => {
    if (currentNonce === null) {
      currentNonce = await publicClient.getTransactionCount({ address: operatorAddress })
    }

    const nonce = currentNonce
    currentNonce++

    try {
      return await fn(nonce)
    } catch (error) {
      // Reset nonce on failure to re-sync
      currentNonce = null
      throw error
    }
  })
}
```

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
