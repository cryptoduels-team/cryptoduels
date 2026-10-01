/**
 * Startup reconciliation — verifies in-memory duel state against on-chain truth.
 *
 * On worker restart, the in-memory DuelStateManager may have stale ACTIVE duels
 * (e.g., if a DuelResolved event was missed due to ABI mismatch or downtime).
 * This module checks each tracked ACTIVE duel against the on-chain contract
 * and clears any that have already been resolved or cancelled.
 */

import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/types/duel';
import type { PublicClient } from 'viem';
import { zeroAddress } from 'viem';
import type { Config } from '../config.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { DUEL_FIELD, vaultAbi } from '../operator/abi.js';
import type { DuelStateManager } from './state.js';

/** Human-readable label for an on-chain DuelStatus numeric value. */
function onChainStatusLabel(status: number): string {
  switch (status) {
    case ON_CHAIN_STATUS.PENDING:
      return 'PENDING';
    case ON_CHAIN_STATUS.ACTIVE:
      return 'ACTIVE';
    case ON_CHAIN_STATUS.RESOLVED:
      return 'RESOLVED';
    case ON_CHAIN_STATUS.CANCELLED:
      return 'CANCELLED';
    default:
      return `UNKNOWN(${status})`;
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

  // VRF recovery: for each ACTIVE duel, read the vault's authoritative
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

      // duels() returns a struct tuple matching DUEL_FIELD indices.
      // Cast needed because viem readContract returns opaque type for const ABI tuples.
      const tuple = onChainDuel as readonly unknown[];
      // Defense in depth: validate shape before indexing (matches duel-reaper.ts:188).
      // A malformed RPC response would otherwise silently return NaN from
      // Number(undefined). DUELS-CONSTITUTION §3 row 5 lists this as the
      // shared validation layer between reaper and reconcile.
      if (!Array.isArray(tuple) || tuple.length < DUEL_FIELD.STATUS + 1) {
        throw new Error(
          `Unexpected duel tuple shape for duelId=${duelId}, length=${(tuple as unknown[])?.length}`,
        );
      }
      const onChainStatus = Number(tuple[DUEL_FIELD.STATUS]);

      // Authoritative VRF signal: skill duels stay ACTIVE on-chain after the
      // callback stores the seed, so a missed DuelSeedStored event leaves the
      // local state unaware. Never fabricate a resolution from a guess (a VRF
      // request's `fee` is set at request time, not at fulfilment) — surface it
      // so the pending-draw resume path settles the duel.
      if (
        tuple.length >= DUEL_FIELD.DRAW_SEED_STORED + 1 &&
        tuple[DUEL_FIELD.DRAW_SEED_STORED] === true
      ) {
        logger.warn('reconcile:vrf_seed_on_chain', {
          duelId,
          note: 'Seed stored on-chain; resume pending draw if the duel is still active',
        });
      }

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
          // vrfRequestHash at DUEL_FIELD.VRF_REQUEST_HASH — no seed in struct.
          // Winner is unknown from tuple read; use placeholder. Reconciliation logs the gap.
          duelState.resolveDuel(duelId, zeroAddress, 0n);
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
