---
name: concurrency-patterns
description: >-
  Concurrency patterns for CryptoDuels Node.js backend worker.
  Per-player mutex with Redis SETNX+TTL, distributed locks (Redlock),
  matchmaking race condition prevention, bounded parallelism (p-limit),
  async-mutex for in-process locking, atomic Redis operations (Lua scripts),
  concurrent WebSocket message ordering, inDuel on-chain lock pattern,
  pessimistic vs optimistic locking strategies, and fencing tokens.
  Triggers on mutex, lock, race condition, concurrent, parallel,
  SETNX, Redlock, p-limit, async-mutex, matchmaking, double-join,
  bounded concurrency, atomic, Lua script, pessimistic, optimistic.
trigger: "cuando se manejan operaciones concurrentes o se previenen race conditions"
scope: backend
auto_invoke:
  - "Implementing per-player mutex or locks"
  - "Preventing matchmaking race conditions"
  - "Bounding concurrent operator transactions"
  - "Using Redis distributed locks"
  - "Choosing pessimistic vs optimistic locking"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/matchmaking/**"
    - "**/*mutex*"
    - "**/*lock*"
    - "**/*queue*"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/concurrency-examples.md` — load only when implementing mutex, Redlock, or bounded parallelism code
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-04-01. Node.js 24 LTS: `AbortSignal` creation mas rapido, `AsyncLocalStorage` con `AsyncContextFrame` (request tracing). ioredis v5 ESM named import. Redis 8 GA (87% faster). Patrones vigentes.

# Concurrency Patterns — CryptoDuels Worker

## 1. Why Concurrency Matters

Node.js is single-threaded — but async. Every `await` is an interleaving point where another
message handler can run. A player who clicks "join duel" twice in rapid succession sends two
WebSocket messages. Both enter the event loop. At the first `await` in the first handler, the
second handler begins. Without a lock, both may pass the "player not in duel" check simultaneously
and create two duels for the same player.

The `inDuel` mapping on the smart contract is the final safety net — but it costs gas and emits
a revert. The worker must prevent the race locally first.

## 2. Node.js Concurrency Model

```
Handler A:  [check player]--await DB--[create duel]
Handler B:              [check player]--await DB--[create duel]
                        ^
                 interleaves here — both see "not in duel"
```

| Concurrent (requires locks) | Not concurrent (safe) |
|---|---|
| Two `async` handlers for the same player | Synchronous code between two `await`s |
| Timer callback + WS message handler | A single `await` expression itself |
| Multiple RPC calls in-flight | CPU-bound work within one tick |
| Redis GET → ... → SET (two awaits) | `redis.set(key, val, 'NX', 'EX', 30)` (one call) |

**The deceptive part**: Code that looks sequential (`const x = await A(); await B(x)`) can be
interleaved with another caller's execution between A and B. Any shared state mutation across
two awaits is a race condition.

## 3. Per-Player Mutex — THE Key Pattern

**Problem**: Player A's browser fires two "join" messages → both arrive before either is processed.

**Solution**: Redis `SET player:{address}:lock {token} NX EX 30` atomically acquires a lock with
auto-expiry. If the key already exists, `NX` causes the command to return `null` — lock denied.

```typescript
// Quick inline usage — full implementation in references/concurrency-examples.md
const token = crypto.randomUUID();
const acquired = await redis.set(
  `player:${address}:lock`,
  token,
  'NX', 'EX', 30          // NX = only if not exists; EX = expire in 30s
);
if (!acquired) throw new Error('Player operation already in progress');
try {
  // critical section
} finally {
  await releaseLock(redis, `player:${address}:lock`, token); // Lua — only delete if we own it
}
```

**Why a unique token matters**: Without it, a lock that auto-expires while you're in the critical
section could be acquired by another request. Your `DEL` would then release their lock. Store a
UUID as the value; the release Lua script checks it before deleting.

**TTL selection**: 2–3× the expected critical section duration. For matchmaking (~2s): use 10s.
For operator tx submission (~5s): use 30s.

See `references/concurrency-examples.md` → `player-mutex.ts` for the full typed implementation.

## 4. In-Process Mutex (async-mutex)

Use when: single-process worker with no Redis, or Redis is unavailable as a fallback.

```typescript
import { Mutex } from 'async-mutex';

// Per-player mutex map — keys are player addresses
const playerMutexes = new Map<string, Mutex>();

function getPlayerMutex(address: string): Mutex {
  if (!playerMutexes.has(address)) {
    playerMutexes.set(address, new Mutex());
  }
  return playerMutexes.get(address)!;
}

async function handleJoinDuel(address: string) {
  const mutex = getPlayerMutex(address);
  const release = await mutex.acquire();
  try {
    // critical section — only one fiber runs here per address
  } finally {
    release();
  }
}
```

**Always `release()` in `finally`** — failure to do so deadlocks the mutex permanently for that
player until process restart.

| Scenario | Use |
|---|---|
| Single Railway instance, no Redis | `async-mutex` per-key map |
| Redis available (standard setup) | Redis SETNX lock |
| Multi-instance Railway replicas | Redlock (see §5) |
| Limit to N concurrent (not 1) | `Semaphore` from `async-mutex` |

**Memory management**: Clean up the mutex map after a session ends or the player disconnects,
otherwise the `Map` grows unbounded over time.

## 5. Distributed Locks (Redlock)

Use only when running **multiple Railway replicas** of the worker. A single instance does not
need Redlock — it adds latency and complexity for no benefit.

Redlock acquires a lock on a majority (N/2 + 1) of independent Redis nodes. If one node fails,
the lock is still valid.

```typescript
import Redlock from 'redlock';
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL!);
const redlock = new Redlock([redis], {
  driftFactor: 0.01,
  retryCount: 3,
  retryDelay: 200,    // ms between retries
  retryJitter: 100,   // randomization to prevent thundering herd
});

async function handleJoinDuel(address: string) {
  const lock = await redlock.acquire([`lock:player:${address}`], 10_000); // 10s TTL
  try {
    // critical section
  } finally {
    await lock.release();
  }
}
```

**Redis cluster note**: All lock keys must hash to the same node. Use `{redlock}player:{address}`
— the `{redlock}` hash tag ensures consistent routing.

**When NOT to use Redlock**:
- Single worker instance → overkill, adds ~2–5ms latency per lock acquisition
- Redis not available → fall back to `async-mutex`

## 6. Matchmaking Race Conditions

**The double-join problem**: The matchmaking tick fires every 500ms. Player joins queue at tick
T. At T+500ms, the tick dequeues them and begins match creation (async). Before the match is
saved, tick T+1000ms fires and tries to dequeue the same player again.

**Wrong approach**: `LRANGE queue 0 -1` then `LREM` — two separate commands, not atomic.

**Correct approach**: Redis `SPOP` (atomic pop from a Set) or a Lua script for paired dequeue:

```typescript
// Redis Set = no duplicates (player can't join queue twice)
// SPOP = atomically removes and returns one random member
const player1 = await redis.spop('matchmaking:queue');
const player2 = await redis.spop('matchmaking:queue');
if (!player1 || !player2) {
  // put player1 back if no match found
  if (player1) await redis.sadd('matchmaking:queue', player1);
  return;
}
// Both players atomically removed from queue — safe to create duel
```

For tier-based matchmaking (pairing by entry amount), use per-tier Sets:
`matchmaking:queue:tier:50` (50 USDC tier), etc.

See `references/concurrency-examples.md` → `matchmaking-queue.ts` for the Lua atomic-pair
implementation that pops two players atomically.

## 7. Bounded Parallelism (p-limit)

**Problem**: 50 duels resolve simultaneously → worker fires 50 `createDuel` operator transactions
→ RPC rate limit hit (Ronin: 100 req/s HTTP, 10 req/s WS).

**Solution**: `p-limit` caps concurrent in-flight operations.

```typescript
import pLimit from 'p-limit';

// Max 8 concurrent operator tx submissions
const txLimit = pLimit(8);

// Max 20 concurrent balance checks (lighter RPC calls)
const readLimit = pLimit(20);

// Usage — wrap each operation in the limiter
const results = await Promise.all(
  pendingDuels.map(duel =>
    txLimit(() => submitCreateDuel(duel))
  )
);
```

**Choosing the concurrency number**:

| Operation | Recommended limit | Why |
|---|---|---|
| Operator tx submission | 8–10 | Ronin RPC: 100/s HTTP, nonce sequencing |
| Balance / state reads | 20 | Read-only, higher throughput |
| VRF request checks | 5 | Webhook / callback processing |
| WebSocket event fan-out | 50 | In-process, not RPC-bound |

See `references/concurrency-examples.md` → `bounded-sender.ts` for a full nonce-aware tx sender.

## 8. Atomic Redis Operations (Lua Scripts)

When you need to read-then-write in Redis without another client interleaving, use Lua scripts.
Redis executes the entire script atomically — no other command runs while the script is active.

**ioredis `defineCommand` pattern** (preferred over raw `eval`):

```typescript
// Define once at startup
redis.defineCommand('acquireLock', {
  numberOfKeys: 1,
  lua: `
    if redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then
      return 1
    end
    return 0
  `,
});

redis.defineCommand('releaseLock', {
  numberOfKeys: 1,
  lua: `
    if redis.call('GET', KEYS[1]) == ARGV[1] then
      return redis.call('DEL', KEYS[1])
    end
    return 0
  `,
});

// Usage — ioredis caches script SHA automatically (EVALSHA on repeat calls)
const acquired = await (redis as any).acquireLock(
  `player:${address}:lock`,  // KEYS[1]
  token,                      // ARGV[1]
  '10000'                     // ARGV[2] — TTL in ms
);
```

**CryptoDuels use cases for Lua**:

| Use Case | Why Lua? |
|---|---|
| Lock acquire + TTL | `SET NX PX` is already atomic — no Lua needed |
| Lock release (check-then-delete) | GET + DEL must be atomic — requires Lua |
| Pop two players from matchmaking queue | SPOP is atomic for one; SPOP×2 needs Lua for atomicity |
| Increment duel counter if below max | GET + conditional INCR needs Lua |

See `references/concurrency-examples.md` → `lua-scripts.ts` for all reusable scripts.

## 9. WebSocket Message Ordering

**Problem**: Player sends "join" then immediately "cancel". The "join" handler awaits a Redis
write (~1ms). Before it completes, the "cancel" handler runs and finds the player not in queue.
Then "join" completes and the player is stuck in queue.

**Solution**: Per-player promise chain — each new message is chained onto the previous one,
ensuring serial processing per player regardless of async duration.

```typescript
const playerQueues = new Map<string, Promise<void>>();

function enqueueMessage(address: string, handler: () => Promise<void>): void {
  const prev = playerQueues.get(address) ?? Promise.resolve();
  const next = prev.then(handler).catch(err => {
    logger.error({ address, err }, 'Message handler error');
  });
  playerQueues.set(address, next);
}

// Usage in WS message handler
ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString());
  enqueueMessage(player.address, () => handleMessage(player, msg));
});
```

**Cleanup**: On player disconnect, delete the entry from `playerQueues`. The promise chain
resolves naturally; removing the reference allows GC.

See `references/concurrency-examples.md` → `message-serializer.ts` for the full implementation.

## 10. On-Chain Lock: inDuel Mapping

The contract enforces `require(!inDuel[msg.sender])` in `createDuel`. This is the final defense
layer, not the primary one.

**Defense in depth**:

```
Player action
    │
    ▼
Worker: per-player Redis lock (§3)        ← prevents double-processing
    │
    ▼
Worker: WebSocket message queue (§9)      ← ensures serial handling
    │
    ▼
Smart contract: inDuel[player] check      ← ultimate on-chain guarantee
    │
    ▼
Revert if duplicate (costs gas)
```

The worker lock prevents 99% of races. The contract check catches the 1% — e.g., a worker bug,
a stale lock, or a direct contract call bypassing the worker entirely.

**Never skip the worker-side lock** because the contract exists. Gas waste and reverts degrade UX
and inflate operator costs.

## 11. Distributed Locking Deep Dive (Redlock)

**Redlock algorithm** (multiple Redis nodes, or single for MVP): (1) get current time, (2) `SET key value NX PX ttl` on each node, (3) lock acquired if majority succeed AND elapsed < TTL, (4) on failure, release ALL nodes.

See §3 and §8 for acquire/release implementation with ioredis.


**Anti-pattern: distributed locks for performance**. Distributed locks are for **correctness**
-- ensuring a player can't be in two duels. They add 2-5ms latency per acquisition. For
throughput limiting, use a token bucket or `p-limit` (§7) instead.

## 12. Pessimistic vs Optimistic Locking

Two fundamental strategies for preventing concurrent modification of shared state.

**Pessimistic**: Acquire an exclusive lock **before** reading/writing. No other operation
proceeds until the lock is released. This is the mutex pattern from `3-`5.


**Optimistic**: Read state + version, operate, write **only if version unchanged**. Retry on conflict.


**Optimistic implementation with Redis WATCH**:

```typescript
async function optimisticJoinQueue(address: string, tier: number): Promise<boolean> {
  const MAX_RETRIES = 3;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    await redis.watch(`player:${address}:state`);
    const state = await redis.get(`player:${address}:state`);
    if (state === 'in_duel' || state === 'in_queue') {
      await redis.unwatch();
      return false;
    }
    const result = await redis.multi()
      .set(`player:${address}:state`, 'in_queue')
      .sadd(`matchmaking:queue:tier:${tier}`, address)
      .exec();
    if (result) return true; // transaction succeeded
    // null = key modified by another client, retry
  }
  throw new Error(`Optimistic lock failed after ${MAX_RETRIES} retries`);
}
```

**Comparison**:

| Aspect | Pessimistic (mutex) | Optimistic (version/nonce) |
|---|---|---|
| Lock acquired | Before operation | No lock — conflict at write |
| Concurrency | Serialized (one at a time) | Parallel reads, serial writes |
| Retry cost | Waits on lock (blocking) | Retries entire operation |
| Best when | High contention, expensive ops | Low contention, cheap retries |
| Failure mode | Deadlock if not released | Starvation under high contention |
| CryptoDuels use | createDuel, withdrawal, operator tx | Queue join, lobby state checks |

**On-chain parallel**: The `inDuel` mapping in the Vault contract is **pessimistic locking at
the contract level**. `require(!inDuel[player])` acts as an atomic check-and-set in the EVM --
only one transaction per block can flip a player's `inDuel` from false to true.

**CryptoDuels decision**:

| Operation | Strategy | Why |
|---|---|---|
| createDuel / withdrawal | **Pessimistic** | Moves funds — duplication = loss. Retry cost (gas) too high |
| Operator tx submission | **Pessimistic** | Nonce must be sequential; parallel = nonce collision |
| Queue join / lobby browse | **Optimistic OK** | Cheap retries, high read concurrency, rare conflicts |
| Balance display / reads | **No lock needed** | Read-only, eventual consistency acceptable |

**Rule of thumb**: Money/transactions — pessimistic. Queries/queues with cheap retries — optimistic.

## 13. Decision Tree

| Scenario | Pattern |
|---|---|
| Prevent double-join for same player | Redis SETNX lock (§3) |
| No Redis available / local dev | async-mutex per-key map (§4) |
| Multiple worker replicas (Railway) | Redlock (§5, §11) |
| Matchmaking tick — dequeue race | SPOP or Lua atomic pop (§6) |
| Rate-limiting RPC calls | p-limit (§7) |
| Read-modify-write in Redis | Lua script (§8) |
| WS message order per player | Promise chain queue (§9) |
| Last-resort duplicate duel prevention | inDuel contract check (§10) |
| Limit concurrent balance checks | p-limit with higher N (§7) |
| Long operation exceeds lock TTL | Lock renewal / extend Lua script (§8) |
| Stale lock after TTL expiry | Fencing token pattern (§11) |
| Fund operation (deposit/withdraw) | Pessimistic lock (§12) |
| Queue join with low contention | Optimistic lock with WATCH (§12) |

## 14. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|---|---|---|
| `SETNX key` then `EXPIRE key` (two calls) | Not atomic — crash between calls = deadlock | Use `SET key val NX EX ttl` |
| `DEL key` to release without value check | Releases another client's lock on TTL race | Use Lua check-then-delete |
| No TTL on lock | Crash = permanent deadlock | Always set `EX` / `PX` |
| Sharing one `Mutex` across all players | Serializes the entire worker globally | Use per-player `Map<string, Mutex>` |
| `Promise.all` without p-limit on RPC calls | Hits Ronin rate limit (100 req/s) | Wrap with `pLimit(8)` |
| LRANGE + LREM for matchmaking dequeue | Two commands = not atomic | Use `SPOP` or Lua |
| Not cleaning up `playerQueues` map | Memory leak on player disconnect | `playerQueues.delete(address)` on close |
| Redlock on single-instance worker | Unnecessary latency (~2–5ms/lock) | Use in-process mutex or SETNX |
| Mutexes as a substitute for idempotency | Lock expiry still allows duplicate tx on retry | Combine with idempotency keys |
| Holding lock across `createDuel` tx wait | Lock held for block confirmation time (~3s) | Release after submission, not confirmation |
| Omitting `finally` in mutex release | Deadlock on exception in critical section | Always `try/finally { release() }` |
| Growing `playerMutexes` map unbounded | Memory leak over time | Delete mutex on player session end |
| Distributed lock for rate limiting | Wrong tool -- adds latency, doesn't control rate | Use token bucket or p-limit (§7) |
| Optimistic lock on fund operations | Retry = potential double-spend or gas waste | Use pessimistic lock for money ops |

## 15. Reference Map

| Topic | Reference |
|---|---|
| Full code examples | `references/concurrency-examples.md` |
| Operator nonce management | `.claude/skills/operator-wallet-management` |
| Idempotency for tx retries | `.claude/skills/idempotency-patterns` (if available) |
| WebSocket protocol spec | `.claude/skills/ws-protocol` |
| ioredis Lua defineCommand | https://github.com/redis/ioredis#lua-scripting |
| async-mutex API | https://github.com/DirtyHairy/async-mutex |
| p-limit API | https://github.com/sindresorhus/p-limit |
| Redlock algorithm | https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/ |
