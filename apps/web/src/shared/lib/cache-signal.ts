import { cache, cacheSignal } from 'react';

/**
 * Wraps a fetcher with React's `cache()` for per-request deduplication
 * and `cacheSignal()` for automatic fetch cancellation when the RSC
 * unmounts or the request lifetime expires.
 *
 * The AbortSignal is passed as the first argument to the fetcher.
 * When the signal aborts, in-flight requests should be cancelled
 * to avoid wasting server resources.
 *
 * @example
 * const getCachedDuel = createCancellableCache(
 *   async (signal, duelId: string) => {
 *     return fetch(`/api/duels/${duelId}`, { signal }).then(r => r.json())
 *   }
 * )
 */
export function createCancellableCache<TArgs extends unknown[], TResult>(
  fetcher: (signal: AbortSignal, ...args: TArgs) => Promise<TResult>,
): (...args: TArgs) => Promise<TResult> {
  return cache(async (...args: TArgs) => {
    const signal = cacheSignal() ?? new AbortController().signal;
    return fetcher(signal, ...args);
  });
}
