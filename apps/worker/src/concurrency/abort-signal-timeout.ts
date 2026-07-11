/**
 * AbortSignal timeout wrapper — replaces the Promise race anti-pattern.
 *
 * The old pattern races a task against a timer, which leaves the losing task
 * running in the background (orphaned task, zombie RPC connections).
 * This wrapper uses `AbortController` for clean cancellation.
 *
 * IMPORTANT: This function creates a real `setTimeout` internally. When used
 * in tests with `vi.useFakeTimers()`, the timer will NOT fire via fake time.
 * Tests that need fake-timer-compatible timeouts should use the manual
 * `AbortController` + `setTimeout` pattern directly (see bot-recovery-timeout.ts).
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

  return new Promise<T>((resolve, reject) => {
    controller.signal.addEventListener(
      'abort',
      () => reject(controller.signal.reason),
      { once: true },
    );
    operation.then(resolve, reject);
  }).finally(() => clearTimeout(timer));
}
