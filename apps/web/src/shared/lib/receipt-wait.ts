/**
 * The bound for player-initiated fund-adjacent receipt waits.
 *
 * WHY it exists: a tx dropped from the mempool must not pin a player-facing
 * flow forever — unbounded, a flow that sent a tx sits at "confirming" until
 * the player abandons the screen. Bounded, the wait fails at a known moment
 * and each flow routes that failure honestly (queue writes: "sent" with the
 * hash kept; wallet flows: the pending-verifiable step, no retry; stuck-duel
 * recovery: a failed state with the hash kept, because a duplicate
 * expireDuel is safe).
 */
export const RECEIPT_WAIT_TIMEOUT_MS = 120_000;

/**
 * Whether an error is the receipt wait failing to VERIFY — either its own
 * timer (viem's WaitForTransactionReceiptTimeoutError) or the transport's
 * RPC stall (viem's TimeoutError, default 10 s). Either way the tx may still
 * have mined, so the outcome is "unverified", never "failed": a retry could
 * double-send. Wallet rejections and reverts are different classes and stay
 * retryable. Duck-typed on `name` (survives bundling); the guard test pins
 * both real classes.
 */
export function isReceiptWaitTimeout(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'WaitForTransactionReceiptTimeoutError' || err.name === 'TimeoutError')
  );
}
