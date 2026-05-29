# Rate Limiting — Full Reference Scripts

Complete Lua scripts and TypeScript implementations for CryptoDuels backend worker rate limiting.

---

## sliding-window.lua

Atomic sliding window log using a Redis sorted set.
Returns `{allowed, remaining, retryAfterMs}`.

```lua
-- sliding-window.lua
-- KEYS[1]  = rate limit key, e.g. "rl:{playerAddress}:{messageType}"
-- ARGV[1]  = now (Unix ms, from application clock)
-- ARGV[2]  = windowMs (window size in milliseconds)
-- ARGV[3]  = limit (max requests per window)
-- ARGV[4]  = requestId (unique string to avoid sorted set collisions)
-- Returns: { 1, remaining }          -- allowed
--          { 0, 0, retryAfterMs }    -- denied

local key        = KEYS[1]
local now        = tonumber(ARGV[1])
local windowMs   = tonumber(ARGV[2])
local limit      = tonumber(ARGV[3])
local requestId  = ARGV[4]

-- Remove entries outside the window
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - windowMs)

-- Count current entries in window
local count = redis.call('ZCARD', key)

if count < limit then
  -- Add current request
  redis.call('ZADD', key, now, requestId)
  -- TTL = window + 1s buffer so key auto-cleans
  redis.call('PEXPIRE', key, windowMs + 1000)
  return {1, limit - count - 1}
end

-- Denied: calculate retry-after from oldest entry
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local retryAfterMs = windowMs
if oldest[2] then
  retryAfterMs = windowMs - (now - tonumber(oldest[2]))
  if retryAfterMs < 0 then retryAfterMs = 0 end
end

return {0, 0, retryAfterMs}
```

---

## token-bucket.lua

Atomic token bucket using a Redis hash.
Returns `1` (allowed) or `0` (denied).

```lua
-- token-bucket.lua
-- KEYS[1]      = bucket key, e.g. "tb:{playerAddress}"
-- ARGV[1]      = now (Unix ms)
-- ARGV[2]      = capacity (max tokens, integer)
-- ARGV[3]      = refillRatePerMs (float, e.g. 0.0005 for 30/min)
-- Returns: 1 = allowed, 0 = denied

local key            = KEYS[1]
local now            = tonumber(ARGV[1])
local capacity       = tonumber(ARGV[2])
local refillRatePerMs = tonumber(ARGV[3])

-- Read current state
local data      = redis.call('HMGET', key, 'tokens', 'lastRefill')
local tokens    = tonumber(data[1])
local lastRefill = tonumber(data[2])

-- Initialize on first call
if not tokens or not lastRefill then
  tokens     = capacity
  lastRefill = now
end

-- Refill tokens based on elapsed time
local elapsed   = now - lastRefill
local refilled  = elapsed * refillRatePerMs
tokens = math.min(capacity, tokens + refilled)

if tokens >= 1 then
  tokens = tokens - 1
  redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', now)
  -- TTL: time to fully refill + 5s buffer
  local ttlMs = math.ceil((capacity - tokens) / refillRatePerMs) + 5000
  redis.call('PEXPIRE', key, ttlMs)
  return 1
end

-- Not enough tokens — update lastRefill so partial refill is preserved
redis.call('HMSET', key, 'tokens', tokens, 'lastRefill', now)
redis.call('PEXPIRE', key, math.ceil(capacity / refillRatePerMs) + 5000)
return 0
```

---

## rate-limiter.ts

TypeScript class wrapping both algorithms using `ioredis` `defineCommand`.

```typescript
// apps/worker/src/rate-limiting/rate-limiter.ts
import Redis from 'ioredis';
import { readFileSync } from 'fs';
import { join } from 'path';
import { RATE_LIMIT_CONFIG, type MessageType } from './rate-limit-config';

// Load Lua scripts at module init (not per-request)
const slidingWindowLua = readFileSync(
  join(__dirname, '../../lua/sliding-window.lua'),
  'utf8'
);
const tokenBucketLua = readFileSync(
  join(__dirname, '../../lua/token-bucket.lua'),
  'utf8'
);

interface SlidingWindowResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

interface TokenBucketResult {
  allowed: boolean;
}

export class RateLimiter {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;

    // Register custom commands — ioredis handles EVAL vs EVALSHA automatically
    (this.redis as any).defineCommand('slidingWindowCheck', {
      numberOfKeys: 1,
      lua: slidingWindowLua,
    });
    (this.redis as any).defineCommand('tokenBucketCheck', {
      numberOfKeys: 1,
      lua: tokenBucketLua,
    });
  }

  async checkSlidingWindow(
    playerAddress: string,
    messageType: MessageType
  ): Promise<SlidingWindowResult> {
    const cfg = RATE_LIMIT_CONFIG.perType[messageType]
      ?? RATE_LIMIT_CONFIG.perType.default;

    const key       = `rl:${playerAddress}:${messageType}`;
    const now       = Date.now();
    const requestId = `${now}:${Math.random().toString(36).slice(2)}`;

    const result: [number, number, number?] = await (this.redis as any)
      .slidingWindowCheck(key, now, cfg.windowMs, cfg.limit, requestId);

    return {
      allowed:      result[0] === 1,
      remaining:    result[1] ?? 0,
      retryAfterMs: result[2] ?? 0,
    };
  }

  async checkTokenBucket(playerAddress: string): Promise<TokenBucketResult> {
    const cfg = RATE_LIMIT_CONFIG.global;
    const key = `tb:${playerAddress}`;

    const result: number = await (this.redis as any).tokenBucketCheck(
      key,
      Date.now(),
      cfg.capacity,
      cfg.refillRatePerMs
    );

    return { allowed: result === 1 };
  }

  /** Combined check — type-specific first, then global. */
  async check(
    playerAddress: string,
    messageType: MessageType
  ): Promise<{ allowed: boolean; retryAfterMs?: number; reason?: string }> {
    const typeResult = await this.checkSlidingWindow(playerAddress, messageType);
    if (!typeResult.allowed) {
      return {
        allowed:      false,
        retryAfterMs: typeResult.retryAfterMs,
        reason:       `rate_limited:${messageType}`,
      };
    }

    const globalResult = await this.checkTokenBucket(playerAddress);
    if (!globalResult.allowed) {
      return { allowed: false, reason: 'rate_limited:global' };
    }

    return { allowed: true };
  }
}
```

---

## rate-limit-config.ts

All CryptoDuels message type limits as a typed config object.

```typescript
// apps/worker/src/rate-limiting/rate-limit-config.ts

export type MessageType =
  | 'auth'
  | 'join_queue'
  | 'leave_queue'
  | 'ping'
  | 'chat'
  | 'default';

interface SlidingWindowConfig {
  limit:    number;  // max messages per window
  windowMs: number;  // window size in milliseconds
}

interface TokenBucketConfig {
  capacity:        number;  // max burst tokens
  refillRatePerMs: number;  // tokens added per ms (= totalPerMin / 60000)
}

interface RateLimitConfig {
  perType: Record<MessageType, SlidingWindowConfig>;
  global:  TokenBucketConfig;
  ipConnection: SlidingWindowConfig;
}

export const RATE_LIMIT_CONFIG: RateLimitConfig = {
  perType: {
    auth:        { limit: 3,  windowMs: 60_000 },   // brute force prevention
    join_queue:  { limit: 5,  windowMs: 60_000 },   // queue spam prevention
    leave_queue: { limit: 10, windowMs: 60_000 },   // generous
    ping:        { limit: 2,  windowMs: 60_000 },   // heartbeat only
    chat:        { limit: 20, windowMs: 60_000 },
    default:     { limit: 20, windowMs: 60_000 },   // catch-all for unknown types
  },
  global: {
    capacity:        10,                            // burst allowance on connect
    refillRatePerMs: 30 / 60_000,                   // 30 messages/min = 0.0005/ms
  },
  ipConnection: {
    limit:    100,
    windowMs: 60_000,                               // new WS connections per IP/min
  },
} as const;
```

---

## penalty-manager.ts

Tracks violations and escalates: warn → throttle → disconnect.

```typescript
// apps/worker/src/rate-limiting/penalty-manager.ts
import type Redis from 'ioredis';
import type WebSocket from 'ws';

const PENALTY_WINDOW_MS   = 5 * 60 * 1000;  // 5 minutes
const THROTTLE_THRESHOLD  = 3;               // violations before throttle
const DISCONNECT_THRESHOLD = 10;             // violations before disconnect
const THROTTLE_DELAY_MS   = 1000;

export type PenaltyLevel = 'warn' | 'throttle' | 'disconnect';

export class PenaltyManager {
  constructor(private readonly redis: Redis) {}

  async record(playerAddress: string, ws: WebSocket): Promise<PenaltyLevel> {
    const key   = `penalty:${playerAddress}`;
    const count = await this.redis.incr(key);

    if (count === 1) {
      await this.redis.pexpire(key, PENALTY_WINDOW_MS);
    }

    if (count >= DISCONNECT_THRESHOLD) {
      ws.close(4011, 'Rate limit abuse');
      return 'disconnect';
    }

    if (count >= THROTTLE_THRESHOLD) {
      await new Promise(resolve => setTimeout(resolve, THROTTLE_DELAY_MS));
      return 'throttle';
    }

    return 'warn';
  }

  async getCount(playerAddress: string): Promise<number> {
    const val = await this.redis.get(`penalty:${playerAddress}`);
    return val ? parseInt(val, 10) : 0;
  }

  async reset(playerAddress: string): Promise<void> {
    await this.redis.del(`penalty:${playerAddress}`);
  }
}
```

---

## ws-integration.ts

How to plug the rate limiter into the WebSocket message handler.

```typescript
// apps/worker/src/ws/message-handler.ts  (integration excerpt)
import type WebSocket from 'ws';
import type { AuthenticatedSocket } from '../auth/types';
import { RateLimiter } from '../rate-limiting/rate-limiter';
import { PenaltyManager } from '../rate-limiting/penalty-manager';
import type { MessageType } from '../rate-limiting/rate-limit-config';

const rateLimiter   = new RateLimiter(redisClient);
const penaltyManager = new PenaltyManager(redisClient);

export async function handleMessage(
  ws: AuthenticatedSocket,
  raw: string
): Promise<void> {
  // 1. Parse — reject malformed JSON immediately
  let msg: { type: MessageType; [k: string]: unknown };
  try {
    msg = JSON.parse(raw);
  } catch {
    ws.send(JSON.stringify({ type: 'error', code: 'INVALID_JSON' }));
    return;
  }

  // 2. Auth check (SIWE session must exist)
  const player = ws.player;
  if (!player) {
    ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHENTICATED' }));
    return;
  }

  // 3. Rate limiting — BEFORE any business logic
  let checkResult: Awaited<ReturnType<typeof rateLimiter.check>>;
  try {
    checkResult = await rateLimiter.check(player.address, msg.type ?? 'default');
  } catch (err) {
    // Redis unavailable — fail open, log, continue
    logger.error({ err, player: player.address }, 'rate-limiter error — failing open');
    checkResult = { allowed: true };
  }

  if (!checkResult.allowed) {
    const level = await penaltyManager.record(player.address, ws);
    if (level === 'disconnect') return;  // socket already closed

    ws.send(JSON.stringify({
      type:        'error',
      code:        'RATE_LIMITED',
      retryAfter:  checkResult.retryAfterMs ?? 1000,
      reason:      checkResult.reason,
    }));
    return;
  }

  // 4. Route to handler
  await messageRouter.route(msg, player, ws);
}
```

**WebSocket close codes used:**

| Code | Meaning |
|---|---|
| 4011 | Rate limit abuse — client disconnected by penalty manager |
| 4010 | Unauthenticated |
| 4000 | Generic server error |

Standard codes 4000–4999 are reserved for application use per RFC 6455.

---

## increx-fixed-window.ts

Redis 8.8.0 (GA 2026-05-25) — fixed-window counter atómico sin Lua.
`INCREX` combina `INCR + EXPIRE + UBOUND` en un solo comando nativo.

**Cuándo usar**: contadores de alta frecuencia donde la precisión de borde no es crítica
(ping, chat, IP connections). Para `auth` y `join_queue` seguir con sliding window log.

```typescript
// apps/worker/src/rate-limiting/increx-fixed-window.ts
import type { RedisClientType } from 'redis';

export interface FixedWindowResult {
  allowed: boolean;
  current: number;
  /** 0 if allowed; positive if denied (no retry-after from INCREX — use windowMs) */
  retryAfterMs: number;
  windowMs: number;
}

/**
 * Fixed-window rate limiter using Redis 8.8+ INCREX.
 *
 * INCREX key BYINT 1 UBOUND <limit> PX <windowMs> ENX
 *   - UBOUND: skips increment (returns delta=0) once cap is reached
 *   - ENX: only sets TTL when key has no TTL → window does not reset on each request
 *   - Returns [new_value, actual_increment]
 *
 * node-redis native binding not yet available (May 2026) → sendCommand.
 */
export async function checkFixedWindow(
  redis: RedisClientType,
  key: string,
  limit: number,
  windowMs: number
): Promise<FixedWindowResult> {
  const [newVal, delta] = await redis.sendCommand([
    'INCREX', key,
    'BYINT', '1',
    'UBOUND', String(limit),
    'PX',    String(windowMs),
    'ENX',
  ]) as [number, number];

  const allowed = delta > 0;
  return {
    allowed,
    current:      newVal,
    retryAfterMs: allowed ? 0 : windowMs,
    windowMs,
  };
}

/**
 * Drop-in integration for the message handler.
 * Usage: replace checkSlidingWindow for high-volume, low-precision types.
 *
 * Fail-open rule (CryptoDuels): only for matchmaking / chat.
 * Operations touching funds or SIWE → MUST fail-closed (throw, don't catch).
 */
export async function checkFixedWindowSafe(
  redis: RedisClientType,
  key: string,
  limit: number,
  windowMs: number,
  failOpen: boolean
): Promise<FixedWindowResult> {
  try {
    return await checkFixedWindow(redis, key, limit, windowMs);
  } catch (err) {
    if (failOpen) {
      // Redis unavailable — allow through, log
      return { allowed: true, current: 0, retryAfterMs: 0, windowMs };
    }
    throw err;   // fail-closed for fund operations
  }
}
```

### Comparación: INCREX fixed-window vs sliding window log

| Criterio | INCREX fixed-window | Sliding window log (sorted set + Lua) |
|---|---|---|
| Atomicidad | Nativa (sin Lua) | Lua EVAL |
| Precisión | ±1 ventana en bordes (burst posible) | Exacta — cada timestamp almacenado |
| Memoria Redis | O(1) por clave | O(n) — n requests en ventana |
| Velocidad | ~0.3ms | ~0.8ms (ZREMRANGEBYSCORE + ZADD) |
| Usar para | ping, chat, IP connections | auth, join_queue, leave_queue |
| Redis mínimo | 8.8.0 | Cualquier versión |

### Degradation path (Redis < 8.8)

Si el servidor Redis es anterior a 8.8, `INCREX` devuelve error `ERR unknown command`.
Detectar en startup y caer a Lua:

```typescript
let supportsIncreX = false;

async function detectIncreX(redis: RedisClientType): Promise<void> {
  try {
    // Probe con clave temporal
    await redis.sendCommand(['INCREX', '__probe__', 'BYINT', '1', 'PX', '100', 'ENX']);
    supportsIncreX = true;
  } catch {
    supportsIncreX = false;
  }
}
```

_Añadido 2026-05-29 — Redis 8.8.0 GA._
