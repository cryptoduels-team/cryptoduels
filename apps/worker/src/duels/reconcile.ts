/**
 * Startup reconciliation — verifies in-memory duel state against on-chain truth.
 *
 * On worker restart, the in-memory DuelStateManager may have stale ACTIVE duels
 * (e.g., if a DuelResolved event was missed due to ABI mismatch or downtime).
 * This module checks each tracked ACTIVE duel against the on-chain contract
 * and clears any that have already been resolved or cancelled.
 */

import type { PublicClient } from 'viem';
import { zeroAddress } from 'viem';
import { logger } from '../logger.js';
import { DuelStateManager } from './state.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { vaultAbi } from '../operator/abi.js';
import type { Config } from '../config.js';
import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/src/types/duel.js';

/** Human-readable label for an on-chain DuelStatus numeric value. */
function onChainStatusLabel(status: number): string {
  switch (status) {
    case ON_CHAIN_STATUS.PENDING:   return 'PENDING';
    case ON_CHAIN_STATUS.ACTIVE:    return 'ACTIVE';
    case ON_CHAIN_STATUS.RESOLVED:  return 'RESOLVED';
    case ON_CHAIN_STATUS.CANCELLED: return 'CANCELLED';
    default:                        return `UNKNOWN(${status})`;
  }
}

/**
 * Reconcile in-memory duel state with on-chain state.
 * Called once during startup, after event replay.
 */
export async function reconcileDuelState(
  duelState: DuelStateManager,
  matchmaking: IMatchmakingQueue,
  publicClient: PublicClient,
  config: Config,
): Promise<void> {
  const activeDuels = duelState.getActiveDuels();
  if (activeDuels.length === 0) {
    logger.info('reconcile:skip', { reason: 'no_active_duels' });
    return;
  }

  logger.info('reconcile:start', { activeDuelCount: activeDuels.length });
  let staleCount = 0;
  let errorCount = 0;

  for (const duel of activeDuels) {
    const duelId = duel.duelId.toString();
    try {
      const onChainDuel = await publicClient.readContract({
        address: config.vaultAddress as `0x${string}`,
        abi: vaultAbi,
        functionName: 'duels',
        args: [duel.duelId],
      });

      // duels() returns a struct tuple: (player1, player2, entryAmount, gameType, status, ...)
      // Cast needed because viem readContract returns opaque type for const ABI tuples.
      // Index 4 = DuelStatus enum. If the Vault struct changes, this index must be updated.
      const onChainStatus = Number(
        (onChainDuel as readonly unknown[])[4],
      );

      if (onChainStatus === ON_CHAIN_STATUS.PENDING) {
        // PENDING = duel slot not initialized on-chain — unexpected for a tracked duel
        logger.error('reconcile:unexpected_status_pending', { duelId, rawStatus: onChainStatus });
        continue;
      }

      if (onChainStatus !== ON_CHAIN_STATUS.ACTIVE) {
        logger.warn('reconcile:stale_duel', {
          duelId,
          player1: duel.player1,
          player2: duel.player2,
          inMemoryStatus: duel.status,
          onChainStatus: onChainStatusLabel(onChainStatus),
        });

        // Update in-memory state to match on-chain
        if (onChainStatus === ON_CHAIN_STATUS.RESOLVED) {
          // Extract seed from on-chain tuple (index 6)
          const onChainSeed = BigInt((onChainDuel as readonly unknown[])[6] as bigint);
          duelState.resolveDuel(duelId, zeroAddress, onChainSeed);
        } else if (onChainStatus === ON_CHAIN_STATUS.CANCELLED) {
          duelState.cancelDuel(duelId);
        } else {
          // Unknown status — log and skip, don't corrupt in-memory state
          logger.error('reconcile:unexpected_status', { duelId, rawStatus: onChainStatus });
          continue;
        }

        // Clear matchmaking inDuel flags
        await matchmaking.clearDuel(duel.player1);
        await matchmaking.clearDuel(duel.player2);

        staleCount++;
      }
    } catch (err) {
      errorCount++;
      logger.error('reconcile:rpc_error', {
        duelId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  logger.info('reconcile:complete', {
    checked: activeDuels.length,
    staleCleared: staleCount,
    errors: errorCount,
  });
}
