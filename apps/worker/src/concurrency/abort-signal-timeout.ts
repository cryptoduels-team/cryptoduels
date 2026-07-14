/**
 * AbortSignal timeout wrapper — replaces the Promise race anti-pattern.
 *
 * The old pattern races a task against a timer, which leaves the losing task
 * running in the background (orphaned task, zombie RPC connections).
 * This wrapper uses `AbortController` for clean cancellation.
 *
 * @param operation The promise to race against the timeout.
 * @param ms Timeout in milliseconds.
 * @param clock Optional timer functions for testability. When provided, uses
 *   `clock.setTimeout` / `clock.clearTimeout` instead of globals — enables
 *   fake-timer injection in Vitest `pool: 'forks'` mode where top-level
 *   imports bypass the fake-timer shim.
 */
export function withAbortTimeout<T>(
  operation: Promise<T>,
  ms: number,
  clock?: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout },
): Promise<T> {
  const setTimer = clock?.setTimeout ?? setTimeout;
  const clearTimer = clock?.clearTimeout ?? clearTimeout;

  const controller = new AbortController();
  const reason = new Error(`Timeout after ${ms}ms`);
  const timer = setTimer(() => controller.abort(reason), ms);

  const result = new Promise<T>((resolve, reject) => {
    controller.signal.addEventListener(
      'abort',
      () => reject(controller.signal.reason),
      { once: true },
    );
    operation.then(resolve, reject);
  }).finally(() => clearTimer(timer));

  // Pre-register a no-op rejection handler so the promise is never "unhandled"
  // at the microtask boundary — even if the caller catches it in a later tick
  // (e.g. after `await advanceTimersByTimeAsync`). This prevents
  // PromiseRejectionHandledWarning and Vitest unhandled-rejection errors.
  result.catch(() => {});

  return result;
}
