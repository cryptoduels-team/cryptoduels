---
name: matchmaking-engine
description: >-
  Matchmaking engine for CryptoDuels P2P duels. Per-gameType+tier queues backed
  by Redis sorted sets, FIFO fair pairing, atomic pair extraction via Lua,
  per-player mutex (SETNX), disconnect grace period and reconnect restoration,
  max-wait timeouts per tier, double-match prevention with MULTI/EXEC and
  on-chain inDuel check, operator createDuel transition with rollback, and
  queue depth / wait-time monitoring. Triggers on matchmaking, queue, pairing,
  duel creation, join-queue, leave-queue, tier queue, ZADD, ZPOPMIN.
trigger: "cuando se implementa o modifica el motor de matchmaking o colas de duelos"
scope: backend
auto_invoke:
  - "Implementing or modifying matchmaking queue logic"
  - "Adding or changing duel pairing algorithm"
  - "Handling player disconnect/reconnect in queue"
  - "Preventing double-match or double-join races"
  - "Creating or resolving queue timeout logic"
  - "Transitioning from queue state to active duel"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/matchmaking/**"
    - "**/queue/**"
    - "**/pairing/**"
    - "**/*matchmaking*"
    - "**/*pairing*"
    - "**/*queue-manager*"
  bashPattern:
    - "matchmaking"
    - "queue"
    - "pairing"
    - "join-queue"
    - "leave-queue"
  priority: 90
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/matchmaking-examples.md` — load only when implementing concrete queue or pairing code
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-01. ioredis v5.x (ESM named import: `import { Redis } from 'ioredis'`). Redis 8 GA: 87% faster commands, `ZPOPMIN` nativo desde Redis 6.2 (sigue valido en 8.x), nuevos I/O threads para multi-core.

# Matchmaking Engine — CryptoDuels Worker

## 1. Core Invariants

- One player can be in **at most one queue** at any time.
- Two players are only paired if **both** are atomically removed from the same tier queue in a single operation.
- A pair that advances to `createDuel` must hold **both player locks** until the operator tx is submitted.
- A `createDuel` failure must **re-queue both players** (or notify them to retry if they disconnected).
- Never use the words bet, gamble, or wager — use **duel, challenge, entry fee, prize pool**.

## 2. Queue Data Model

Each queue is keyed by `gameType` and `tier` (entry amount in USDC micro-units):

```
matchmaking:{gameType}:{tierUsdc}   → Redis Sorted Set
  score  = Date.now()               (Unix ms — FIFO ordering)
  member = playerAddress            (checksummed lowercase)
```

Examples:
```
matchmaking:coinflip:1000000        # CoinFlip 1 USDC tier
matchmaking:dice:5000000            # Dice 5 USDC tier
matchmaking:higherLower:10000000    # HigherLower 10 USDC tier
```

Supporting keys:
```
player:{address}:queue-info         # Hash: gameType, tier, joinedAt, position
player:{address}:lock               # String (UUID token): per-player mutex
player:{address}:duel               # Hash: active duel state (if in duel)
matchmaking:stats:{gameType}:{tier} # Hash: depth, totalMatched, avgWaitMs
```

## 3. Pairing Algorithm — FIFO Atomic

**Rule**: Match the two oldest (lowest score) players in the same queue. Use a Lua script so the pop is atomic — no other command can interleave between reading and removing the pair.

```typescript
// Lua: atomically pop two lowest-score members if queue has ≥ 2
const PAIR_LUA = `
  local key = KEYS[1]
  local count = redis.call('ZCARD', key)
  if count < 2 then return {} end
  local pair = redis.call('ZPOPMIN', key, 2)
  return pair
`;

// Returns [addr1, score1, addr2, score2] or []
async function atomicPair(
  redis: Redis,
  gameType: string,
  tierUsdc: number
): Promise<[string, string] | null> {
  const queueKey = `matchmaking:${gameType}:${tierUsdc}`;
  const result = await redis.eval(PAIR_LUA, 1, queueKey) as string[];
  if (result.length < 4) return null;
  return [result[0], result[2]]; // [addr1, addr2]
}
```

**Why Lua?** `ZPOPMIN key 2` is a single command in Redis 6.2+ (confirmed in Redis 8.x) and is atomic. The Lua script above is equivalent and works on all versions. Either way, never `ZRANGE` + `ZREM` as two separate calls.

## 4. Per-Player Mutex

Prevent double-join: player presses "join" twice before the first write completes.

```typescript
const LOCK_TTL_MS = 10_000; // 10 seconds covers queue join + Redis writes

async function acquirePlayerLock(redis: Redis, address: string): Promise<string | null> {
  const token = crypto.randomUUID();
  const result = await redis.set(
    `player:${address}:lock`,
    token,
    'NX', 'PX', LOCK_TTL_MS
  );
  return result === 'OK' ? token : null;
}

// Lua release — only delete if we still own the lock
const RELEASE_LUA = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

async function releasePlayerLock(redis: Redis, address: string, token: string): Promise<void> {
  await redis.eval(RELEASE_LUA, 1, `player:${address}:lock`, token);
}

// Usage pattern
async function handleJoinQueue(address: string, gameType: string, tierUsdc: number) {
  const token = await acquirePlayerLock(redis, address);
  if (!token) throw new PlayerBusyError('Operation already in progress');
  try {
    await joinQueue(redis, address, gameType, tierUsdc);
  } finally {
    await releasePlayerLock(redis, address, token);
  }
}
```

## 5. Queue Join / Leave

```typescript
async function joinQueue(
  redis: Redis,
  address: string,
  gameType: GameType,
  tierUsdc: number
): Promise<void> {
  const queueKey = `matchmaking:${gameType}:${tierUsdc}`;
  const infoKey = `player:${address}:queue-info`;
  const now = Date.now();

  // Idempotency: already in this queue → no-op
  const existing = await redis.hget(infoKey, 'gameType');
  if (existing) throw new AlreadyInQueueError();

  // Enforce max queue size (prevent runaway growth)
  const depth = await redis.zcard(queueKey);
  if (depth >= MAX_QUEUE_SIZE) throw new QueueFullError();

  const pipe = redis.pipeline();
  pipe.zadd(queueKey, now, address);
  pipe.hset(infoKey, { gameType, tierUsdc, joinedAt: now });
  pipe.expire(infoKey, QUEUE_INFO_TTL_S); // 120s safety expiry
  await pipe.exec();
}

async function leaveQueue(redis: Redis, address: string): Promise<void> {
  const infoKey = `player:${address}:queue-info`;
  const info = await redis.hgetall(infoKey);
  if (!info.gameType) return; // not in queue

  const queueKey = `matchmaking:${info.gameType}:${info.tierUsdc}`;
  const pipe = redis.pipeline();
  pipe.zrem(queueKey, address);
  pipe.del(infoKey);
  await pipe.exec();
}
```

## 6. Disconnect Handling & Grace Period

On WS `close` event, do not immediately remove from queue — allow reconnects.

```typescript
const GRACE_PERIOD_MS = 5_000; // configurable per environment
const disconnectTimers = new Map<string, NodeJS.Timeout>();

function onPlayerDisconnect(address: string): void {
  const timer = setTimeout(async () => {
    disconnectTimers.delete(address);
    await leaveQueue(redis, address);
    logger.info({ address }, 'Player removed from queue after grace period');
  }, GRACE_PERIOD_MS);
  disconnectTimers.set(address, timer);
}

function onPlayerReconnect(address: string, ws: WebSocket): void {
  const timer = disconnectTimers.get(address);
  if (timer) {
    clearTimeout(timer);
    disconnectTimers.delete(address);
    // Restore queue state notification
    restorePlayerContext(redis, address, ws);
  }
}

async function restorePlayerContext(redis: Redis, address: string, ws: WebSocket): Promise<void> {
  const queueInfo = await redis.hgetall(`player:${address}:queue-info`);
  if (queueInfo.gameType) {
    ws.send(JSON.stringify({ type: 'QUEUE_RESTORED', gameType: queueInfo.gameType, tierUsdc: Number(queueInfo.tierUsdc) }));
    return;
  }
  const duelInfo = await redis.hgetall(`player:${address}:duel`);
  if (duelInfo.duelId) {
    ws.send(JSON.stringify({ type: 'DUEL_ACTIVE', duelId: duelInfo.duelId, opponentAddress: duelInfo.opponent }));
  }
}
```

## 7. Max Queue Timeout

Players should not wait indefinitely. Timeouts are checked during the matchmaking tick.

```typescript
// Tier-specific timeouts (in seconds)
const QUEUE_TIMEOUT_S: Record<number, number> = {
  1_000_000:   30,  // 1 USDC  — high volume, short wait
  5_000_000:   45,  // 5 USDC
  10_000_000:  60,  // 10 USDC
  50_000_000: 120,  // 50 USDC — lower volume, longer tolerance
};

async function expireStaleQueueEntries(
  redis: Redis,
  gameType: GameType,
  tierUsdc: number
): Promise<void> {
  const timeoutMs = (QUEUE_TIMEOUT_S[tierUsdc] ?? 60) * 1000;
  const cutoff = Date.now() - timeoutMs;
  const queueKey = `matchmaking:${gameType}:${tierUsdc}`;

  // ZRANGEBYSCORE returns members with score (joinedAt) < cutoff
  const stale = await redis.zrangebyscore(queueKey, '-inf', cutoff);
  for (const address of stale) {
    await leaveQueue(redis, address);
    notifyPlayer(address, { type: 'QUEUE_TIMEOUT', reason: 'No opponent found in time' });
  }
}
```

## 8. Queue → Duel Transition

This is the critical path. A pairing failure must not leave players locked.

```typescript
async function processPair(
  redis: Redis,
  gameType: GameType,
  tierUsdc: number,
  operator: OperatorWallet
): Promise<void> {
  const pair = await atomicPair(redis, gameType, tierUsdc);
  if (!pair) return; // not enough players

  const [addr1, addr2] = pair;

  // Acquire both player locks (already dequeued — prevents concurrent re-join)
  const [token1, token2] = await Promise.all([
    acquirePlayerLock(redis, addr1),
    acquirePlayerLock(redis, addr2),
  ]);

  if (!token1 || !token2) {
    // One player just joined another duel — re-queue the unlocked one
    if (!token1 && token2) { await requeue(redis, addr2, gameType, tierUsdc); await releasePlayerLock(redis, addr2, token2!); }
    if (!token2 && token1) { await requeue(redis, addr1, gameType, tierUsdc); await releasePlayerLock(redis, addr1, token1!); }
    return;
  }

  try {
    // Double-check: neither player already in a duel (on-chain defense)
    const [inDuel1, inDuel2] = await Promise.all([
      checkInDuelOnChain(addr1),
      checkInDuelOnChain(addr2),
    ]);
    if (inDuel1 || inDuel2) {
      await requeue(redis, inDuel1 ? addr2 : addr1, gameType, tierUsdc);
      return; // don't re-queue the one already in a duel
    }

    // Submit createDuel via operator with idempotency key
    const idempotencyKey = `createDuel:${addr1}:${addr2}:${tierUsdc}:${Date.now()}`;
    const txHash = await operator.createDuel({ player1: addr1, player2: addr2, tierUsdc, idempotencyKey });

    // Record active duel state in Redis
    await Promise.all([
      redis.hset(`player:${addr1}:duel`, { duelId: txHash, opponent: addr2, gameType, tierUsdc }),
      redis.hset(`player:${addr2}:duel`, { duelId: txHash, opponent: addr1, gameType, tierUsdc }),
    ]);

    // Notify both players
    notifyPlayer(addr1, { type: 'DUEL_CREATED', txHash, opponentAddress: addr2 });
    notifyPlayer(addr2, { type: 'DUEL_CREATED', txHash, opponentAddress: addr1 });

  } catch (err) {
    // Rollback: re-queue both players
    logger.error({ addr1, addr2, err }, 'createDuel failed — re-queuing both players');
    await Promise.all([
      requeue(redis, addr1, gameType, tierUsdc),
      requeue(redis, addr2, gameType, tierUsdc),
    ]);
    notifyPlayer(addr1, { type: 'MATCH_FAILED', reason: 'Duel creation failed, re-queued' });
    notifyPlayer(addr2, { type: 'MATCH_FAILED', reason: 'Duel creation failed, re-queued' });
  } finally {
    await Promise.all([
      releasePlayerLock(redis, addr1, token1),
      releasePlayerLock(redis, addr2, token2),
    ]);
  }
}
```

## 9. Double-Match Prevention

Three layers — defense in depth:

| Layer | Mechanism | Where |
|---|---|---|
| 1 | Per-player Redis lock (SETNX) | Worker: `acquirePlayerLock` |
| 2 | Atomic ZPOPMIN (Lua) | Worker: `atomicPair` — player appears in exactly one pair |
| 3 | On-chain `inDuel` mapping | Smart contract: reverts duplicate `createDuel` |

The atomic ZPOPMIN is the strongest: once a player is popped from the sorted set, they cannot be popped by a concurrent tick or another worker instance.

**Idempotency key on operator tx**: Include `addr1:addr2:tierUsdc:timestamp` as a memo or nonce parameter if the operator wallet supports it. This prevents duplicate submissions on retry after a network timeout.

## 10. Matchmaking Tick

```typescript
const TICK_INTERVAL_MS = 500;

async function matchmakingTick(): Promise<void> {
  for (const gameType of GAME_TYPES) {
    for (const tier of TIER_AMOUNTS_USDC) {
      await expireStaleQueueEntries(redis, gameType, tier);
      await processPair(redis, gameType, tier, operator);
      await updateQueueStats(redis, gameType, tier);
    }
  }
}

setInterval(() => {
  matchmakingTick().catch(err =>
    logger.error({ err }, 'Matchmaking tick error')
  );
}, TICK_INTERVAL_MS);
```

Keep the tick interval configurable. 500ms gives sub-second matching for popular tiers without hammering Redis.

## 11. Monitoring & Observability

```typescript
async function updateQueueStats(redis: Redis, gameType: string, tierUsdc: number): Promise<void> {
  const queueKey = `matchmaking:${gameType}:${tierUsdc}`;
  const statsKey = `matchmaking:stats:${gameType}:${tierUsdc}`;
  const depth = await redis.zcard(queueKey);

  // Oldest entry wait time
  const oldest = await redis.zrange(queueKey, 0, 0, 'WITHSCORES');
  const oldestScore = oldest.length >= 2 ? parseInt(oldest[1]) : Date.now();
  const waitMs = Date.now() - oldestScore;

  await redis.hset(statsKey, { depth, maxWaitMs: waitMs, updatedAt: Date.now() });

  // Structured log for observability pipeline
  logger.info({
    action: 'queue_stats',
    gameType,
    tierUsdc,
    depth,
    maxWaitMs: waitMs,
  });
}
```

Metrics to track per queue:
- `depth` — current queue length (alert if > 50 for popular tiers)
- `maxWaitMs` — age of oldest entry (alert if > timeout threshold × 0.8)
- `matchRate` — pairs created per minute
- `timeoutRate` — players removed for timeout per minute

## 12. Decision Matrix

| Scenario | Queue Strategy |
|---|---|
| Single Redis instance, single worker | `ZPOPMIN` nativo (Redis 6.2+/8.x) o Lua |
| Multi-worker Railway replicas | Same — `ZPOPMIN` is cluster-safe if queue key stays on one shard |
| Redis Cluster (sharded) | Use hash tag: `matchmaking:{coinflip:1000000}` to pin to one shard |
| No Redis (local dev) | In-memory `Map<string, SortedEntry[]>` + `async-mutex` per queue |
| High-value tiers with low volume | Increase timeout; optionally run separate tick at 2s interval |
| Rating-based matching (future) | Add `ratingBucket` to queue key: `matchmaking:coinflip:1000000:bucket3` |

## 13. Common Pitfalls

| Pitfall | Problem | Fix |
|---|---|---|
| `ZRANGE` + `ZREM` (two commands) | Not atomic — concurrent tick grabs same player | Use `ZPOPMIN` or Lua |
| Locking after dequeue | Player re-joins between dequeue and lock | Lock then dequeue, or dequeue atomically (ZPOPMIN is sufficient) |
| Re-queue without clearing queue-info | Player appears twice in stats | Always `DEL player:{addr}:queue-info` before `ZADD` on re-queue |
| Holding player lock across full tx confirmation | Lock held ~3s per block → 10s TTL expires | Release after submission, track confirmation separately |
| Grace period timer not cleared on reconnect | Player removed from queue after reconnecting | Always `clearTimeout` in `onPlayerReconnect` |
| Skipping on-chain `inDuel` check | Worker bug or race allows two duels for one player | Always check before calling `createDuel` |
| No max queue size | Unbounded growth under attack | `ZCARD` check before `ZADD` |
| Notifying players before Redis state is written | Race: player receives DUEL_CREATED, reconnects, no duel state found | Write Redis state before WS notification |
| Tick runs while pairing still in-flight | Two ticks pair the same players | Use a running-flag or `p-limit(1)` per queue during tick |

## 14. Queue Depth Communication to Frontend

The frontend needs real-time queue depth and estimated wait time to show players "47 players online" and "~12s average wait."

**Redis data (already exists):**
- Queue depth: `ZCARD matchmaking:{gameType}:{tier}`
- Recent match rate: track via `INCR matchmaking:matches:{gameType}:{tier}:minute:{timestamp}` with 5min TTL

**New WS message type:**
```typescript
// ServerMessage (add to packages/shared/src/types/message.ts)
interface MatchmakingStatsMessage {
  type: 'matchmaking_stats';
  data: {
    gameType: number;
    tier: number;
    queueDepth: number;
    estimatedWaitSeconds: number;
    recentMatches: number; // matches in last 5 minutes
  };
}
```

**Push strategy:**
1. Send stats immediately when player joins queue (initial snapshot)
2. Broadcast updated stats every 5 seconds to all players in the same queue
3. On match (pair extracted), broadcast updated depth to remaining queue members

**Estimated wait formula:**
```
avgMatchTimeSeconds = (5 * 60) / max(recentMatches, 1)  // 5-min window
estimatedWait = avgMatchTimeSeconds * (positionInQueue / 2) // pairs
```

**Anti-pattern:** Polling from the frontend — the backend should push stats proactively since it already tracks the data.

## 15. Cross-References

| Topic | Skill / Resource |
|---|---|
| Per-player mutex, Lua scripts | `concurrency-patterns` |
| WebSocket server, message protocol | `ws-protocol` |
| Operator tx retry, nonce queue | `operator-wallet-management` |
| Retry, circuit breaker on `createDuel` | `resilience-patterns` |
| Idempotency keys for tx dedup | `idempotency-patterns` |
| Redis data structure patterns | `redis-patterns` (if available) |
| Tier amounts (USDC values) | `docs/ECONOMY.md` |
| On-chain `inDuel` invariant | `docs/SPEC.md` → Vault contract |
