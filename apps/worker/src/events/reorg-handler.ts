/**
 * Reorg handler — processes removed logs and triggers reconciliation.
 *
 * When a log.removed flag is detected during event processing, this module
 * regresses the checkpoint to the parent block, emits a structured log, and
 * re-fetches events from the reorg point.
 */

import type { Log, PublicClient } from 'viem';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { getBlockNumberSafe } from './listener-recovery-strategy.js';

/**
 * Handle a removed (reorged) log: regress checkpoint, log, and reconcile.
 * Returns the parent block that should become the new checkpoint.
 */
export async function handleReorg(
  log: Log,
  lastBlock: bigint,
  httpClient: PublicClient,
  cfg: Config,
  onLogs: (logs: Log[]) => Promise<void>,
): Promise<bigint> {
  const blockNumber = log.blockNumber ?? 0n;
  const parentBlock = blockNumber > 0n ? blockNumber - 1n : 0n;

  // Regress checkpoint to parent block
  const newCheckpoint = lastBlock > parentBlock ? parentBlock : lastBlock;

  // Emit structured log for observability
  logger.error('events:log_removed', {
    txHash: log.transactionHash ?? 'unknown',
    logIndex: log.logIndex,
    blockNumber: blockNumber.toString(),
    parentBlock: parentBlock.toString(),
  });

  // Trigger reconciliation pass from parent block
  await reconcileFromReorg(parentBlock, httpClient, cfg, onLogs);

  return newCheckpoint;
}

/**
 * Reconcile events from a given block via HTTP getLogs.
 * Called after a reorg to re-process events that may have changed.
 */
async function reconcileFromReorg(
  fromBlock: bigint,
  httpClient: PublicClient,
  _cfg: Config,
  onLogs: (logs: Log[]) => Promise<void>,
): Promise<void> {
  logger.info('events:reconciling_from_reorg', {
    fromBlock: fromBlock.toString(),
  });

  try {
    const latestBlock = await getBlockNumberSafe(httpClient);
    if (latestBlock <= fromBlock) return;

    const logs = await httpClient.getContractEvents({
      address: _cfg.vaultAddress,
      abi: vaultAbi,
      fromBlock,
      toBlock: latestBlock,
      strict: true,
    });

    if (logs.length > 0) {
      await onLogs(logs as unknown as Log[]);
    }
  } catch (err) {
    logger.error('events:reconciliation_failed', {
      fromBlock: fromBlock.toString(),
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
