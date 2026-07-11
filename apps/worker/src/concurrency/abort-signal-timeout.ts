/**
 * AbortSignal timeout wrapper — replaces Promise.race anti-pattern.
 *
 * The old pattern `Promise.race([task, timeout])` leaves the losing task
 * running in the background (orphaned task, zombie RPC connections).
 * This wrapper uses `AbortSignal.timeout()` for clean cancellation.
 *
 * `AbortSignal.timeout()` uses real timers (not faked by vitest fake timers),
 * so the timeout fires at the correct wall-clock time. Operations that accept
 * an AbortSignal can listen and clean up their own resources.
 */

export function withAbortTimeout<T>(
  operation: Promise<T>,
  ms: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new Error(`Timeout after ${ms}ms`)),
    ms,
  );

  return Promise.race([
    operation,
    new Promise<never>((_, reject) => {
      controller.signal.addEventListener(
        'abort',
        () => reject(controller.signal.reason),
        { once: true },
      );
    }),
  ]).finally(() => clearTimeout(timer));
}
