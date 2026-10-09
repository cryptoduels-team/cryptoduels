/**
 * Receipt pre-verification for a batch of on-chain logs.
 *
 * Kept out of `processor.ts`, which was over the 400-line cap for production
 * source. Behaviour is unchanged; only its address moved.
 *
 * The contract it implements: one receipt lookup per unique txHash (not per
 * log), and a failure to check is **not** a failure to process. A receipt check
 * that throws leaves the txHash absent from the map, and the caller's
 * `has() && !get()` gate treats absent exactly like `true` — so the event is
 * processed defensively rather than skipped. The worst case there is processing
 * a reverted event, which the idempotent handlers bound to the same end state.
 */
import type { Log, PublicClient } from 'viem';

/** Reports a receipt lookup that threw, so the caller can log it. */
export type ReceiptCheckFailureReporter = (txHash: `0x${string}`) => void;

/**
 * Map of txHash -> whether its receipt succeeded. A txHash is **absent** when
 * the check could not be performed; callers must read absence as "process it".
 */
export async function verifyReceiptBatch(
  logs: readonly Log[],
  publicClient: PublicClient | undefined,
  onCheckFailed: ReceiptCheckFailureReporter,
): Promise<Map<string, boolean>> {
  const receiptStatus = new Map<string, boolean>();
  if (!publicClient) return receiptStatus;

  // Deduplicate txHashes within the batch (filter nulls from viem Log type)
  const uniqueTxHashes = [
    ...new Set(logs.map((l) => l.transactionHash).filter((h): h is `0x${string}` => !!h)),
  ];

  await Promise.allSettled(
    uniqueTxHashes.map(async (txHash) => {
      try {
        const receipt = await publicClient.getTransactionReceipt({ hash: txHash });
        receiptStatus.set(txHash, receipt?.status === 'success');
      } catch {
        // @security Receipt check failure is non-fatal — process the event
        // defensively. The worst case is processing a reverted event, which is
        // bounded by idempotent handlers (same end state on replay).
        onCheckFailed(txHash);
        // Defensive mode: NO set(true) here — an absent key passes the
        // has() && !get() gate, so the event is processed identically while the
        // map stays free of phantom successes.
      }
    }),
  );

  return receiptStatus;
}
