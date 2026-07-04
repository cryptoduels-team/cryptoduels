import { after } from 'next/server';

/**
 * Schedules a function to run after the response is sent to the client.
 *
 * Uses Next.js `after()` to execute non-blocking operations (audit logging,
 * analytics, cache invalidation) without delaying the HTTP response.
 *
 * The scheduled function runs even if the response fails or redirects.
 * Errors inside `after()` are swallowed by Next.js and logged server-side.
 *
 * @example
 * // In a Route Handler or Server Action:
 * scheduleAfterResponse(() => {
 *   logAuditEvent({ action: 'deposit', playerId, amount, txHash });
 * });
 *
 * // With async function:
 * scheduleAfterResponse(async () => {
 *   await invalidateLeaderboardCache();
 * });
 *
 * @param fn - Function to execute after response
 * @param args - Arguments to pass to the function
 */
export function scheduleAfterResponse<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void | Promise<void>,
  ...args: TArgs
): void {
  after(() => fn(...args));
}
