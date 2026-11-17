# Redis Examples — CryptoDuels Worker

Full TypeScript reference implementations using ioredis.

> **Corregido 2026-11-17.** El bloque `KEYS` de este archivo era un keyspace **inventado** que nunca existio: `cryptoduels:lock:player:*` (real: `lock:player:*`), `cryptoduels:session:*` (las sesiones WS estan en memoria), `cryptoduels:ratelimit:{ip}` (real: `cryptoduels:rl:{sha256}`), `cryptoduels:queue:tier:{n}` (real: `cryptoduels:mm:queue:{tierId}:{game}`), `cryptoduels:checkpoint:block` (real: `worker:lastProcessedBlock`). Se reescribio contra el codigo real. El inventario autoritativo es `docs/product/REDIS-KEYSPACE.md`; si un ejemplo de aqui no coincide con el, gana el documento y este archivo esta mal.

---

## redis-client.ts

```typescript
// apps/worker/src/infrastructure/redis/redis-client.ts
import Redis from "ioredis"

function buildConfig() {
  return {
    host: process.env.REDIS_HOST ?? "127.0.0.1",
    port: Number(process.env.REDIS_PORT ?? 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    enableReadyCheck: true,
    maxRetriesPerRequest: 3,
    enableAutoPipelining: true,
    retryStrategy(times: number): number | null {
      if (times > 10) {
        return null // stop retrying — let the caller handle errors
      }
      return Math.min(times * 100, 2000) // 100ms, 200ms, ... capped at 2s
    },
    reconnectOnError(err: Error): boolean {
      // Reconnect on READONLY (e.g., Redis replica promoted to primary)
      return err.message.includes("READONLY")
    },
  }
}

// Primary client — all commands + PUBLISH
export const redis = new Redis(buildConfig())

// Subscriber client — SUBSCRIBE/PSUBSCRIBE only
// Auto-pipelining disabled: subscriber mode doesn't support it
export const redisSub = new Redis({
  ...buildConfig(),
  enableAutoPipelining: false,
})

// Attach error handlers — unhandled 'error' crashes Node.js
redis.on("error", (err) => {
  console.error("[redis] client error", err)
})
redisSub.on("error", (err) => {
  console.error("[redisSub] subscriber error", err)
})

redis.on("ready", () => console.info("[redis] connected"))
redisSub.on("ready", () => console.info("[redisSub] connected"))

export async function closeRedis(): Promise<void> {
  await Promise.all([redis.quit(), redisSub.quit()])
}
```

---

## leaderboard.ts

```typescript
// apps/worker/src/leaderboard/leaderboard.ts
import { redis } from "../infrastructure/redis/redis-client"
import { KEYS } from "../infrastructure/redis/key-registry"

export interface PlayerRank {
  address: string
  wins: number
  rank: number // 1-based
}

/**
 * Record a win for a player after a duel resolves.
 * Uses ZINCRBY — creates the entry if absent, increments by 1 if present.
 */
export async function recordWin(
  address: string,
  prizeAmount: bigint,
): Promise<void> {
  await redis
    .pipeline()
    .zincrby(KEYS.LEADERBOARD_WINS, 1, address.toLowerCase())
    // Store prize in USDC base units as a number (6 decimals; safe up to ~9 × 10^15)
    .zincrby(KEYS.LEADERBOARD_EARNED, Number(prizeAmount), address.toLowerCase())
    .exec()
}

/**
 * Top N players by win count.
 * ZREVRANGE returns members in descending score order.
 */
export async function getTopPlayers(limit = 10): Promise<PlayerRank[]> {
  const raw = await redis.zrevrange(KEYS.LEADERBOARD_WINS, 0, limit - 1, "WITHSCORES")
  // raw: ["0xabc", "12", "0xdef", "9", ...]  (member, score, member, score)
  const result: PlayerRank[] = []
  for (let i = 0; i < raw.length; i += 2) {
    result.push({
      address: raw[i],
      wins: Number(raw[i + 1]),
      rank: Math.floor(i / 2) + 1,
    })
  }
  return result
}

/**
 * Single player rank + stats.
 * Returns null if the player has no recorded wins.
 */
export async function getPlayerRank(address: string): Promise<PlayerRank | null> {
  const addr = address.toLowerCase()
  const [rankResult, scoreResult] = await redis
    .pipeline()
    .zrevrank(KEYS.LEADERBOARD_WINS, addr)   // 0-based rank from highest score
    .zscore(KEYS.LEADERBOARD_WINS, addr)
    .exec() as [[null, number | null], [null, string | null]]

  const rank = rankResult[1]
  const score = scoreResult[1]

  if (rank === null || score === null) return null

  return {
    address: addr,
    wins: Number(score),
    rank: rank + 1, // convert to 1-based
  }
}

/**
 * Total prize earnings for a player (in USDC base units).
 */
export async function getPlayerEarnings(address: string): Promise<bigint> {
  const score = await redis.zscore(KEYS.LEADERBOARD_EARNED, address.toLowerCase())
  return score ? BigInt(Math.round(Number(score))) : 0n
}
```

---

## pubsub.ts

```typescript
// apps/worker/src/infrastructure/redis/pubsub.ts
import { redis, redisSub } from "./redis-client"

// ---------------------------------------------------------------------------
// Channel names
// ---------------------------------------------------------------------------
export const CHANNELS = {
  // Reales (apps/worker/src/infra/redis-pubsub.ts). No existen `duel:resolved`,
  // `player:connected` ni `matchmaking:paired` en el worker.
  BROADCAST: "worker:broadcast",
  notify: (address: string) => `worker:notify:${address.toLowerCase()}`,
} as const

// ---------------------------------------------------------------------------
// Payload types
// ---------------------------------------------------------------------------
export interface DuelResolvedPayload {
  instanceId: string
  duelId: string
  winner: string
  loser: string
  prizeAmount: string // string because BigInt doesn't serialize to JSON
}

export interface MatchmakingPairedPayload {
  instanceId: string
  duelId: string
  player1: string
  player2: string
  tierId: number
}

// ---------------------------------------------------------------------------
// Publisher (use primary redis client). Replica el patron real de
// apps/worker/src/infra/redis-pubsub.ts: local-first, publica solo si el
// jugador no esta en esta instancia.
// ---------------------------------------------------------------------------
export async function notifyPlayer(
  address: string,
  payload: { readonly type: string; readonly [k: string]: unknown },
  isLocal: (addr: string) => boolean,
): Promise<void> {
  if (isLocal(address)) return // el jugador esta aqui: entrega directa, sin Redis
  await redis.publish(CHANNELS.notify(address), JSON.stringify(payload))
}

export async function broadcast(payload: { readonly type: string }): Promise<void> {
  await redis.publish(CHANNELS.BROADCAST, JSON.stringify(payload))
}

// ---------------------------------------------------------------------------
// Subscriber (dedicated redisSub client). Se suscribe por JUGADOR cuando ese
// jugador conecta a esta instancia, no a un canal por tipo de evento: asi el
// fan-out escala con las replicas, no con los duelos.
// ---------------------------------------------------------------------------
const INSTANCE_ID = process.env.RAILWAY_REPLICA_ID ?? `worker-${process.pid}`

type MessageHandler = (channel: string, payload: { type: string; [k: string]: unknown }) => void

let handler: MessageHandler | null = null

export function onMessage(h: MessageHandler): void {
  handler = h
}

export async function subscribePlayer(address: string): Promise<void> {
  await redisSub.subscribe(CHANNELS.notify(address))
}

export async function unsubscribePlayer(address: string): Promise<void> {
  await redisSub.unsubscribe(CHANNELS.notify(address))
}

export async function startSubscriber(): Promise<void> {
  await redisSub.subscribe(CHANNELS.BROADCAST)

  redisSub.on("message", (channel, message) => {
    try {
      const payload = JSON.parse(message) as { type: string; instanceId?: string }

      // Self-filtering: discards messages this instance published itself.
      // Con local-first en notifyPlayer es una red de seguridad, no el mecanismo principal.
      if (payload.instanceId === INSTANCE_ID) return

      handler?.(channel, payload)
    } catch (err) {
      console.error("[pubsub] failed to parse message", { channel, err })
    }
  })
}

export function getInstanceId(): string {
  return INSTANCE_ID
}
```

---

## key-registry.ts

```typescript
// apps/worker/src/infrastructure/redis/key-registry.ts
// Single source of truth for all Redis key names and their TTLs.
// Import from this file — NEVER hardcode key strings elsewhere.

export const TTL = {
  LOCK: 30,          // seconds — max duration of a locked operation
  NONCE: 600,        // seconds — SIWE nonce window (10 min)
  SESSION: 86_400,   // seconds — 24 hours
  SAGA: 3_600,       // seconds — 1 hour retention after duel resolves
  CACHE_BALANCE: 5,  // seconds — USDC balance freshness
  CACHE_BLOCK: 60,   // seconds — block data freshness
  RATE_LIMIT: 60,    // seconds — default rate limit window
} as const

/**
 * Familias reales del worker (2026-11-17). El inventario autoritativo es
 * docs/product/REDIS-KEYSPACE.md — esto es un espejo parcial de lo que cada
 * ejemplo usa, no una segunda fuente de verdad.
 * Ojo: tres familias NO llevan prefijo `cryptoduels:` y no se renombran aqui.
 */
export const KEYS = {
  // Concurrency — concurrency-patterns skill (sin prefijo, congelado por contrato)
  playerLock: (address: string) => `lock:player:${address.toLowerCase()}`,

  // Auth — siwe-authentication skill (sin prefijo, declarado en REDIS-KEYSPACE.md)
  nonce: (nonce: string) => `siwe:nonce:${nonce}`,

  // Sesiones WS: EN MEMORIA (apps/worker/src/ws/sessions.ts) — no hay clave de sesion en Redis

  // Cache de lecturas RPC: ver docs/product/REDIS-KEYSPACE.md antes de inventar una familia;
  // hoy el worker no cachea balances en Redis, no hay `cryptoduels:cache:*`.

  // Rate limiting — redis-patterns §11: GCRA, la clave del llamador va hasheada
  rateLimit: (sha256Key: string) => `cryptoduels:rl:${sha256Key}`,

  // Matchmaking — redis-patterns §4 (dueño: matchmaking-engine)
  matchmakingQueue: (tierId: number, game: string) =>
    `cryptoduels:mm:queue:${tierId}:${game}`,
  matchmakingPlayer: (address: string) =>
    `cryptoduels:mm:player:${address.toLowerCase()}`,
  matchmakingInDuel: "cryptoduels:mm:induel",

  // Duel saga — saga-orchestration skill
  saga: (sagaId: string) => `cryptoduels:saga:create-duel:${sagaId}`,

  // Event checkpoint — on-chain-event-listener (sin prefijo, declarado en REDIS-KEYSPACE.md)
  CHECKPOINT_BLOCK: "worker:lastProcessedBlock",

  // Outbox de notificaciones — sin TTL, sin consumidor: deuda abierta (SKILL.md §8)
  OUTBOX_STREAM: "ws:outbox",
  processedMarker: (dedupKey: string) => `ws:processed:${dedupKey}`,

  // Leaderboards — diseno, NO implementado
  LEADERBOARD_WINS: "cryptoduels:leaderboard:wins",
  LEADERBOARD_EARNED: "cryptoduels:leaderboard:earned",
} as const
```

---

## pipeline-examples.ts

```typescript
// apps/worker/src/infrastructure/redis/pipeline-examples.ts
import { redis } from "./redis-client"
import { KEYS } from "./key-registry"

/**
 * Bulk-load session data for multiple players on worker startup.
 * Uses manual pipeline to read N keys in one round trip.
 */
export async function loadSessionsBatch(addresses: string[]): Promise<Map<string, Record<string, string> | null>> {
  if (addresses.length === 0) return new Map()

  const pipeline = redis.pipeline()
  for (const addr of addresses) {
    pipeline.hgetall(KEYS.session(addr))
  }

  const results = await pipeline.exec() as Array<[Error | null, Record<string, string> | null]>

  const map = new Map<string, Record<string, string> | null>()
  addresses.forEach((addr, i) => {
    const [err, data] = results[i]
    if (err) {
      console.error("[pipeline] hgetall error", { addr, err })
      map.set(addr, null)
    } else {
      map.set(addr, data && Object.keys(data).length > 0 ? data : null)
    }
  })
  return map
}

/**
 * Batch-check leaderboard rank + score for multiple players.
 * Returns results in same order as input addresses.
 */
export async function batchLeaderboardLookup(
  addresses: string[],
): Promise<Array<{ address: string; wins: number | null; rank: number | null }>> {
  if (addresses.length === 0) return []

  const pipeline = redis.pipeline()
  for (const addr of addresses) {
    pipeline.zscore(KEYS.LEADERBOARD_WINS, addr.toLowerCase())
    pipeline.zrevrank(KEYS.LEADERBOARD_WINS, addr.toLowerCase())
  }

  const results = await pipeline.exec() as Array<[Error | null, string | number | null]>

  return addresses.map((addr, i) => {
    const scoreRaw = results[i * 2][1] as string | null
    const rankRaw = results[i * 2 + 1][1] as number | null
    return {
      address: addr,
      wins: scoreRaw !== null ? Number(scoreRaw) : null,
      rank: rankRaw !== null ? rankRaw + 1 : null, // 1-based
    }
  })
}

/**
 * Write multiple saga fields + set TTL atomically (MULTI/EXEC).
 * Used when transitioning duel saga state.
 */
export async function persistSagaWithExpiry(
  duelId: string,
  fields: Record<string, string | number>,
  ttlSeconds: number,
): Promise<void> {
  const flatFields: (string | number)[] = []
  for (const [k, v] of Object.entries(fields)) {
    flatFields.push(k, v)
  }

  await redis
    .multi()
    .hset(KEYS.saga(duelId), ...flatFields)
    .expire(KEYS.saga(duelId), ttlSeconds)
    .exec()
}

/**
 * Large batch example: split into chunks to avoid server memory pressure.
 * Redis docs recommend ≤ 10k commands per pipeline.
 */
export async function setManyKeys(
  entries: Array<[key: string, value: string, ttl: number]>,
): Promise<void> {
  const CHUNK_SIZE = 5_000
  for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
    const chunk = entries.slice(i, i + CHUNK_SIZE)
    const pipeline = redis.pipeline()
    for (const [key, value, ttl] of chunk) {
      pipeline.set(key, value, "EX", ttl)
    }
    await pipeline.exec()
  }
}
```

---

## session-fieldttl.ts — Hash Field-Level TTL (Redis 8.0+)

> Requiere Redis 8.0+. Railway provisiona Redis 7.x por defecto — verificar con `INFO server` al startup antes de activar.

```typescript
// apps/worker/src/infra/field-ttl.ts
// Disponible: el runtime real es 8.2.11 (>= 8.0.0). Verificar con
// redis.info('server') en el boot, no asumirlo desde la doc.

import { type Redis } from "ioredis"

// Familia real de estado de matchmaking. NO existe `cryptoduels:session:*`:
// las sesiones WS viven en memoria (ws/sessions.ts).
const PLAYER_KEY = (address: string) => `cryptoduels:mm:player:${address.toLowerCase()}`

/** Escribe un campo efímero con TTL propio (OTP, temp_token) — atomico sin Lua */
export async function setEphemeralField(
  redis: Redis,
  address: string,
  field: string,
  value: string,
  ttlSeconds: number,
): Promise<void> {
  await redis.call(
    "HSETEX", PLAYER_KEY(address),
    "EX", ttlSeconds,
    "FIELDS", 1, field, value,
  )
}

/** Lee un campo y refresca su TTL en el mismo round-trip (sliding window) */
export async function getAndRefreshField(
  redis: Redis,
  address: string,
  field: string,
  ttlSeconds: number,
): Promise<string | null> {
  const result = await redis.call(
    "HGETEX", PLAYER_KEY(address),
    "EX", ttlSeconds,
    "FIELDS", 1, field,
  ) as string[]
  return result?.[0] ?? null
}

/** Consume-once: lee y borra en una operacion atomica (nonce SIWE, OTP) */
export async function consumeOnceField(
  redis: Redis,
  address: string,
  field: string,
): Promise<string | null> {
  const result = await redis.call(
    "HGETDEL", PLAYER_KEY(address),
    "FIELDS", 1, field,
  ) as string[]
  return result?.[0] ?? null
}
```

---

## redis-functions.ts — Redis Functions (FCALL, Redis 7.0+)

```typescript
// apps/worker/src/infra/redis-functions.ts
// Redis Functions — alternativa a defineCommand para scripts que deben
// sobrevivir reinicios y replicarse en setups HA.

import { type Redis } from "ioredis"

const RATELIMIT_LIB = `#!lua name=ratelimit
redis.register_function{
  function_name='sliding_check',
  callback=function(keys, args)
    local key     = keys[1]
    local window  = tonumber(args[1])
    local limit   = tonumber(args[2])
    local now     = tonumber(redis.call('TIME')[1]) * 1000
    local cutoff  = now - window
    redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
    local count = redis.call('ZCARD', key)
    if count >= limit then return 0 end
    redis.call('ZADD', key, now, now)
    redis.call('PEXPIRE', key, window)
    return 1
  end,
  flags={'no-writes'} -- omit for write functions
}
`

/** Registrar la libreria al startup del worker (idempotent con REPLACE) */
export async function loadRateLimitFunctions(redis: Redis): Promise<void> {
  await redis.call("FUNCTION", "LOAD", "REPLACE", RATELIMIT_LIB)
}

/** Verificar si el mensaje pasa el rate limit — returns 1 (allow) | 0 (deny) */
export async function checkSlidingWindow(
  redis: Redis,
  key: string,
  windowMs: number,
  limit: number,
): Promise<boolean> {
  const result = await redis.fcall("sliding_check", 1, key, windowMs, limit)
  return result === 1
}

// FCALL_RO: para funciones de solo lectura que pueden correr en replicas
// await redis.fcallReadonly("sliding_check", 1, key, windowMs, limit)
```
