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

/** Key for the pre-auth token bucket — exported so server.ts never hardcodes the literal. */
export const AUTH_MESSAGE_BUCKET = 'auth';

/**
 * Frozen via `Object.freeze` (defense in depth — `readonly` is compile-time
 * only and does not protect against runtime mutation via the browser console
 * or untyped JS callers).
 */
const RATE_LIMITS: Record<string, RateLimitConfig> = Object.freeze({
  [AUTH_MESSAGE_BUCKET]: Object.freeze({ capacity: 5, refillRate: 1 }),
  'queue:join': Object.freeze({ capacity: 3, refillRate: 1 }),
  'queue:leave': Object.freeze({ capacity: 3, refillRate: 1 }),
  'duel:choose': Object.freeze({ capacity: 2, refillRate: 1 }),
  /**
   * Pong paddle input — 30 Hz steady state (~1800 msg/min). The global
   * 60 msg/min cap CANNOT contain this stream; messages with a dedicated
   * bucket entry SKIP the global check (see `checkRateLimit`). Capacity 40
   * absorbs reconnect-window catchup; refill 30/s matches the design
   * snapshot rate.
   */
  'pong:paddle_input': Object.freeze({ capacity: 40, refillRate: 30 }),
  _default: Object.freeze({ capacity: 10, refillRate: 5 }),
});

/**
 * Global rate limit: 60 messages/minute per connection (across all types).
 * This is the outermost check — per-type limits are stricter subsets,
 * EXCEPT for types with their own bucket entry above. Those types operate
 * outside the global limit because their natural rate (e.g. 30 Hz paddle
 * input) is orders of magnitude above the chess-era global cap.
 */
const GLOBAL_LIMIT: RateLimitConfig = Object.freeze({ capacity: 60, refillRate: 1 });
const GLOBAL_BUCKET_KEY = '__global__';

/** Message types that bypass the global 60 msg/min cap (they have their own bucket). */
const GLOBAL_EXEMPT_TYPES: ReadonlySet<string> = new Set<string>(['pong:paddle_input']);

/** Max rate-limit violations before disconnect */
const MAX_VIOLATIONS = 3;

/** Per-connection bucket storage — WeakMap for automatic cleanup */
const bucketsBySocket = new WeakMap<WebSocket, Map<string, TokenBucket>>();

/**
 * Check if a message is allowed by both global and per-type rate limits.
 * Returns true if allowed, false if rate-limited.
 *
 * Caller is responsible for tracking violations and closing the socket.
 */
export function checkRateLimit(ws: WebSocket, messageType: string): boolean {
  let socketBuckets = bucketsBySocket.get(ws);
  if (!socketBuckets) {
    socketBuckets = new Map();
    bucketsBySocket.set(ws, socketBuckets);
  }

  const now = Date.now();

  // 1. Check per-type limit FIRST (no global token wasted on per-type rejection)
  const type = messageType in RATE_LIMITS ? messageType : '_default';
  const cfg = RATE_LIMITS[type] ?? RATE_LIMITS._default;
  if (!consumeToken(socketBuckets, type, cfg, now)) {
    return false;
  }

  // 2. Skip the global limit for types with their own dedicated bucket — their
  //    natural rate (e.g. 30 Hz pong:paddle_input) is far above the chess-era
  //    global cap. The per-type bucket above is the only ceiling for them.
  if (GLOBAL_EXEMPT_TYPES.has(messageType)) {
    return true;
  }

  // 3. Check global limit (60 msgs/min) — only consumed if per-type passed
  if (!consumeToken(socketBuckets, GLOBAL_BUCKET_KEY, GLOBAL_LIMIT, now)) {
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
