/**
 * BDD test helper state for EventListener.
 *
 * Encapsulates RPC error simulation counters and BDD bookkeeping fields
 * that are only used by tests. Extracted from the class body to keep
 * listener.ts under 400 lines.
 */

/**
 * Simulate RPC errors for BDD testing when polling.
 *
 * Returns whether an error should be thrown and the updated countdown.
 */
export function simulateRpcError(
  isPolling: boolean,
  behaviour: 'none' | 'always' | 'countdown',
  countdown: number,
): { shouldThrow: boolean; newCountdown: number } {
  if (!isPolling) {
    return { shouldThrow: false, newCountdown: countdown };
  }
  if (behaviour === 'always') {
    return { shouldThrow: true, newCountdown: 0 };
  }
  if (behaviour === 'countdown' && countdown > 0) {
    return { shouldThrow: true, newCountdown: countdown - 1 };
  }
  return { shouldThrow: false, newCountdown: countdown };
}
