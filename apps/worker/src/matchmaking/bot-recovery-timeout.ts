/**
 * Timeout primitives for bot recovery RPC calls.
 *
 * Exposes a typed `TimeoutError` (preferred over string matching), a
 * `withTimeout` helper that cleans up its timer on BOTH resolution and
 * rejection paths, and the per-call / global timeout constants used by
 * the recovery scanner.
 */

/** Per-RPC call timeout — short, because recovery runs on the hot path. */
export const RPC_CALL_TIMEOUT_MS = 5_000;

/** Global scan timeout — upper bound for an entire recovery pass. */
export const SCAN_GLOBAL_TIMEOUT_MS = 30_000;

/** Thrown when a `withTimeout` timer fires before the promise settles. */
export class TimeoutError extends Error {
  readonly label: string;
  readonly timeoutMs: number;

  constructor(label: string, timeoutMs: number) {
    super(`Timeout: ${label} after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
    this.label = label;
    this.timeoutMs = timeoutMs;
  }
}

/**
 * Race a promise against a timer using AbortController for clean cancellation.
 * The timer is `.unref()`'d so it never blocks shutdown, and is cleared on
 * BOTH settle paths — so a promise that resolves first does not leave a
 * dangling rejection queued up (which would log as `bot:recovery:failed` on
 * late timer fire).
 */
export async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new TimeoutError(label, ms)),
    ms,
  );
  timer.unref();

  return new Promise<T>((resolve, reject) => {
    controller.signal.addEventListener(
      'abort',
      () => reject(controller.signal.reason),
      { once: true },
    );
    promise.then(resolve, reject);
  }).finally(() => clearTimeout(timer));
}

/**
 * Is `err` a transient timeout that should NOT count as a recovery failure?
 *
 * Matches both:
 *   1. `TimeoutError` instances thrown by `withTimeout` above
 *   2. External errors (viem / fetch / native) whose message mentions
 *      "timeout" or "timed out" — e.g. viem's
 *      `"request timed out after 15000ms"` from its HTTP transport
 *
 * The string fallback exists because viem's HTTP transport produces plain
 * `Error` objects, so a pure `instanceof` check would mis-classify real
 * network timeouts as recovery-logic failures and prematurely disable the bot.
 */
export function isTimeoutError(err: unknown): err is Error {
  if (err instanceof TimeoutError) return true;
  if (err instanceof Error) return /timeout|timed out/i.test(err.message);
  return false;
}
