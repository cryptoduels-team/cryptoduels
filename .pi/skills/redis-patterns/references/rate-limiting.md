# Redis Rate Limiting — Deep Dive Reference

> **Corregido 2026-11-17.** Este archivo compara algoritmos; **no describe el codigo del worker**. Lo que corre hoy es **GCRA** en un solo script Lua (`apps/worker/src/infra/rate-limit-gateway.ts`, clave `cryptoduels:rl:{sha256}`), documentado en §11 del `SKILL.md`. Ni el sliding window log ni el token bucket de abajo estan implementados, y sus nombres de clave (`rl:*`, `tb:*`, `ip:*:conn`) violan la convencion `cryptoduels:` — no los copies a codigo nuevo. "Penalty escalation" tampoco existe. Lo que sigue vale como comparativa para decidir, no como referencia de implementacion.

Detailed Lua scripts, algorithm comparisons, penalty escalation, and full RateLimiter class.
Load this file only when implementing or debugging rate limiting in the worker.

## Algorithm Comparison

| Algorithm | Accuracy | Memory | Burst handling | Complexity | Best for |
|---|---|---|---|---|---|
| Fixed window | Low — boundary burst doubles allowed rate | Low | Poor | Lowest | Coarse IP blocking only |
| Sliding window log (sorted set) | Exact | High — stores every timestamp | Good | High | Auth, join_queue — low volume, must be accurate |
| Sliding window counter | Good — weighted prev+current | Low | Good | Medium | High-volume global counters |
| Token bucket | Good | Low — just tokens + timestamp | Excellent — controlled burst | Medium | Global per-player (30/min burst of 10) |

**Decision for CryptoDuels (historica, superada por el codigo):**
- ~~Per-message-type limits → **sliding window log** (sorted set + Lua)~~
- ~~Global per-player limit → **token bucket**~~
- **Real, 2026-11-17: GCRA en Lua** para todo — dos campos (`t`, `c`) por clave, sin borde de ventana, un solo `EVAL` por decision. Ver §11 del SKILL.md.

---

## CryptoDuels Rate Limits

All limits apply per authenticated player address.

| Message type | Limit | Window | Reason |
|---|---|---|---|
| `auth` | 3 | 60s | Brute force prevention |
| `join_queue` | 5 | 60s | Queue spam prevention |
| `leave_queue` | 10 | 60s | Generous — user changes mind |
| `ping` | 2 | 60s | Heartbeat only |
| `chat` / unknown | 20 | 60s | Catch-all |
| **Global per-player** | 30 | 60s | Token bucket with burst=10 |
| **Connection rate per IP** | 100 | 60s | New WS connections/min |

Redis key patterns:
- Per-type: `rl:{playerAddress}:{messageType}` (sorted set)
- Global player: `tb:{playerAddress}` (hash: `tokens`, `lastRefill`)
- IP connections: `ip:{ipAddress}:conn` (counter with TTL)

---

## Sliding Window Log Lua Script

```lua
-- KEYS[1]: rate limit key (sorted set)
-- ARGV[1]: now (ms timestamp)
-- ARGV[2]: windowMs
-- ARGV[3]: limit
-- ARGV[4]: unique request ID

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
  lua: slidingWindowScript,
});

const [allowed, remaining, retryAfter] = await redis.slidingCheck(
  `rl:${playerAddress}:${type}`,
  Date.now(), windowMs, limit, `${Date.now()}:${Math.random()}`
);
```

---

## Token Bucket Lua Script

```lua
-- KEYS[1]: bucket key (hash)
-- ARGV[1]: now (ms)
-- ARGV[2]: capacity
-- ARGV[3]: refillRate (tokens per ms)

local now = tonumber(ARGV[1])
local capacity = tonumber(ARGV[2])
local refillRate = tonumber(ARGV[3])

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

---

## Penalty Escalation

Track violations in Redis. Key: `penalty:{playerAddress}` (hash).

| Level | Trigger | Action | WS Code |
|---|---|---|---|
| `warn` | First rate limit hit | Send `{ type: "error", code: "RATE_LIMITED", retryAfter }` | — |
| `throttle` | 3+ violations in 5min | Delay processing by 1000ms | — |
| `disconnect` | 10+ violations in 5min | Close socket | 4011 |

```typescript
class PenaltyManager {
  async record(address: string, ws: AuthenticatedSocket): Promise<void> {
    const key = `penalty:${address}`;
    const count = await redis.incr(key);
    await redis.expire(key, 300); // 5-minute window

    if (count >= 10) {
      ws.close(4011, 'Rate limit abuse');
    } else if (count >= 3) {
      // throttle — delay processing
      await sleep(1000);
    }
    // else: warn only (already sent RATE_LIMITED error)
  }
}
```

---

## Multi-Tier Check Order

Apply checks cheapest first:

```typescript
async function handleMessage(ws: AuthenticatedSocket, raw: string) {
  const msg = parseMessage(raw);
  const player = ws.player;

  // 1. Type-specific sliding window (tighter, cheaper first)
  const typeResult = await rateLimiter.checkSlidingWindow(player.address, msg.type);
  if (!typeResult.allowed) {
    await penaltyManager.record(player.address, ws);
    return sendError(ws, 'RATE_LIMITED', typeResult.retryAfter);
  }

  // 2. Global token bucket
  const globalResult = await rateLimiter.checkTokenBucket(player.address);
  if (!globalResult.allowed) {
    await penaltyManager.record(player.address, ws);
    return sendError(ws, 'RATE_LIMITED_GLOBAL');
  }

  await messageRouter.route(msg, player, ws);
}
```

---

## Monitoring Metrics

| Metric | Type | Labels | Alert |
|---|---|---|---|
| `cryptoduels_rate_limited_total` | counter | `type` | Spike > 50/min on `auth` |
| `cryptoduels_rate_limit_penalty_total` | counter | `level` (warn/throttle/disconnect) | Any disconnect spike |
| `cryptoduels_rate_limit_redis_errors_total` | counter | — | Any > 0 → fail open |

**Fail open**: If Redis is unreachable, log and allow the message through. A Redis outage causing full traffic block is worse than briefly allowing excess messages.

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

---

## Anti-Patterns

| Anti-pattern | Problem | Fix |
|---|---|---|
| In-memory rate limiting per worker instance | Multi-instance workers each have separate state | Use Redis for shared state |
| Fixed window without Lua atomicity | INCR + EXPIRE as separate calls → key can lose TTL on crash | Wrap in Lua |
| Fixed window (no sliding) | Boundary burst: 2× allowed requests in 2s | Use sliding window for type limits |
| Rate limiting after processing | Work is already done before the check | Check before routing |
| No penalty escalation | Repeated offenders just get error messages | Track violation counts → disconnect |
| Using player IP as key (WS) | Multiple players on shared NAT get grouped | Use authenticated player address |
| TTL = windowSize exactly | Key may expire mid-window | TTL = windowSize + buffer (1s) |
| Blocking all traffic on Redis failure | Redis outage = full outage | Fail open with logging |
| Storing unlimited sorted set entries | Memory grows unbounded | `ZREMRANGEBYSCORE` + `PEXPIRE` on every call |
