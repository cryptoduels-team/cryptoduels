# Redis Examples — CryptoDuels Worker

Full TypeScript reference implementations using ioredis.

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
  DUEL_RESOLVED: "duel:resolved",
  PLAYER_CONNECTED: "player:connected",
  MATCHMAKING_PAIRED: "matchmaking:paired",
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
// Publisher helpers (use primary redis client)
// ---------------------------------------------------------------------------
export async function publishDuelResolved(payload: DuelResolvedPayload): Promise<void> {
  await redis.publish(CHANNELS.DUEL_RESOLVED, JSON.stringify(payload))
}

export async function publishMatchmakingPaired(payload: MatchmakingPairedPayload): Promise<void> {
  await redis.publish(CHANNELS.MATCHMAKING_PAIRED, JSON.stringify(payload))
}

// ---------------------------------------------------------------------------
// Subscriber setup (use dedicated redisSub client)
// ---------------------------------------------------------------------------
const INSTANCE_ID = process.env.RAILWAY_REPLICA_ID ?? `worker-${process.pid}`

type MessageHandler<T> = (payload: T) => void

let duelResolvedHandler: MessageHandler<DuelResolvedPayload> | null = null
let matchmakingPairedHandler: MessageHandler<MatchmakingPairedPayload> | null = null

export function onDuelResolved(handler: MessageHandler<DuelResolvedPayload>): void {
  duelResolvedHandler = handler
}

export function onMatchmakingPaired(handler: MessageHandler<MatchmakingPairedPayload>): void {
  matchmakingPairedHandler = handler
}

export async function startSubscriber(): Promise<void> {
  await redisSub.subscribe(CHANNELS.DUEL_RESOLVED, CHANNELS.MATCHMAKING_PAIRED)

  redisSub.on("message", (channel, message) => {
    try {
      const payload = JSON.parse(message) as { instanceId: string }

      // Discard messages originating from this instance — we already handled them locally
      if (payload.instanceId === INSTANCE_ID) return

      if (channel === CHANNELS.DUEL_RESOLVED && duelResolvedHandler) {
        duelResolvedHandler(payload as DuelResolvedPayload)
      } else if (channel === CHANNELS.MATCHMAKING_PAIRED && matchmakingPairedHandler) {
        matchmakingPairedHandler(payload as MatchmakingPairedPayload)
      }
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
 * All Redis keys used by the CryptoDuels worker.
 * Use tagged template or function form so keys are traceable.
 */
export const KEYS = {
  // Concurrency — concurrency-patterns skill
  playerLock: (address: string) =>
    `cryptoduels:lock:player:${address.toLowerCase()}`,

  // Auth — siwe-authentication skill
  nonce: (address: string) =>
    `cryptoduels:nonce:${address.toLowerCase()}`,

  // Sessions — redis-patterns skill
  session: (address: string) =>
    `cryptoduels:session:${address.toLowerCase()}`,

  // Cache — caching-strategies skill
  cacheBalance: (address: string) =>
    `cryptoduels:cache:balance:${address.toLowerCase()}`,
  cacheBlock: (blockNumber: number) =>
    `cryptoduels:cache:block:${blockNumber}`,

  // Rate limiting — redis-patterns skill (rate limiting section)
  rateLimitIp: (ip: string, window: number) =>
    `cryptoduels:ratelimit:${ip}:${window}`,

  // Matchmaking queue — redis-patterns skill
  matchmakingQueue: (tierId: number) =>
    `cryptoduels:queue:tier:${tierId}`,

  // Duel saga — saga-orchestration skill
  saga: (duelId: string) =>
    `cryptoduels:saga:${duelId}`,

  // Event checkpoint — evm-event-listener skill
  CHECKPOINT_BLOCK: "cryptoduels:checkpoint:block",

  // Leaderboards — redis-patterns skill (permanent, no TTL)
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
// apps/worker/src/infra/session-store-r8.ts
// Solo usar si redis.info('server') confirma version >= 8.0.0

import { type Redis } from "ioredis"

const SESSION_KEY = (address: string) => `cryptoduels:session:${address}`

/** Escribe un campo efímero con TTL propio (OTP, temp_token) — atomico sin Lua */
export async function setEphemeralField(
  redis: Redis,
  address: string,
  field: string,
  value: string,
  ttlSeconds: number,
): Promise<void> {
  await redis.call(
    "HSETEX", SESSION_KEY(address),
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
    "HGETEX", SESSION_KEY(address),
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
    "HGETDEL", SESSION_KEY(address),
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
