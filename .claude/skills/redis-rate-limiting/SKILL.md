---
name: redis-rate-limiting
description: >-
  Redis-based rate limiting for CryptoDuels backend worker. Sliding window
  (sorted sets + Lua), token bucket, per-player and per-message-type WS
  limits, global rate limiting, Lua scripts for atomic check-and-increment,
  penalty escalation (warn → throttle → disconnect), and algorithm
  comparison (fixed window vs sliding window vs token bucket).
  Triggers on rate limit, throttle, sliding window, token bucket,
  per-player limit, ZRANGEBYSCORE, message rate, abuse prevention.
trigger: "cuando se implementa rate limiting en el backend worker"
scope: backend
auto_invoke:
  - "Implementing per-player rate limiting in the worker"
  - "Choosing rate limiting algorithm for WebSocket messages"
  - "Writing Redis Lua scripts for atomic rate checks"
  - "Configuring message-type-specific rate limits"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*rate*"
    - "**/*throttle*"
    - "**/*limit*"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/rate-limit-scripts.md` — load only when writing or reviewing Redis Lua scripts for atomic rate limit checks
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Redis Rate Limiting — CryptoDuels Backend Worker

## 1. Rate Limiting Landscape

Understand which skill owns which layer before implementing:

| Skill | Scope | When to use |
|---|---|---|
| `nextjs-rate-limiting-protection` | Frontend API routes, Next.js middleware, proxy.ts | HTTP endpoints, SSR route protection |
| `security-hardening-app` | Security overview, brief Redis mention | General threat model |
| **`redis-rate-limiting` (THIS)** | Backend WS worker, per-player messages, per-type limits, full algorithms | Anything in `apps/worker/` |

## 2. Algorithm Comparison

| Algorithm | Accuracy | Memory | Burst handling | Complexity | Best for |
|---|---|---|---|---|---|
| Fixed window | Low — boundary burst doubles allowed rate | Low | Poor | Lowest | Coarse IP blocking only |
| Sliding window log (sorted set) | Exact | High — stores every timestamp | Good | High | Auth, join_queue — low volume, must be accurate |
| Sliding window counter | Good — uses weighted prev+current | Low | Good | Medium | High-volume global counters |
| Token bucket | Good | Low — just tokens + timestamp | Excellent — controlled burst | Medium | Global per-player (30/min burst of 10) |
| Leaky bucket | Good | Low | Poor — strict drain | Medium | Not needed for WS |

**Decision for CryptoDuels:**
- Per-message-type limits → **sliding window log** (sorted set + Lua). Low cardinality (one key per player per type), accuracy matters (auth brute force).
- Global per-player limit → **token bucket**. Allows a short burst when a player first connects, then enforces the average.

## 3. CryptoDuels Rate Limits

All limits apply per authenticated player address.

| Message type | Limit | Window | Reason |
|---|---|---|---|
| `auth` | 3 | 60s | Brute force prevention |
| `join_queue` | 5 | 60s | Queue spam prevention |
| `leave_queue` | 10 | 60s | Generous — user changes mind |
| `ping` | 2 | 60s | Heartbeat only |
| `chat` / unknown | 20 | 60s | Catch-all |
| **Global per-player** | 30 | 60s | Total messages/min, token bucket with burst=10 |
| **Connection rate per IP** | 100 | 60s | New WS connections/min (sliding window counter) |

Redis key patterns:
- Per-type: `rl:{playerAddress}:{messageType}` (sorted set)
- Global player: `tb:{playerAddress}` (hash: `tokens`, `lastRefill`)
- IP connections: `ip:{ipAddress}:conn` (counter with TTL)

## 4. Sliding Window Log — Primary Algorithm

Uses a Redis sorted set. Score = timestamp (ms), member = unique request ID.

**Key properties:**
- Atomic via Lua — no TOCTOU race condition
- `ZREMRANGEBYSCORE` removes expired entries
- `ZCARD` counts current window
- `ZADD` adds new entry only if under limit
- `PEXPIRE` auto-cleans the key

**Inline Lua (abbreviated — full script in `references/rate-limit-scripts.md`):**

```lua
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local reqId = ARGV[4]

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - windowMs)
local count = redis.call('ZCARD', KEYS[1])
if count < limit then
  redis.call('ZADD', KEYS[1], now, reqId)
  redis.call('PEXPIRE', KEYS[1], windowMs + 1000)
  return {1, limit - count - 1}   -- allowed, remaining
end
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
local retryAfter = oldest[2] and (windowMs - (now - tonumber(oldest[2]))) or windowMs
return {0, 0, retryAfter}         -- denied, remaining=0, retry-after ms
```

**ioredis integration via `defineCommand`:**

```typescript
redis.defineCommand('slidingCheck', {
  numberOfKeys: 1,
  lua: slidingWindowScript,   // loaded from references/
});
const [allowed, remaining, retryAfter] = await redis.slidingCheck(
  `rl:${playerAddress}:${type}`,
  Date.now(), windowMs, limit, `${Date.now()}:${Math.random()}`
);
```

## 5. Token Bucket — Global Per-Player Limit

Stored as a Redis hash: `{ tokens: float, lastRefill: timestamp }`.

Allows a burst up to `capacity` then enforces `refillRate` tokens/second.

**When to use:** global per-player limit where brief spikes (reconnect + replay) are legitimate.

```lua
-- Full script in references/rate-limit-scripts.md (token-bucket.lua)
local now = tonumber(ARGV[1])
local capacity = tonumber(ARGV[2])
local refillRate = tonumber(ARGV[3])  -- tokens per ms

local data = redis.call('HMGET', KEYS[1], 'tokens', 'lastRefill')
local tokens = tonumber(data[1]) or capacity
local lastRefill = tonumber(data[2]) or now

local elapsed = now - lastRefill
local newTokens = math.min(capacity, tokens + elapsed * refillRate)

if newTokens >= 1 then
  redis.call('HMSET', KEYS[1], 'tokens', newTokens - 1, 'lastRefill', now)
  redis.call('PEXPIRE', KEYS[1], math.ceil(capacity / refillRate) + 5000)
  return 1  -- allowed
end
return 0    -- denied
```

Config for CryptoDuels: `capacity=10`, `refillRate=30/60000` (30 tokens per 60s = 0.0005/ms).

## 6. Penalty Escalation

Track violations in Redis. Key: `penalty:{playerAddress}` (hash).

| Level | Trigger | Action | Code |
|---|---|---|---|
| `warn` | First rate limit hit | Send `{ type: "error", code: "RATE_LIMITED", retryAfter }` | — |
| `throttle` | 3+ violations in 5min | Delay processing by 1000ms | — |
| `disconnect` | 10+ violations in 5min | Close socket | 4011 |

**Escalation flow:**
1. Rate limit fires → increment `penalty:{address}:count` with TTL 300s.
2. Count 1–2: warn only.
3. Count 3–9: throttle — `await sleep(1000)` before processing.
4. Count 10+: `ws.close(4011, 'Rate limit abuse')`.

Full `PenaltyManager` class in `references/rate-limit-scripts.md`.

## 7. Multi-Tier Rate Limiting

Apply checks in this order (cheapest first):

```
message arrives
  → [1] check type-specific sliding window   (rl:{player}:{type})
      → denied? → penalty escalation → reject
  → [2] check global token bucket            (tb:{player})
      → denied? → penalty escalation → reject
  → route to handler
```

Never check global first — type-specific is tighter and cheaper when the player is abusing one specific type (e.g., repeated `join_queue` spam).

## 8. Integration with ws-protocol

In the WS message handler, rate checks go **after** JSON parse and auth check, **before** type routing:

```typescript
// apps/worker/src/ws/message-handler.ts
async function handleMessage(ws: AuthenticatedSocket, raw: string) {
  const msg = parseMessage(raw);           // throw on invalid JSON
  const player = ws.player;               // set during SIWE auth

  // Rate limiting — both checks must pass
  const typeResult = await rateLimiter.checkSlidingWindow(
    player.address, msg.type
  );
  if (!typeResult.allowed) {
    await penaltyManager.record(player.address, ws);
    return sendError(ws, 'RATE_LIMITED', typeResult.retryAfter);
  }

  const globalResult = await rateLimiter.checkTokenBucket(player.address);
  if (!globalResult.allowed) {
    await penaltyManager.record(player.address, ws);
    return sendError(ws, 'RATE_LIMITED_GLOBAL');
  }

  // Route message
  await messageRouter.route(msg, player, ws);
}
```

See `references/rate-limit-scripts.md` for the full `RateLimiter` class.

## 9. Monitoring Rate Limits

Metrics to expose (Prometheus-compatible labels):

| Metric | Type | Labels | Alert |
|---|---|---|---|
| `cryptoduels_rate_limited_total` | counter | `type` | Spike > 50/min on `auth` |
| `cryptoduels_rate_limit_penalty_total` | counter | `level` (warn/throttle/disconnect) | Any disconnect spike |
| `cryptoduels_rate_limit_redis_errors_total` | counter | — | Any > 0 → fail open |

**Fail open:** If Redis is unreachable, log the error and allow the message through. Blocking all traffic during a Redis outage is worse than briefly allowing excess messages.

```typescript
try {
  const result = await rateLimiter.checkSlidingWindow(address, type);
  if (!result.allowed) return rejectMessage(ws, result);
} catch (err) {
  metrics.redisErrors.inc();
  logger.error({ err }, 'rate-limiter Redis error — failing open');
  // continue to handler
}
```

## 10. Anti-Patterns

| Anti-pattern | Problem | Fix |
|---|---|---|
| In-memory rate limiting per worker instance | Multi-instance workers each have separate state — limit is multiplied by instance count | Use Redis for shared state |
| Fixed window without Lua atomicity | INCR + EXPIRE as separate calls → key can lose TTL on crash | Wrap in Lua |
| Fixed window (no sliding) | Boundary burst: 2× allowed requests in 2s | Use sliding window for type limits |
| Rate limiting after processing | Work is already done before the check | Check before routing |
| No penalty escalation | Repeated offenders just get error messages, keep hammering | Track violation counts → disconnect |
| Using player IP as key (WS) | Multiple players on shared NAT get grouped | Use authenticated player address |
| TTL = windowSize exactly | Key may expire mid-window leaving ghost state | TTL = windowSize + buffer (1s) |
| Blocking all traffic on Redis failure | Redis outage = full outage | Fail open with logging |
| Storing unlimited sorted set entries | Memory grows unbounded | `ZREMRANGEBYSCORE` + `PEXPIRE` on every call |

## 11. Reference Map

| Skill / File | Relationship |
|---|---|
| `nextjs-rate-limiting-protection` | Frontend HTTP rate limiting — complements this skill |
| `security-hardening-app` | Security threat model that motivates rate limiting |
| `concurrency-patterns` | Mutex per player for duel operations alongside rate limiting |
| `ws-protocol` | WS message handler where rate limiter integrates |
| `references/rate-limit-scripts.md` | Full Lua scripts, TypeScript classes, config constants |
