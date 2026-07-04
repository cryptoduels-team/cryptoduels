import { cache, cacheSignal } from 'react';

export function createCancellableCache<TArgs extends unknown[], TResult>(
  fn: (...args: [...TArgs, AbortSignal]) => Promise<TResult>,
): (...args: TArgs) => Promise<TResult> {
  return cache((...args: TArgs) => {
    const signal = cacheSignal();
    return fn(...args, signal);
  });
}
