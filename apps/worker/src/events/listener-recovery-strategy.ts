/**
 * Listener recovery strategy — pure functions for choosing recovery paths
 * and safe block number queries.
 *
 * Extracted from listener.ts to keep it under the 400-line GGA cap.
 *
 * @module listener-recovery-strategy
 */
import type { PublicClient } from 'viem';

/**
 * Safe block number via getBlock({ blockTag: 'safe' }) — viem 2.55's getBlockNumber()
 * ignores blockTag (always latest); safe blocks avoid reorg-based double-processing.
 */
export async function getBlockNumberSafe(client: PublicClient): Promise<bigint> {
  const block = await client.getBlock({ blockTag: 'safe' });
  return block.number;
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
