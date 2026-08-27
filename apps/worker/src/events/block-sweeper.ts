/**
 * Block sweeper — sweeps a block range in RPC-safe chunks.
 *
 * Used by both the polling loop (startPolling) and the startup replay
 * (_replayMissedEventsInner). The caller provides the log-query callback
 * so each sweep can use its own BDD tricks (error injection, counters).
 */

import type { Log, PublicClient } from 'viem';
import type { Config } from '../config.js';
import { CHUNK_POST_L2, CHUNK_PRE_L2, resolveHardforkBlock } from './constants.js';

export type ChunkCallback = (
  fromBlock: bigint,
  toBlock: bigint,
) => Promise<void>;

/**
 * Sweep blocks from fromBlock..toBlock, invoking cb(chunk) for each chunk.
 * Splits at the L2 hardfork boundary.
 */
export async function sweepBlocks(
  fromBlock: bigint,
  toBlock: bigint,
  cb: ChunkCallback,
): Promise<void> {
  let current = fromBlock;

  while (current <= toBlock) {
    const chunkSize = getChunkSize(current);
    let end = current + BigInt(chunkSize) - 1n;
    if (end > toBlock) end = toBlock;

    const hf = resolveHardforkBlock();
    if (current < hf && end >= hf) end = hf - 1n;

    await cb(current, end);
    current = end + 1n;
  }
}

function getChunkSize(block: bigint): number {
  const hf = resolveHardforkBlock();
  return block < hf ? CHUNK_PRE_L2 : CHUNK_POST_L2;
}