import { after } from "next/server";

/**
 * Schedules a function to run after the response is sent to the client.
 *
 * Uses Next.js `after()` to execute non-blocking operations (audit logging,
 * analytics, cache invalidation) without delaying the HTTP response.
 * Errors inside the callback are caught and logged as structured JSON
 * to prevent crashes in the post-response context.
 *
 * @example
 * // In a Server Action after processing a deposit:
 * scheduleAfterResponse(
 *   () => logAuditEvent({ action: "deposit", playerId, amount, txHash }),
 *   "logDeposit",
 * );
 *
 * @param callback - Function to execute after response (sync or async)
 * @param label - Optional label for structured error logging context
 */
export function scheduleAfterResponse(
  callback: () => void | Promise<void>,
  label?: string,
): void {
  after(async () => {
    try {
      await callback();
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "scheduleAfterResponse",
          action: label ?? "unknown",
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  });
}
