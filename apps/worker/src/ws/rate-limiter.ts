/**
 * Per-connection token bucket rate limiter.
 *
 * Each message type has its own bucket with capacity and refill rate.
 * WeakMap ensures automatic cleanup when socket is GC'd.
 * 3 violations → ws.close(4003).
 */

import type { WebSocket } from 'ws';

interface TokenBucket {
  tokens: number;
  readonly capacity: number;
  readonly refillRate: number; // tokens per second
  lastRefill: number;
}

interface RateLimitConfig {
  readonly capacity: number;
  readonly refillRate: number;
}

const RATE_LIMITS: Record<string, RateLimitConfig> = {
  'queue:join': { capacity: 3, refillRate: 1 },
  'queue:leave': { capacity: 3, refillRate: 1 },
  'duel:choose': { capacity: 2, refillRate: 1 },
  _default: { capacity: 10, refillRate: 5 },
};

/**
 * Global rate limit: 60 messages/minute per connection (across all types).
 * This is the outermost check — per-type limits are stricter subsets.
 */
const GLOBAL_LIMIT: RateLimitConfig = { capacity: 60, refillRate: 1 };
const GLOBAL_BUCKET_KEY = '__global__';

/** Max rate-limit violations before disconnect */
const MAX_VIOLATIONS = 3;

/** Per-connection bucket storage — WeakMap for automatic cleanup */
const bucketsBySocket = new WeakMap<WebSocket, Map<string, TokenBucket>>();

/**
 * Check if a message is allowed by the rate limiter.
 * Returns true if allowed, false if rate-limited.
 *
 * Caller is responsible for tracking violations and closing the socket.
 */
/**
 * Check if a message is allowed by both global and per-type rate limits.
 * Returns true if allowed, false if rate-limited.
 */
export function checkRateLimit(ws: WebSocket, messageType: string): boolean {
  let socketBuckets = bucketsBySocket.get(ws);
  if (!socketBuckets) {
    socketBuckets = new Map();
    bucketsBySocket.set(ws, socketBuckets);
  }

  const now = Date.now();

  // 1. Check global limit first (60 msgs/min)
  if (!consumeToken(socketBuckets, GLOBAL_BUCKET_KEY, GLOBAL_LIMIT, now)) {
    return false;
  }

  // 2. Check per-type limit
  const type = messageType in RATE_LIMITS ? messageType : '_default';
  const cfg = RATE_LIMITS[type]!;
  if (!consumeToken(socketBuckets, type, cfg, now)) {
    return false;
  }

  return true;
}

/** Refill and consume one token from a named bucket. Returns false if empty. */
function consumeToken(
  buckets: Map<string, TokenBucket>,
  key: string,
  cfg: RateLimitConfig,
  now: number,
): boolean {
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = {
      tokens: cfg.capacity,
      capacity: cfg.capacity,
      refillRate: cfg.refillRate,
      lastRefill: now,
    };
    buckets.set(key, bucket);
  }

  const elapsedSec = (now - bucket.lastRefill) / 1000;
  bucket.tokens = Math.min(bucket.capacity, bucket.tokens + elapsedSec * bucket.refillRate);
  bucket.lastRefill = now;

  if (bucket.tokens < 1) {
    return false;
  }

  bucket.tokens--;
  return true;
}

export { MAX_VIOLATIONS };
