/** PongResolver — bridges PongGameEnded events to on-chain settlement (T17 / @security funds path). */

import { keccak256, toBytes } from 'viem';
import { mulberry32 } from '@cryptoduels/shared/src/games/pong/rng.js';
import type { PongReplayEntry } from '@cryptoduels/shared/src/games/pong/types.js';
import type { DuelCreator } from '../../duels/creator.js';
import type { DuelStateManager } from '../../duels/state.js';
import type { DomainEvents, TypedEventBus } from '../../infra/event-bus.js';
import { logger } from '../../logger.js';

// PongGameResult is the canonical type for the bus payload — same shape, no cast needed.
export type PongGameResult = DomainEvents['PongGameEnded'];

const MAX_RETRIES = 3;
const RETRY_BASE_MS = 1000;

export class PongResolver {
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly duelCreator: DuelCreator,
    private readonly duelState: DuelStateManager,
  ) {}

  start(bus: TypedEventBus): void {
    this.unsubscribe = bus.on('PongGameEnded', (payload) => {
      this.resolve(payload).catch((err: unknown) => {
        logger.error('pong:resolver:unhandled', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    });
    logger.info('pong:resolver_started', { action: 'pong_resolver_start' });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    logger.info('pong:resolver_stopped', { action: 'pong_resolver_stop' });
  }

  // @security Funds path. Guards: (1) idempotency — skip if duelState.status !== ACTIVE;
  // (2) sudden-death tiebreak — deterministic mulberry32(seed), logged with roll+winner;
  // (3) terminal reverts — NotSkillGame/DuelNotActive stop retries immediately;
  // (4) exhaustion — FATAL log with p1/p2/replayHash for manual recovery.
  async resolve(result: PongGameResult): Promise<void> {
    const duelIdStr = result.duelId.toString();

    const duel = this.duelState.getDuel(duelIdStr);
    if (duel && duel.status !== 'ACTIVE') {
      logger.info('pong:resolver:skip_non_active', { duelId: duelIdStr, status: duel.status });
      return;
    }

    const replayHash = this.computeReplayHash(result.replayLog);

    let resolvedWinner = result.winner;
    if (result.reason === 'sudden_death' && result.winner === null) {
      const rng = mulberry32(result.seed);
      const roll = rng();
      const winnerIndex: 1 | 2 = roll < 0.5 ? 1 : 2;
      resolvedWinner = winnerIndex === 1 ? result.p1Address : result.p2Address;
      logger.info('pong:sudden_death_winner', {
        action: 'pong_sudden_death',
        duelId: duelIdStr,
        seed: result.seed,
        roll,
        winnerIndex,
        winner: resolvedWinner,
      });
    }

    let lastError = '';
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        if (resolvedWinner === null) {
          logger.info('pong:resolving_draw', {
            action: 'pong_resolve_draw',
            duelId: duelIdStr,
            reason: result.reason,
            attempt,
          });
          await this.duelCreator.resolveSkillDuelDraw(result.duelId, replayHash);
        } else {
          const winnerIndex = this.getWinnerIndex(result.duelId, resolvedWinner);
          logger.info('pong:resolving_winner', {
            action: 'pong_resolve_winner',
            duelId: duelIdStr,
            winner: resolvedWinner,
            winnerIndex,
            reason: result.reason,
            attempt,
          });
          await this.duelCreator.resolveSkillDuel(result.duelId, winnerIndex, replayHash);
        }
        logger.info('pong:resolved_on_chain', { duelId: duelIdStr, attempt });
        return;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);

        if (lastError.includes('NotSkillGame')) {
          logger.error('pong:resolver:not_skill_game', {
            action: 'pong_not_skill_game',
            duelId: duelIdStr,
            error: lastError,
            severity: 'FATAL',
          });
          return;
        }

        if (lastError.includes('DuelNotActive')) {
          logger.warn('pong:resolver:duel_not_active', { duelId: duelIdStr, error: lastError });
          return;
        }

        logger.error('pong:resolution_failed', {
          duelId: duelIdStr,
          attempt,
          maxRetries: MAX_RETRIES,
          error: lastError,
        });

        if (attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, RETRY_BASE_MS * 2 ** (attempt - 1)));
        }
      }
    }

    logger.error('pong:resolution_exhausted', {
      action: 'pong_resolution_failed',
      duelId: duelIdStr,
      winner: result.winner,
      reason: result.reason,
      replayHash,
      lastError,
      p1Address: result.p1Address,
      p2Address: result.p2Address,
      severity: 'FATAL',
    });
  }

  /** Normalizes paddleY to centile integers before hashing for cross-V8 float determinism. */
  computeReplayHash(replayLog: PongReplayEntry[]): `0x${string}` {
    const tuples = replayLog.map((entry) => [
      entry.tick,
      entry.playerSlot,
      entry.sequenceNumber,
      Math.round(entry.paddleY * 100),
    ]);
    return keccak256(toBytes(JSON.stringify(tuples)));
  }

  private getWinnerIndex(duelId: bigint, winner: `0x${string}`): 1 | 2 {
    const duel = this.duelState.getDuel(duelId.toString());
    if (!duel) throw new Error(`pong:resolver:duel_not_found:${duelId}`);
    if (duel.player1 === winner) return 1;
    if (duel.player2 === winner) return 2;
    throw new Error(
      `pong:resolver:winner_not_in_duel:${winner} not in [${duel.player1}, ${duel.player2}]`,
    );
  }
}
