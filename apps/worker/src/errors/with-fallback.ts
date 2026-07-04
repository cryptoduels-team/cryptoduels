/**
 * Graceful degradation — try primary, fall back on failure.
 *
 * When a dependent service might be unavailable (cache, RPC, external API),
 * try the primary path first and silently degrade to a fallback.
 */

export async function withFallback<T>(
  primary: () => Promise<T>,
  fallback: () => Promise<T>,
  logError = true,
): Promise<T> {
  try {
    return await primary();
  } catch (error) {
    if (logError) console.error({ event: 'withFallback:primary_failed', error });
    return fallback();
  }
}

/**
 * Try functions in order; return the first successful result.
 * Returns null if all fail (or empty array).
 */
export async function tryFirst<T>(
  ...fns: (() => Promise<T>)[]
): Promise<T | null> {
  for (let i = 0; i < fns.length; i++) {
    try {
      return await fns[i]();
    } catch (error) {
      console.error({ event: 'tryFirst:fallback_failed', index: i, error });
    }
  }
  return null;
}
