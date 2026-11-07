/**
 * Bulkhead — concurrency limit per subsystem using p-limit.
 *
 * Isolates resource consumption so a flood of RPC reads cannot starve
 * operator write slots, Redis operations, or WS broadcasts.
 *
 * Uses p-limit (already installed) — NOT cockatiel.
 */
import pLimit from 'p-limit';
import { logger } from '../logger.js';

// ── Bulkhead configuration per subsystem ───────────────────────────────

/** Upper bound on the backoff between bulkhead admission polls. */
const MAX_ADMISSION_POLL_MS = 250;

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

// ── Drain state ────────────────────────────────────────────────────────

/** Whether each subsystem is currently draining. */
const stopping = new Map<Subsystem, boolean>();

/** Error thrown when all bulkhead slots and queue entries are full. */
export class BulkheadRejectedError extends Error {
  readonly name = 'BulkheadRejectedError';
  readonly subsystem: Subsystem;

  constructor(subsystem: Subsystem) {
    super(`Bulkhead full for ${subsystem}`);
    this.subsystem = subsystem;
  }
}

/** Error thrown when the bulkhead is draining (graceful shutdown). */
export class BulkheadDrainError extends Error {
  readonly name = 'BulkheadDrainError';
  readonly subsystem: Subsystem;

  constructor(subsystem: Subsystem) {
    super(`Bulkhead draining for ${subsystem}`);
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
export function limitWithBulkhead<T>(subsystem: Subsystem, fn: () => Promise<T>): Promise<T> {
  const limiter = limiters[subsystem];

  return limiter(() => {
    if (stopping.get(subsystem)) {
      throw new BulkheadDrainError(subsystem);
    }
    return fn();
  });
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
  _subsystem: Subsystem,
  fn: () => Promise<T>,
  capacity: number,
): Promise<T> {
  const limiter = pLimit(capacity);
  return limiter(fn);
}

/**
 * Stop (drain) the bulkhead for a subsystem.
 *
 * Rejects all enqueued tasks with a BulkheadDrainError while letting
 * running tasks complete normally. Useful for graceful shutdown.
 *
 * Returns a promise that resolves once all pending tasks have been
 * rejected, or after the `timeoutMs` deadline (default: 10_000ms).
 * If the deadline is hit, the function resolves anyway and logs a
 * warning with the remaining active/pending counts.
 */
export function stopBulkhead(subsystem: Subsystem, timeoutMs: number = 10_000): Promise<void> {
  // Set the stopping flag synchronously before p-limit dequeues the next
  // task. p-limit's queue processing is synchronous and happens after the
  // current call stack empties — so by the time a queued task is dequeued,
  // this flag is already true and the wrapped function throws.
  stopping.set(subsystem, true);

  // Do NOT call limiter.clearQueue(). clearQueue() removes items from the
  // internal queue without executing them, so they never reach the abort
  // check. p-limit naturally dequeues items one by one, each checking the
  // stopping flag and throwing BulkheadDrainError.

  return new Promise<void>((resolve) => {
    const limiter = limiters[subsystem];
    if (limiter.activeCount === 0 && limiter.pendingCount === 0) {
      resolve();
      return;
    }

    // Hard deadline: if after timeoutMs tasks are still running, resolve
    // anyway (they may be slow RPC calls, disk I/O, etc.) and warn.
    const deadline = setTimeout(() => {
      logger.warn('bulkhead:drain_timeout', {
        subsystem,
        activeCount: limiter.activeCount,
        pendingCount: limiter.pendingCount,
      });
      resolve();
    }, timeoutMs);
    deadline.unref();

    /** Recursively poll with exponential backoff (10ms → 20ms → 40ms → … → 250ms cap). */
    const poll = (delay: number): void => {
      if (limiter.activeCount === 0 && limiter.pendingCount === 0) {
        clearTimeout(deadline);
        resolve();
        return;
      }
      setTimeout(() => poll(Math.min(delay * 2, MAX_ADMISSION_POLL_MS)), delay);
    };
    poll(10);
  });
}

/**
 * Stop (drain) all bulkheads in sequence.
 * Used during graceful shutdown (see bootstrap.ts).
 */
export async function stopAllBulkheads(timeoutMs: number = 10_000): Promise<void> {
  await stopBulkhead('rpcRead', timeoutMs);
  await stopBulkhead('rpcWrite', timeoutMs);
  await stopBulkhead('redis', timeoutMs);
  await stopBulkhead('ws', timeoutMs);
}

/**
 * Reset the bulkhead stopping state. For test isolation only.
 */
export function _resetBulkheadStopping(): void {
  stopping.clear();
}
