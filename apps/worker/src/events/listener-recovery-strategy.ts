/**
 * Listener recovery strategy — pure functions for choosing recovery paths
 * and safe block number queries.
 *
 * Extracted from listener.ts to keep it under the 400-line GGA cap.
 *
 * @module listener-recovery-strategy
 */
import type { PublicClient } from 'viem';
import { logger } from '../logger.js';

/**
 * Reorg buffer applied by {@link getBlockNumberSafe}: the sweep never advances
 * past `latest - margin`, so the newest blocks are picked up on a later tick
 * once they are that much older. Exported so tests can assert the sweep target
 * instead of hard-coding a block number that drifts when the buffer changes.
 */
export const DEFAULT_CONFIRMATION_MARGIN = 2;

/**
 * Block number via `latest` minus a configurable confirmation margin.
 *
 * Ronin OP Stack `safe` lags chain head by 5-6 minutes; `latest - margin`
 * gives near-real-time numbers while maintaining a small reorg buffer.
 * The sweep is idempotent via handleDuelCreated guards.
 */
export async function getBlockNumberSafe(
  client: PublicClient,
  opts?: { confirmationMargin?: number },
): Promise<bigint> {
  const margin =
    Number.isFinite(opts?.confirmationMargin) && (opts?.confirmationMargin ?? 0) >= 0
      ? (opts?.confirmationMargin as number)
      : DEFAULT_CONFIRMATION_MARGIN;

  const latestBlock = await client.getBlock({ blockTag: 'latest' });

  // The safe fetch serves ONLY the lag log — a transient failure on it must
  // never gate the sweep (R3-PromiseAllFragile: the previous Promise.all made
  // this log-only call break all event listening).
  let safeNumber: bigint | undefined;
  try {
    safeNumber = (await client.getBlock({ blockTag: 'safe' })).number;
  } catch (err) {
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.warn('event:poll_sweep_lag_unavailable', {
      action: 'sweep_lag',
      error: err instanceof Error ? err.message : String(err),
    });
  }
  if (safeNumber !== undefined) {
    // Surface the lag between safe and latest for observability.
    // Stryker disable next-line CallExpression: log line; removal alters no behavior
    logger.info('event:poll_sweep_lag', {
      action: 'sweep_lag',
      safe: safeNumber.toString(),
      latest: latestBlock.number.toString(),
      lag: (latestBlock.number - safeNumber).toString(),
    });
  }

  return latestBlock.number - BigInt(margin);
}

/** Wall-clock gap threshold: < 1800s → incremental, >= 1800s → full replay. */
export const INCREMENTAL_THRESHOLD_SECONDS = 1800;

/** Ronin block time post-L2: ~2 seconds per block. */
const RON_SECONDS_PER_BLOCK = 2;

/**
 * Choose recovery strategy based on the gap between checkpoint and now.
 * Returns 'incremental' when the gap is small enough to sweep via getLogs,
 * 'full' when the gap is large and a full replay from deploy block is safer.
 */
export function chooseRecoveryStrategy(
  checkpointBlock: bigint,
  currentBlock: bigint,
): 'incremental' | 'full' {
  const gapSeconds = Number(currentBlock - checkpointBlock) * RON_SECONDS_PER_BLOCK;
  return gapSeconds < INCREMENTAL_THRESHOLD_SECONDS ? 'incremental' : 'full';
}
