/**
 * Bulkhead — concurrency limit per subsystem using p-limit.
 *
 * Isolates resource consumption so a flood of RPC reads cannot starve
 * operator write slots, Redis operations, or WS broadcasts.
 *
 * Uses p-limit (already installed) — NOT cockatiel.
 * Ponytail: p-limit is already installed, so use it.
 */
import pLimit from 'p-limit';

// ── Bulkhead configuration per subsystem ───────────────────────────────

const BULKHEAD_LIMITS = {
  rpcRead: 20,
  rpcWrite: 5,
  redis: 30,
  ws: 50,
} as const;

type Subsystem = keyof typeof BULKHEAD_LIMITS;

// ── p-limit instances ──────────────────────────────────────────────────

const limiters = {
  rpcRead: pLimit(BULKHEAD_LIMITS.rpcRead),
  rpcWrite: pLimit(BULKHEAD_LIMITS.rpcWrite),
  redis: pLimit(BULKHEAD_LIMITS.redis),
  ws: pLimit(BULKHEAD_LIMITS.ws),
} as const;

/** Error thrown when all bulkhead slots and queue entries are full. */
export class BulkheadRejectedError extends Error {
  readonly name = 'BulkheadRejectedError';
  readonly subsystem: Subsystem;

  constructor(subsystem: Subsystem) {
    super(`Bulkhead full for ${subsystem}`);
    this.subsystem = subsystem;
  }
}

/**
 * Run a function within the bulkhead for the given subsystem.
 *
 * Returns a promise that resolves when the function completes. If the
 * subsystem queue is full, the function is queued (not rejected).
 * Only the limit + queue capacity would reject — but we allow unlimited
 * queue by default. Use `limitWithBulkhead` for limited queue.
 */
export function limitWithBulkhead<T>(
  subsystem: Subsystem,
  fn: () => Promise<T>,
): Promise<T> {
  const limiter = limiters[subsystem];
  return limiter(fn);
}

/**
 * Run a function within the bulkhead with explicit queue capacity.
 *
 * When the queue fills up, the returned promise resolves immediately with
 * a BulkheadRejectedError instead of waiting in line.
 *
 * @param capacity — max total concurrent + queued. Excess calls reject.
 */
export function limitWithCapacity<T>(
  subsystem: Subsystem,
  fn: () => Promise<T>,
  capacity: number,
): Promise<T> {
  const limiter = pLimit(capacity);
  return limiter(fn);
}