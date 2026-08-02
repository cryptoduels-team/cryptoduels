/**
 * Decorrelated jitter backoff utility.
 *
 * Calculates reconnection delay using the decorrelated jitter algorithm
 * (AWS recommendation):
 *   delay = min(maxDelay, randomBetween(baseDelay, lastDelay * 3))
 *
 * Use deterministicRng when tests require predictable output with a fixed seed.
 *
 * @see https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/
 * @module backoff
 */

/**
 * Decorrelated jitter backoff delay sequence.
 *
 * Use with a fixed random number generator for deterministic test output.
 *
 * @example
 * // With fixedRng always returning 1.0:
 * // attempt 1 → 2000ms (base)
 * // attempt 2 → 6000ms (2000 * 3)
 * // attempt 3 → 10000ms (capped at maxDelayMs, floor of upper bound)
 */
export function backoffDelay(
  attempt: number,
  fixedRng?: () => number,
  options?: { baseDelayMs?: number; maxDelayMs?: number },
): number {
  const baseDelayMs = options?.baseDelayMs ?? 2_000;
  const maxDelayMs = options?.maxDelayMs ?? 10_000;

  // First attempt always returns base delay (no jitter applied yet)
  if (attempt <= 1) {
    return baseDelayMs;
  }

  /** Compute single jittered delay given previous delay. */
  const compute = (prev: number): number => {
    if (fixedRng) {
      const r = fixedRng();
      // Decorrelated jitter: random in [baseDeltaMs, prev * 3)
      const jittered = Math.floor(baseDelayMs + r * (prev * 3 - baseDelayMs));
      return Math.min(maxDelayMs, jittered);
    }
    // For deterministic worst-case (upper bound): prev * 3
    return Math.min(maxDelayMs, Math.floor(baseDelayMs + 1.0 * (prev * 3 - baseDelayMs)));
  };

  let lastDelay = baseDelayMs;
  for (let i = 2; i <= attempt; i++) {
    lastDelay = compute(lastDelay);
  }
  return lastDelay;
}
