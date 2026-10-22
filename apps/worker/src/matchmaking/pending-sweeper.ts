/**
 * Wiring for the pending-match sweeper: it lives here, next to the tick, so the
 * interval that pairs is the interval that undoes a pairing nobody signed.
 *
 * The re-queue happens at the score the player had when paired (`roleSince`,
 * captured by the pairing script), not at the back of the queue: a player who never
 * got to sign did not ask to wait again, and property #1 says the queue order is
 * the position they had.
 *
 * Both halves are restored by one script, so the pair comes back as a pair. The
 * earlier version restored them one at a time and a crash in between left the
 * second player waiting for its proposal to expire.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import { PENDING_MATCH_TTL_MS } from './pending-match.js';
import type { ExpiredProposal } from './pending-sweep.js';
import { sweepExpiredProposals } from './pending-sweep.js';
import { PLAYER_KEY_TTL_SECONDS } from './redis-queue-keys.js';
import { requeuePair } from './requeue-pair.js';

/**
 * How often the worker looks for abandoned pairings. Derived from the proposal
 * TTL so the two cannot drift: a third of the window means a proposal is swept
 * within a few seconds of expiring, without polling every tick.
 */
export const PENDING_SWEEP_INTERVAL_MS = Math.max(1_000, Math.floor(PENDING_MATCH_TTL_MS / 3));

export interface SweeperOptions {
  readonly redis: Redis;
  /**
   * Restores both players at their original scores and clears the proposal.
   * Defaults to the atomic Lua implementation; injectable so the sweeper's own
   * logic can be tested without a Redis server.
   */
  readonly requeuePair?: (args: {
    player1: `0x${string}`;
    score1: number;
    player2: `0x${string}`;
    score2: number;
    tierId: number;
    gameType: GameType;
  }) => Promise<number>;
  readonly playerKeyTtlSeconds?: number;
  readonly now?: () => number;
}

export function createPendingMatchSweeper({
  redis,
  requeuePair: restore,
  playerKeyTtlSeconds = PLAYER_KEY_TTL_SECONDS,
  now,
}: SweeperOptions) {
  const restorePair: (args: {
    player1: `0x${string}`;
    score1: number;
    player2: `0x${string}`;
    score2: number;
    tierId: number;
    gameType: GameType;
  }) => Promise<number> =
    restore ?? ((args) => requeuePair(redis, { ...args, playerKeyTtlSeconds }));
  return async (): Promise<number> => {
    const undone = await sweepExpiredProposals({
      redis,
      now,
      requeueAtOriginalPosition: async (proposal: ExpiredProposal) => {
        const restored = await restorePair({
          player1: proposal.player1,
          score1: proposal.score1,
          player2: proposal.player2,
          score2: proposal.score2,
          tierId: proposal.tierId,
          gameType: proposal.gameType as GameType,
        });

        // 0 means both players were genuinely somewhere else. That is not a
        // failure, but it is worth seeing: it means a proposal outlived its pair.
        if (restored === 0) {
          logger.warn('pairing:sweep_skipped_both', {
            proposal: `${proposal.player1}:${proposal.player2}`,
          });
        }
      },
    });

    if (undone > 0) {
      // Observable on purpose: a pairing that nobody signed is a product signal,
      // not an error, but it must be countable.
      logger.info('pairing:proposals_expired', { count: undone });
    }
    return undone;
  };
}
