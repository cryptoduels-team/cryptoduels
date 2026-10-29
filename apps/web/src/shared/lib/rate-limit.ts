/**
 * Minimal in-memory sliding-window rate limiter.
 *
 * PER-INSTANCE DEFENSE-IN-DEPTH ONLY. This limiter runs per-process and
 * cannot enforce global limits across multiple instances or replicas.
 * Suitable for development or single-replica deployments (e.g. Vercel
 * edge). Production multi-instance deployments MUST enforce authoritative
 * limits at the edge/CDN, reverse-proxy, or via a shared store
 * (e.g. @upstash/ratelimit with Redis).
 *
 * Implementation: per-key Map of { windowStart: number, count: number }
 * entries. Each `limit()` call evicts expired entries, checks the
 * window count, and either increments or returns 429 with Retry-After.
 *
 * Automatic cap: after `MAX_TRACKED_KEYS` distinct keys, the oldest
 * entries are evicted to prevent unbounded memory growth.
 *
 * Periodic cleanup: a sweep (every call) removes entries whose window
 * has expired and whose count is zero, preventing unbounded growth.
 */

/** Accept Next.js Headers (with .get()) or plain header object. */
type AnyHeaders =
  | { get?(name: string): string | null }
  | Record<string, string | string[] | null | undefined>;

/** Get a header value from Headers-like object. */
function getHeader(headers: AnyHeaders, name: string): string | string[] | null | undefined {
  if ('get' in headers && typeof headers.get === 'function') {
    return headers.get(name);
  }
  return (headers as Record<string, string | string[] | null | undefined>)[name];
}

/** Minimal type for Response headers init. */
type ResponseHeadersInit = Record<string, string>;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RateLimitResult {
  /** Whether the request is allowed */
  success: boolean;
  /** Max requests allowed in the window */
  limit: number;
  /** Remaining requests in the current window */
  remaining: number;
  /** Epoch ms when the window resets */
  reset: number;
}

interface RateLimitEntry {
  /** Earliest valid timestamp in the window */
  windowStart: number;
  /** Number of requests recorded in this window */
  count: number;
}

// ---------------------------------------------------------------------------
// Public API — in-memory sliding-window limiter
// ---------------------------------------------------------------------------

/**
 * Create a sliding-window rate limiter.
 *
 * @param maxRequests - Max requests per window (must be > 0).
 * @param windowMs  - Window duration in ms (must be > 0).
 *
 * @example
 * ```ts
 * const limiter = createSlidingWindowLimiter(5, 60_000); // 5 req / 60s
 * ```
 */
export function createSlidingWindowLimiter(
  maxRequests: number,
  windowMs: number,
): {
  limit: (key: string) => RateLimitResult;
} {
  if (maxRequests <= 0) throw new Error('maxRequests must be > 0');
  if (windowMs <= 0) throw new Error('windowMs must be > 0');

  /** Max tracked keys before oldest entries are evicted (memory cap). */
  const MAX_TRACKED_KEYS = 10_000;

  /** Per-key rate limit entries keyed by identifier (e.g. IP). */
  const stores = new Map<string, RateLimitEntry>();

  function sweep(now: number): void {
    for (const [key, entry] of stores) {
      if (entry.windowStart + windowMs <= now && entry.count === 0) {
        stores.delete(key);
      }
    }
  }

  return {
    limit(key: string): RateLimitResult {
      const now = Date.now();
      sweep(now);

      const existing = stores.get(key);
      let windowStart: number;
      let count: number;

      if (existing && existing.windowStart + windowMs > now && existing.count > 0) {
        windowStart = existing.windowStart;
        count = existing.count;
      } else {
        windowStart = now;
        count = 0;
      }

      const reset = windowStart + windowMs;

      if (count >= maxRequests) {
        return {
          success: false,
          limit: maxRequests,
          remaining: 0,
          reset,
        };
      }

      // Allow + record
      count += 1;
      stores.set(key, { windowStart, count });

      // Evict oldest entries when map exceeds the memory cap.
      if (stores.size > MAX_TRACKED_KEYS) {
        const toDelete = stores.size - MAX_TRACKED_KEYS;
        const iterator = stores.keys();
        for (let i = 0; i < toDelete; i++) {
          const oldest = iterator.next();
          if (oldest.done) break;
          stores.delete(oldest.value);
        }
      }

      return {
        success: true,
        limit: maxRequests,
        remaining: maxRequests - count,
        reset,
      };
    },
  };
}

/**
 * Format a 429 response for rate-limited requests.
 *
 * @param result - Result from `limiter.limit()`.
 * @returns [Response, headers] tuple suitable for Next.js Route Handler.
 */
export function toRateLimitedResponse(result: RateLimitResult): [Response, ResponseHeadersInit] {
  const retryAfterSeconds = Math.ceil((result.reset - Date.now()) / 1000);

  return [
    Response.json({ error: 'Demasiadas peticiones. Espera unos segundos.' }, { status: 429 }),
    {
      'Retry-After': Math.max(1, retryAfterSeconds).toString(),
      'X-RateLimit-Limit': result.limit.toString(),
      'X-RateLimit-Remaining': '0',
    },
  ] as const;
}

/**
 * Get the client IP from a request, handling proxied headers.
 *
 * Returns '127.0.0.1' as fallback when no IP can be determined.
 *
 * @param headers - The request's headers (from `await headers()` or `request.headers`).
 * @param defaultIp - Fallback IP (default: '127.0.0.1').
 */
export function getClientIp(headers: AnyHeaders, defaultIp = '127.0.0.1'): string {
  // Vercel's edge rewrites x-forwarded-for to the real client IP (anti-spoof,
  // vercel.com/docs/headers/request-headers) and x-vercel-forwarded-for is its
  // copy that an outer proxy cannot overwrite — prefer it. Plain XFF stays as
  // the fallback for local dev and non-Vercel hosts.
  const xff =
    getHeader(headers, 'x-vercel-forwarded-for') ??
    getHeader(headers, 'x-forwarded-for') ??
    getHeader(headers, 'X-Forwarded-For');
  if (typeof xff === 'string' && xff.length > 0) {
    const first = xff.split(',')[0];
    return first ? first.trim() : defaultIp;
  }
  return defaultIp;
}

// ---------------------------------------------------------------------------
// Distributed rate-limit (worker proxy)
// ---------------------------------------------------------------------------

/** Result from a distributed rate-limit check. */
export interface DistributedLimitResult {
  /** Whether the request is allowed. */
  success: boolean;
  /** Remaining requests in the current window. */
  remaining: number;
  /** Epoch ms when the caller may retry. */
  retryAfterMs: number;
}

/** Warning-throttle map: limiter name → last-warning epoch ms. */
const warningCooldown = new Map<string, number>();

/**
 * Create a distributed rate limiter that delegates to the worker's
 * `/internal/rate-limit` gateway (GCRA over Redis).
 *
 * When `WORKER_INTERNAL_URL` or `INTERNAL_RATE_LIMIT_SECRET` is absent,
 * falls back to the existing in-memory limiter so dev/preview without
 * a worker is unaffected.
 *
 * Network failures, timeouts, or non-200 responses fail OPEN
 * (`success: true`) so a worker outage never takes user-facing routes down.
 */
export function createDistributedLimiter(opts: {
  limit: number;
  windowMs: number;
  /** Stable name used to namespace the Redis key on the worker. */
  name: string;
}): { limit(key: string): Promise<DistributedLimitResult> } {
  // Server-only guard — `node:crypto` is unavailable in the browser.
  // In jsdom tests `window` exists, but `process.versions.node` is present
  // only in Node.js, so we allow when we detect a Node runtime.
  const isNode =
    typeof process !== 'undefined' && process.versions != null && process.versions.node != null;
  if (typeof window !== 'undefined' && !isNode) {
    throw new Error('createDistributedLimiter is server-only');
  }

  const workerUrl = process.env.WORKER_INTERNAL_URL;
  const secret = process.env.INTERNAL_RATE_LIMIT_SECRET;

  /**
   * When either required env var is missing, fall back to the
   * in-memory limiter so the app works in dev/preview without a worker.
   */
  if (!workerUrl || !secret) {
    const mem = createSlidingWindowLimiter(opts.limit, opts.windowMs);
    return {
      limit: async (key: string): Promise<DistributedLimitResult> => {
        const r = mem.limit(key);
        return {
          success: r.success,
          remaining: r.remaining,
          retryAfterMs: r.reset - Date.now(),
        };
      },
    };
  }

  const baseURL = workerUrl.endsWith('/') ? workerUrl.slice(0, -1) : workerUrl;

  /** Cooldown: at most one warning per 30 s per limiter name. */
  const WARN_INTERVAL_MS = 30_000;

  function throttleWarn(): void {
    const now = Date.now();
    const last = warningCooldown.get(opts.name) ?? 0;
    if (now - last >= WARN_INTERVAL_MS) {
      warningCooldown.set(opts.name, now);
      console.warn(`[rate-limit:${opts.name}] worker unreachable — failing open`);
    }
  }

  return {
    limit: async (key: string): Promise<DistributedLimitResult> => {
      const timestamp = Math.floor(Date.now() / 1_000);
      const body = JSON.stringify({ key, limit: opts.limit, windowMs: opts.windowMs });
      const { createHmac } = await import('node:crypto');
      const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

      let res: Response;
      try {
        res = await fetch(`${baseURL}/internal/rate-limit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-timestamp': String(timestamp),
            'x-internal-signature': signature,
          },
          body,
          signal: AbortSignal.timeout(1_000),
        });
      } catch {
        throttleWarn();
        return { success: true, remaining: opts.limit, retryAfterMs: 0 };
      }

      if (res.ok) {
        try {
          const json = (await res.json()) as {
            allowed: boolean;
            remaining: number;
            retryAfterMs: number;
          };
          return {
            success: json.allowed,
            remaining: json.remaining,
            retryAfterMs: json.retryAfterMs,
          };
        } catch {
          throttleWarn();
          return { success: true, remaining: opts.limit, retryAfterMs: 0 };
        }
      }

      // Non-200 → fail open.
      throttleWarn();
      return { success: true, remaining: opts.limit, retryAfterMs: 0 };
    },
  };
}
