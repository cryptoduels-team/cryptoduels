/**
 * Redis-backed idempotency for worker operations.
 *
 * Pattern: SET NX (atomic claim) → execute → keep result as proof.
 * If key exists → operation already processed, return cached result.
 *
 * CRITICAL: errors are NOT cached — allows retry for transient failures.
 * Claim key is deleted on error so next attempt gets a clean slate.
 */

export interface Redis {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: unknown[]): Promise<string | null>;
  del(key: string): Promise<number>;
}

interface IdempotencyOptions {
  /** TTL for cached results in seconds. Default: 3600 (1h). */
  ttlSeconds?: number;
  /** Prefix for Redis keys. Default: 'idem:'. */
  prefix?: string;
}

export interface IdempotencyResult<T> {
  result: T;
  wasDuplicate: boolean;
}

/**
 * Execute an operation idempotently using Redis as dedup store.
 *
 * @param redis - ioredis-compatible client
 * @param key - deterministic idempotency key (same key = same operation)
 * @param handler - async function to execute if not a duplicate
 * @param options - TTL and prefix configuration
 * @returns result + wasDuplicate flag
 */
export async function withIdempotency<T>(
  redis: Redis,
  key: string,
  handler: () => Promise<T>,
  options: IdempotencyOptions = {},
): Promise<IdempotencyResult<T>> {
  const { ttlSeconds = 3600, prefix = 'idem:' } = options;
  const cacheKey = `${prefix}${key}`;

  // Check for cached result first
  const cached = await redis.get(cacheKey);
  if (cached) {
    return { result: JSON.parse(cached) as T, wasDuplicate: true };
  }

  // Atomic claim with SET NX — prevents race conditions between workers
  const CLAIM_TTL = 60; // seconds — enough for handler execution
  const claimed = await redis.set(
    cacheKey,
    JSON.stringify({ processing: true }),
    'EX',
    CLAIM_TTL,
    'NX',
  );

  if (!claimed) {
    // Another worker is processing — wait briefly then return cached
    await new Promise((r) => setTimeout(r, 1000));
    const result = await redis.get(cacheKey);
    if (result) return { result: JSON.parse(result) as T, wasDuplicate: true };
    throw new Error(`Idempotency key ${key} claimed but no result after wait`);
  }

  try {
    const result = await handler();
    // Store successful result with full TTL
    await redis.set(cacheKey, JSON.stringify(result), 'EX', ttlSeconds);
    return { result, wasDuplicate: false };
  } catch (error) {
    // Delete claim to allow retry — errors are NEVER cached
    await redis.del(cacheKey);
    throw error;
  }
}
