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
 * Whether an error is the receipt wait's own timeout (viem's
 * `WaitForTransactionReceiptTimeoutError`, the rejection that
 * `waitForTransactionReceipt` throws when its `timeout` elapses), as opposed
 * to a wallet rejection, an on-chain revert or an RPC failure.
 * A timeout after the tx left the wallet means "unverified", never "failed".
 * Duck-typed on `name` so it survives viem's class being minified/bundled in
 * a way that breaks `instanceof`; the guard test pins the real class.
 */
export function isReceiptWaitTimeout(err: unknown): boolean {
  return err instanceof Error && err.name === 'WaitForTransactionReceiptTimeoutError';
}
