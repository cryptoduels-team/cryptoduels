/**
 * Async primitives shared by the game resolvers.
 *
 * `chess/resolver.ts` and `pong/resolver.ts` each carried a private copy of
 * both helpers. They are not domain logic — a drain and an abortable sleep are
 * the same in every game — so a change to either had to be made twice or the
 * two games drifted.
 *
 * @module async-utils
 */

/**
 * Resolve once every promise in the set has settled, or when the timeout
 * fires — whichever comes first.
 *
 * Rejections count as settled: the caller is waiting for a drain, not for a
 * result, and one failing game must not keep the others open.
 */
export function settleAll(promises: Set<Promise<unknown>>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (promises.size === 0) {
      resolve();
      return;
    }
    const timer = setTimeout(() => resolve(), timeoutMs);
    let remaining = promises.size;
    const settle = () => {
      if (--remaining === 0) {
        clearTimeout(timer);
        resolve();
      }
    };
    for (const p of promises) {
      p.then(settle, settle);
    }
  });
}

/**
 * Sleep for `ms`, rejecting with an `AbortError` if the signal fires first.
 *
 * The timer is cleared on abort and the listener is removed on resolve, so a
 * long sleep that ends early leaves nothing behind.
 */
export function sleepWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('AbortError', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('AbortError', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Run `operation` while holding its promise in `inflight`, and clear it however
 * the operation ends.
 *
 * Both game resolvers wrapped `_resolve` in the same try/finally so a shutdown
 * drain (`settleAll`) could wait for in-flight resolutions. The tracking is not
 * domain logic, and a resolver that forgot the `finally` would leak an entry
 * that keeps the drain waiting for a promise that already finished.
 */
export async function runTracked<T>(
  inflight: Set<Promise<unknown>>,
  operation: () => Promise<T>,
): Promise<T> {
  const promise = operation();
  inflight.add(promise);
  try {
    return await promise;
  } finally {
    inflight.delete(promise);
  }
}
