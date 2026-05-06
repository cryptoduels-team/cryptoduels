/**
 * Exponential backoff with jitter — pure, deterministic-with-RNG-injection.
 *
 * Extracted from `useWebSocket.ts` to enable property-based testing and
 * deterministic injection of randomness. The hook keeps the side effect of
 * scheduling the reconnect; this module computes the delay value.
 *
 * @security
 *   - Backoff cap (MAX_DELAY_MS) prevents unbounded growth on very high
 *     attempt counts — bounds the wall-clock delay even for attacker-induced
 *     close storms.
 *   - Jitter is added to break thundering-herd reconnect synchronization
 *     across many clients reconnecting after a server restart.
 *
 * Mirror to `apps/worker/src/infra/retry.ts` semantics: backoff is bounded,
 * jitter is additive (not multiplicative), and the unit RNG provides values
 * in `[0, 1)` so callers can feed any unbiased source.
 */

/** Base delay before the first retry (1 second). */
export const BASE_DELAY_MS = 1_000;

/** Hard cap on the exponential portion of the delay (30 seconds). */
export const MAX_DELAY_MS = 30_000;

/**
 * Source of randomness for jitter. Returns a uniform float in `[0, 1)`.
 * Default uses `crypto.getRandomValues` — callers may inject a deterministic
 * RNG for tests.
 */
export type UnitRng = () => number;

/** Default RNG: cryptographically strong unit float in `[0, 1)`. */
export const defaultUnitRng: UnitRng = () => {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  // biome-ignore lint/style/noNonNullAssertion: Uint32Array(1) always has index 0
  return arr[0]! / 0x1_0000_0000;
};

/**
 * Compute the reconnect delay in milliseconds for a given attempt number.
 *
 * Formula:
 *   exp    = min(BASE_DELAY_MS * 2^attempt, MAX_DELAY_MS)
 *   jitter = unitRng() * BASE_DELAY_MS  // in [0, BASE_DELAY_MS)
 *   delay  = exp + jitter
 *
 * Bounds (for any attempt ≥ 1):
 *   BASE_DELAY_MS * 2 ≤ delay < MAX_DELAY_MS + BASE_DELAY_MS  (when uncapped)
 *   MAX_DELAY_MS      ≤ delay < MAX_DELAY_MS + BASE_DELAY_MS  (when capped)
 *
 * The exponential portion is monotonically non-decreasing in `attempt` until
 * it hits MAX_DELAY_MS — INV-WsBackoffMonotonicUpToCap covers this.
 */
export function backoffDelay(attempt: number, unitRng: UnitRng = defaultUnitRng): number {
  const exp = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
  const jitter = unitRng() * BASE_DELAY_MS;
  return exp + jitter;
}
