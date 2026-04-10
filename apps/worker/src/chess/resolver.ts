/**
 * Chess game resolver — bridges domain events to on-chain settlement.
 *
 * Listens for ChessGameEnded events on the domain event bus and calls
 * the appropriate DuelCreator method to resolve the duel on-chain.
 *
 * Winner mapping: the resolver needs to translate the winner's Ethereum
 * address into a player index (1 or 2) as expected by the smart contract.
 * It reads the duel's player1/player2 from the DuelStateManager.
 */

import { keccak256, toBytes } from 'viem';
import type { DuelCreator } from '../duels/creator.js';
import type { DuelStateManager } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { logger } from '../logger.js';
import type { ChessGameResult, DrawReason, WinReason } from './types.js';

export class ChessResolver {
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly duelCreator: DuelCreator,
    private readonly duelState: DuelStateManager,
  ) {}

  /** Subscribe to ChessGameEnded events on the bus. */
  start(bus: TypedEventBus): void {
    this.unsubscribe = bus.on('ChessGameEnded', (payload) => {
      // Narrow the discriminated union: winner present → WinReason, null → DrawReason
      const result: ChessGameResult =
        payload.winner !== null
          ? {
              duelId: payload.duelId,
              winner: payload.winner,
              reason: payload.reason as WinReason,
              replayLog: payload.replayLog,
            }
          : {
              duelId: payload.duelId,
              winner: null,
              reason: payload.reason as DrawReason,
              replayLog: payload.replayLog,
            };
      void this.resolve(result);
    });

    logger.info('chess:resolver_started', { action: 'chess_resolver_start' });
  }

  /** Unsubscribe from the event bus. */
  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Resolve a chess game result on-chain with retry and exponential backoff. */
  async resolve(result: ChessGameResult): Promise<void> {
    const duelIdStr = result.duelId.toString();

    // Guard: don't resolve already-settled duels (e.g., during event replay)
    const duel = this.duelState.getDuel(duelIdStr);
    if (duel && duel.status !== 'ACTIVE') {
      logger.info('chess:resolver:skip_non_active', {
        duelId: duelIdStr,
        status: duel.status,
      });
      return;
    }

    const replayHash = this.computeReplayHash(result.replayLog);
    const maxRetries = 3;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        if (result.winner === null) {
          logger.info('chess:resolving_draw', {
            action: 'chess_resolve_draw',
            duelId: duelIdStr,
            reason: result.reason,
            attempt,
          });

          await this.duelCreator.resolveSkillDuelDraw(result.duelId, replayHash);
        } else {
          const winnerIndex = this.getWinnerIndex(result.duelId, result.winner);

          logger.info('chess:resolving_winner', {
            action: 'chess_resolve_winner',
            duelId: duelIdStr,
            winner: result.winner,
            winnerIndex,
            reason: result.reason,
            attempt,
          });

          await this.duelCreator.resolveSkillDuel(result.duelId, winnerIndex, replayHash);
        }

        logger.info('chess:resolved_on_chain', { duelId: duelIdStr, attempt });
        return; // Success
      } catch (err) {
        logger.error('chess:resolution_failed', {
          duelId: duelIdStr,
          attempt,
          maxRetries,
          error: err instanceof Error ? err.message : String(err),
        });

        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
        }
      }
    }

    // All retries exhausted — log at fatal level for operator monitoring
    logger.error('chess:resolution_exhausted', {
      action: 'skill_resolution_failed',
      duelId: duelIdStr,
      winner: result.winner,
      reason: result.reason,
      severity: 'FATAL',
    });
  }

  /**
   * Map winner address to player index (1 or 2).
   *
   * The smart contract expects the winner as an index: 1 = player1, 2 = player2.
   * We read the duel's player addresses from the DuelStateManager.
   *
   * @throws If the duel is not found or the winner address doesn't match either player.
   */
  private getWinnerIndex(duelId: bigint, winner: `0x${string}`): 1 | 2 {
    const duel = this.duelState.getDuel(duelId.toString());
    if (!duel) {
      throw new Error(`chess:resolver:duel_not_found:${duelId}`);
    }

    if (duel.player1 === winner) return 1;
    if (duel.player2 === winner) return 2;

    throw new Error(
      `chess:resolver:winner_not_in_duel:${winner} not in [${duel.player1}, ${duel.player2}]`,
    );
  }

  /** Compute keccak256 hash of the replay log for on-chain verification. */
  private computeReplayHash(replayLog: ChessGameResult['replayLog']): `0x${string}` {
    const serialized = JSON.stringify(replayLog);
    return keccak256(toBytes(serialized));
  }
}
