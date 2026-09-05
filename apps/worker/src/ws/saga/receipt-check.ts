/**
 * Receipt-check module — extracted from materialize-duel-from-receipt.ts.
 *
 * D5: receipt-check extraction (zero behavioral impact).
 * Provides checkReceipt() and isValidTxHash() standalone.
 * Also hosts isReceiptNotYetMined, receiptRetryShouldRetry (same logic).
 *
 * Debt: tech-debts-ask → D5
 */

import type { PublicClient } from 'viem';
import { getTransactionReceipt } from 'viem/actions';
import { isRetryableError } from '../../infra/error-classification.js';

// ── D3: txHash branded validation ──────────────────────────────────

/** Type guard: validates a txHash is a proper 0x-prefixed 64-hex-char string. */
export function isValidTxHash(value: string): value is `0x${string}` {
  return (
    typeof value === 'string' &&
    value.length === 66 &&
    value.startsWith('0x') &&
    // Stryker disable next-line Regex: regex validation — replacement produces equivalent false negatives; tests verify both accept and reject paths
    /^[0-9a-fA-F]+$/.test(value.slice(2))
  );
}

// ── isReceiptNotYetMined + receiptRetryShouldRetry (extracted) ─────

/**
 * Check if an error indicates the transaction receipt has not been indexed yet.
 * Matches the viem `TransactionReceiptNotFoundError` prod log message.
 */
export function isReceiptNotYetMined(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('could not be found') && msg.includes('may not be processed on a block yet');
}

/**
 * Decide whether a failure from `getTransactionReceipt` is retryable.
 * Retries on receipt-not-yet-indexed and transient network/RPC errors.
 */
export function receiptRetryShouldRetry(err: unknown, _attempt?: number): boolean {
  return isReceiptNotYetMined(err) || isRetryableError(err);
}

// ── checkReceipt: viem wrapper with validation ──────────────────────

/**
 * Fetch a transaction receipt and return its status.
 * Throws if txHash is invalid (D3).  No inline timeout — timeout is
 * the caller's responsibility (build-saga-deps uses 15s via viem).
 */
export async function checkReceipt(
  publicClient: PublicClient,
  txHash: string,
): Promise<{ status: 'success' | 'failure' } | null> {
  if (!isValidTxHash(txHash)) {
    throw new Error('Invalid txHash');
  }
  const receipt = await getTransactionReceipt(publicClient, {
    hash: txHash as `0x${string}`,
  });
  if (!receipt) return null;
  return receipt.status === 'success' ? { status: 'success' } : { status: 'failure' };
}
