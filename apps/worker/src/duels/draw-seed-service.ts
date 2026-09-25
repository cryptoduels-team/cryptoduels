/**
 * Draw-seed service — handles the VRF-based draw resolution flow for skill games.
 *
 * Flow:
 *   1. requestDrawSeed(duelId, replayHash)
 *      - Persist replayHash in DuelStateManager (pendingDrawSeed)
 *      - Estimate VRF fee, call DuelCreator.requestDrawSeed(duelId, fee)
 *      - On-chain: Vault emits DuelSeedRequested, stores vrfRequestHash
 *   2. On-chain VRF fulfills → DuelSeedStored(duelId, seed) event
 *      - Worker emits DuelSeedStored domain event
 *   3. resolveDrawSeed(duelId, replayHash)
 *      - Call DuelCreator.resolveDrawSeed(duelId, replayHash)
 *      - On-chain: resolveSkillDraw uses VRF seed to decide winner
 *      - Clear pending record
 *
 * Recovery:
 *   - On worker startup, scan for ACTIVE duels with pending draw-seed records.
 *   - If the duel is still ACTIVE → re-request the VRF seed (idempotent).
 *   - If the duel is already resolved → clear the record.
 *   - If the record is older than TTL → alert and treat as stale.
 *
 * Idempotency:
 *   - DrawSeedAlreadyRequested → already requested, treat as success.
 *   - DrawSeedAlreadyStored → seed already stored, can still call resolve.
 *   - DuelNotActive → already resolved, clear record.
 *
 * @security Funds path. A lost draw resolution leaves money in escrow. The
 *     pending record + recovery scan is the safety net for that scenario.
 */

import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import type { DuelCreator } from './creator.js';
import type { DuelStateManager } from './state.js';
import { estimateVrfFee, VRF_FEE_FALLBACK_CONST } from './vrf-fee-estimator.js';

export interface DrawSeedServiceDeps {
  readonly duelCreator: DuelCreator;
  readonly duelState: DuelStateManager;
  readonly publicClient: PublicClient;
  readonly cfg: Config;
}

export class DrawSeedServiceImpl {
  constructor(private readonly deps: DrawSeedServiceDeps) {}

  /**
   * Request a VRF seed for a drawn skill duel.
   *
   * Persists the pending record BEFORE making the on-chain request so the
   * flow is recoverable if the worker restarts between the request and
   * resolution.
   */
  async requestDrawSeed(duelId: bigint, replayHash: `0x${string}`): Promise<void> {
    const duelIdStr = duelId.toString();

    // Persist BEFORE requesting — makes the flow recoverable.
    await this.deps.duelState.setPendingDrawSeed(duelIdStr, replayHash);

    logger.info('draw-seed:request', {
      action: 'draw_seed_request',
      duelId: duelIdStr,
      replayHash,
    });

    // Estimate the VRF fee. Uses the same cascade as createDuel.
    let vrfFee: bigint;
    try {
      vrfFee = await estimateVrfFee(this.deps.publicClient, this.deps.cfg);
    } catch {
      vrfFee = VRF_FEE_FALLBACK_CONST;
      logger.warn('draw-seed:fee_fallback', {
        duelId: duelIdStr,
        fallback: vrfFee.toString(),
      });
    }

    // Bounded retry with exponential backoff (max 3 attempts).
    let lastError = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const txHash = await this.deps.duelCreator.requestDrawSeed(duelId, vrfFee);
        logger.info('draw-seed:request_success', {
          duelId: duelIdStr,
          txHash,
          attempt,
          vrfFee: vrfFee.toString(),
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastError = msg;

        // Idempotent reverts — treat as success.
        if (
          msg.includes('DrawSeedAlreadyRequested') ||
          msg.includes('DrawSeedAlreadyStored') ||
          msg.includes('DuelNotActive')
        ) {
          logger.info('draw-seed:request_idempotent', {
            duelId: duelIdStr,
            reason: msg,
            action: 'no-op_duplicate',
          });
          return;
        }

        logger.error('draw-seed:request_failed', {
          duelId: duelIdStr,
          attempt,
          error: msg,
        });

        if (attempt < 3) {
          const delay = 1000 * 2 ** (attempt - 1);
          await this._sleep(delay);
        }
      }
    }

    // Exhausted — record stays in state for recovery.
    logger.error('draw-seed:request_exhausted', {
      duelId: duelIdStr,
      severity: 'FATAL',
      lastError,
    });
  }

  /**
   * Resolve a drawn skill duel using the on-chain VRF seed.
   *
   * Called from the DuelSeedStored event handler.
   * Clears the pending record on success.
   */
  async resolveDrawSeed(duelId: bigint, replayHash: `0x${string}`): Promise<void> {
    const duelIdStr = duelId.toString();

    // Re-read the pending record (it may have been invalidated by a concurrent
    // event or TTL expiry). If absent, nothing to resolve.
    const pending = await this.deps.duelState.getPendingDrawSeed(duelIdStr);
    if (!pending) {
      logger.warn('draw-seed:resolve:missing_pending', { duelId: duelIdStr });
      return;
    }

    let lastError = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const txHash = await this.deps.duelCreator.resolveDrawSeed(duelId, replayHash);

        // Clear AFTER successful on-chain resolution.
        await this.deps.duelState.clearPendingDrawSeed(duelIdStr);

        logger.info('draw-seed:resolve_success', {
          duelId: duelIdStr,
          txHash,
          attempt,
          replayHash,
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastError = msg;

        // Already resolved on-chain — clear and return.
        if (msg.includes('DuelNotActive') || msg.includes('DrawSeedNotAvailable')) {
          logger.info('draw-seed:resolve:already_resolved', {
            duelId: duelIdStr,
            reason: msg,
            action: 'clear_record',
          });
          await this.deps.duelState.clearPendingDrawSeed(duelIdStr);
          return;
        }

        logger.error('draw-seed:resolve_failed', {
          duelId: duelIdStr,
          attempt,
          error: msg,
        });

        if (attempt < 3) {
          const delay = 1000 * 2 ** (attempt - 1);
          await this._sleep(delay);
        }
      }
    }

    // Exhausted — record stays for recovery.
    logger.error('draw-seed:resolve_exhausted', {
      duelId: duelIdStr,
      severity: 'FATAL',
      lastError,
    });
  }

  /**
   * Resume a pending draw-seed resolution after worker restart.
   *
   * If the duel is still ACTIVE → re-request the VRF seed (idempotent).
   * If the duel is already resolved → clear the record.
   */
  async resumePendingDraw(duelIdStr: string): Promise<void> {
    const duel = this.deps.duelState.getDuel(duelIdStr);

    if (!duel) {
      // Duel no longer tracked — clear the record.
      this.deps.duelState.clearPendingDrawSeed(duelIdStr);
      return;
    }

    if (duel.status !== 'ACTIVE') {
      // Already resolved/cancelled on-chain — clear record.
      this.deps.duelState.clearPendingDrawSeed(duelIdStr);
      logger.info('draw-seed:recovery:cleared_resolved', {
        duelId: duelIdStr,
        status: duel.status,
      });
      return;
    }

    // Duel is ACTIVE — re-request the VRF seed (idempotent).
    logger.info('draw-seed:recovery:resuming', {
      duelId: duelIdStr,
      note: 'ACTIVE duel with pending draw-seed record',
    });

    // Re-request (idempotent — DrawSeedAlreadyRequested reverts gracefully).
    await this.requestDrawSeed(
      duel.duelId,
      '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
    );
  }

  private _sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
