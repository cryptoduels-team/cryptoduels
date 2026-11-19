/**
 * Internal rate-limit gateway — GCRA over Redis, HMAC-SHA256 authenticated.
 *
 * Called by `apps/web` serverless instances via POST /internal/rate-limit.
 * A single Lua EVAL atomically enforces the Greedy Counter Rate Algorithm
 * so concurrent serverless callers cannot race on the Redis counter.
 *
 * Key shape: `cryptoduels:rl:<sha256(key)>` — the caller-supplied key is
 * hashed before touching Redis so arbitrary strings cannot collide with
 * other keyspaces and raw IPs are never stored.
 *
 * Failure policy (Redis down): fail OPEN (allowed=true). A Redis outage
 * must never take user-facing routes down — the worst case is a temporary
 * relaxation of limits.
 *
 * Secret: `INTERNAL_RATE_LIMIT_SECRET` env var. When unset the gateway
 * returns 404 (feature disabled), never 401.
 *
 * Invariant: no raw key, signature, or secret is ever written to logs
 * or Redis. Only the SHA-256 hash of the key appears in the Redis key.
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import type { Redis } from 'ioredis';
import { z } from 'zod';
import { metrics } from '../infra/metrics.js';
import { logger } from '../logger.js';

// ---------------------------------------------------------------------------
// Zod 4 schemas (runtime validation)
// ---------------------------------------------------------------------------

/**
 * Inbound body for POST /internal/rate-limit.
 * Validates every field; invalid input returns 400 with an error string.
 */
const RateLimitBodySchema = z.object({
  /** Caller-supplied identifier (IP, user ID, API key, etc.). 1–256 chars. */
  key: z.string().min(1).max(256),
  /** Max tokens allowed in the window. 1–1 000 000. */
  limit: z.number().int().min(1).max(1_000_000),
  /** Window duration in milliseconds. 100–86 400 000 (24 h). */
  windowMs: z.number().int().min(100).max(86_400_000),
});

/** Type-safe version of the parsed body. */
type RateLimitBody = z.infer<typeof RateLimitBodySchema>;

// ---------------------------------------------------------------------------
// GCRA pure decision math — used by both the Lua script and unit tests
// ---------------------------------------------------------------------------

/**
 * Time between two allowed requests, in whole milliseconds.
 *
 * Ceil, not divide: Lua stores the GCRA counter as a string, which keeps about
 * 14 significant digits, so a fractional counter (60000 / 7 = 8571.428…) does
 * not round-trip exactly. The counter then drifts a hair per call and the pure
 * replica disagrees with the script at the boundary — measured against real
 * Redis: the script reported 6 remaining where the replica said 5. Integer
 * milliseconds keep the state exact, so the in-process path (no Redis) and the
 * Redis path grant exactly the same number of requests.
 */
export function gcraPeriodMs(limit: number, windowMs: number): number {
  return Math.ceil(windowMs / limit);
}

/**
 * Pure GCRA decision function.
 *
 * Mirrors the Lua script exactly so unit tests cover the same
 * algorithmic path without touching Redis. Feed it `gcraPeriodMs` and it agrees
 * with the script call for call; this is verified against a real Redis in
 * rate-limit-gateway.wire.test.ts.
 *
 * @param state — previous state (null for first request)
 * @param now — current epoch milliseconds
 * @param limit — max requests per window
 * @param windowMs — window duration in ms
 * @returns { state, allowed, remaining, retryAfterMs }
 */
export function gcraDecision(
  state: { t: number; c: number } | null,
  now: number,
  limit: number,
  windowMs: number,
): { state: { t: number; c: number }; allowed: boolean; remaining: number; retryAfterMs: number } {
  const period = gcraPeriodMs(limit, windowMs);
  const theta = windowMs;

  let lastT: number;
  let counter: number;

  if (state === null) {
    // First request: initialise (counter=0 so first request adds period,
    // leaving limit-1 slots)
    lastT = now;
    counter = 0;
  } else {
    lastT = state.t;
    counter = state.c;

    // Drift counter back by elapsed time, clamp at [0, theta].
    // A full window of idleness returns the bucket to FULL (counter 0), not
    // to one consumed slot: `counter = period` would silently leave the
    // caller with `limit - 1` slots after every idle period.
    const dt = Math.max(0, now - lastT);
    counter = Math.max(0, counter - dt);
    lastT = now;
  }

  // GCRA: allowed only if the next request would still fit within theta
  let allowed = false;
  let remaining = 0;
  let retryAfterMs = 0;

  if (counter + period <= theta) {
    counter = counter + period;
    allowed = true;
  }

  if (counter > theta) {
    remaining = 0;
    retryAfterMs = now + (counter - theta);
  } else {
    remaining = Math.floor((theta - counter) / period);
    if (remaining > limit) {
      remaining = limit;
    }
    retryAfterMs = now + period;
  }

  return {
    state: { t: lastT, c: counter },
    allowed,
    remaining,
    retryAfterMs,
  };
}

// ---------------------------------------------------------------------------
/**
 * GCRA Lua script (atomic on Redis).
 * The Greedy Counter Rate Algorithm:
 *   - `limit` = max requests (tokens) per window
 *   - `windowMs` = window duration in ms
 *   - `period` = windowMs / limit  (time between allowed requests)
 *   - `theta` = limit * period = windowMs  (total capacity in time units)
 *   - Each request advances `t` (current time).
 *   - If `t - last_t > period` → the counter was reset (window expired).
 *   - If `t - last_t <= period` → allowed only if `counter + period <= theta`.
 *   - `remaining` = max(0, floor((theta - counter) / period)).
 *
 * We store `last_t` (epoch ms) and `counter` (accumulated time).
 * The Lua script returns: allowed, remaining, retryAfterMs.
 */

export const GCRA_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local period = tonumber(ARGV[3])  -- gcraPeriodMs(): ceil(windowMs/limit), in ms
local theta = tonumber(ARGV[4])   -- windowMs

local last_t = tonumber(redis.call('HGET', key, 't'))
local counter = tonumber(redis.call('HGET', key, 'c'))

if last_t == nil then
  -- First request: initialise (counter=0 so first request adds period, leaving
  -- limit-1 slots)
  last_t = now
  counter = 0
else
  -- Drift counter back by elapsed time; a full idle window returns the
  -- bucket to FULL (counter 0), never to period (which would cost the
  -- caller one slot after every idle period).
  local dt = now - last_t
  if dt < 0 then dt = 0 end
  counter = counter - dt
  if counter < 0 then counter = 0 end
  last_t = now
end

-- Check if this request is allowed
-- GCRA: allowed only if the next request would still fit within theta
local allowed = 0
local remaining = 0
local retryAfterMs = 0

if counter + period <= theta then
  counter = counter + period
  allowed = 1
end

if counter > theta then
  remaining = 0
  retryAfterMs = math.floor(now + (counter - theta))
else
  remaining = math.floor((theta - counter) / period)
  if remaining > limit then
    remaining = limit
  end
  retryAfterMs = math.floor(now + period)
end

-- Store state
redis.call('HSET', key, 't', tostring(last_t))
redis.call('HSET', key, 'c', tostring(counter))

-- Expire the counter with the GCRA window (REDIS-KEYSPACE.md §3.5: TTL =
-- window). Refreshed atomically on every call; after a full idle window the
-- counter has decayed to 0, so an expired key behaves exactly like fresh
-- initial state.
redis.call('PEXPIRE', key, theta)

return {allowed, remaining, tostring(retryAfterMs)}
`;

// ---------------------------------------------------------------------------
// HMAC auth helpers
// ---------------------------------------------------------------------------

/**
 * Verify the HMAC-SHA256 signature on the request.
 *
 * @param secret — the `INTERNAL_RATE_LIMIT_SECRET` value
 * @param timestamp — unix seconds from `x-internal-timestamp`
 * @param signature — hex HMAC from `x-internal-signature`
 * @param rawBody — the raw request body string
 * @returns true when the signature is valid and the timestamp is within ±30 s
 * @throws never — returns false on any validation failure
 *
 * Invariant: constant-time comparison via `timingSafeEqual` prevents
 * timing side-channels on the secret.
 */
function verifySignature(
  secret: string,
  timestamp: number,
  signature: string,
  rawBody: string,
): boolean {
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > 30) {
    return false;
  }
  const payload = `${timestamp}.${rawBody}`;
  const expected = createHmac('sha256', secret).update(payload).digest('hex');

  // Validate that signature is exactly 64 hex chars (32 bytes = SHA-256).
  // Invalid length means Buffer.from(…,'hex') would produce a different
  // length and timingSafeEqual would THROW → 500 instead of 401.
  if (!/^[0-9a-f]{64}$/i.test(signature)) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(expected, 'hex');
    const signatureBuf = Buffer.from(signature, 'hex');
    return timingSafeEqual(expectedBuf, signatureBuf);
  } catch {
    // Should never happen given the regex guard, but safety net
    return false;
  }
}

// ---------------------------------------------------------------------------
// Rate-limit decision
// ---------------------------------------------------------------------------

/**
 * Check whether a request is allowed under the GCRA.
 *
 * @param redis — ioredis client (may be a mock in tests)
 * @param hashedKey — SHA-256 hex of the caller key (used as Redis key suffix)
 * @param limit — max requests per window
 * @param windowMs — window duration
 * @returns the rate-limit decision (allowed, remaining, retryAfterMs)
 *
 * On Redis failure: fail OPEN (allowed=true), increment degraded counter,
 * log a structured warning. A Redis outage must not take user-facing routes
 * down.
 */
async function checkRateLimit(
  redis: Redis,
  hashedKey: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterMs: number }> {
  const period = gcraPeriodMs(limit, windowMs);
  const theta = windowMs;

  try {
    const now = Date.now();
    const result = (await redis.eval(
      GCRA_LUA,
      1,
      `cryptoduels:rl:${hashedKey}`,
      now.toString(),
      limit.toString(),
      period.toString(),
      theta.toString(),
    )) as [number, number, string];

    return {
      allowed: result[0] === 1,
      remaining: Number(result[1]),
      retryAfterMs: Number(result[2]),
    };
  } catch (err) {
    // Redis error: fail open.
    // A Redis outage must NOT take user-facing routes down — the worst
    // case is a temporary relaxation of limits (more requests than configured).
    metrics.ratelimitDegraded.increment();
    logger.warn('ratelimit:degraded', {
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      allowed: true,
      remaining: limit,
      retryAfterMs: Date.now() + windowMs,
    };
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Handle a POST /internal/rate-limit request.
 *
 * @param body — the parsed (or raw) request body string
 * @param headers — the HTTP request headers (for auth)
 * @param redis — ioredis client (may be null when feature is disabled)
 * @returns the response object { status, body }
 *
 * Responses:
 *   - 400: validation error on the body
 *   - 401: auth failure (missing/mismatched signature, stale timestamp)
 *   - 404: feature disabled (secret unset)
 *   - 200: { allowed, remaining, retryAfterMs }
 */
export async function handleRateLimit(
  rawBody: string,
  headers: Record<string, string>,
  redis: Redis | null,
  secret: string,
): Promise<{ status: number; body: string }> {
  // Feature disabled → 404
  if (!secret) {
    return {
      status: 404,
      body: JSON.stringify({ error: 'Not found' }),
    };
  }

  // Parse body
  let parsed: RateLimitBody;
  try {
    parsed = RateLimitBodySchema.parse(JSON.parse(rawBody));
  } catch {
    return {
      status: 400,
      body: JSON.stringify({
        error: 'Invalid body: key, limit, and windowMs required with valid ranges',
      }),
    };
  }

  // HMAC auth
  const timestamp = Number(headers['x-internal-timestamp']);
  const signature = headers['x-internal-signature'] ?? '';
  if (!signature || !Number.isFinite(timestamp) || timestamp === 0) {
    return {
      status: 401,
      body: JSON.stringify({ error: 'Missing or invalid auth headers' }),
    };
  }

  if (!verifySignature(secret, timestamp, signature, rawBody)) {
    return {
      status: 401,
      body: JSON.stringify({ error: 'Invalid signature or timestamp expired' }),
    };
  }

  // Check rate limit
  const hashedKey = createHash('sha256').update(parsed.key).digest('hex');

  const result = redis
    ? await checkRateLimit(redis, hashedKey, parsed.limit, parsed.windowMs)
    : {
        allowed: true,
        remaining: parsed.limit,
        retryAfterMs: Date.now() + parsed.windowMs,
      };

  return {
    status: 200,
    body: JSON.stringify(result),
  };
}
