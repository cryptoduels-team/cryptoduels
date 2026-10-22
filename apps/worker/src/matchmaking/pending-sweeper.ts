/**
 * Wiring for the pending-match sweeper: it lives here, next to the tick, so the
 * interval that pairs is the interval that undoes a pairing nobody signed.
 *
 * The re-queue happens at the score the player had when paired (`roleSince`,
 * captured by the pairing script), not at the back of the queue: a player who never
 * got to sign did not ask to wait again, and property #1 says the queue order is
 * the position they had.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import type { ExpiredProposal } from './pending-sweep.js';
import { clearProposalState, sweepExpiredProposals } from './pending-sweep.js';

/** How often the worker looks for abandoned pairings. */
export const PENDING_SWEEP_INTERVAL_MS = 5_000;

export interface SweeperOptions {
  readonly redis: Redis;
  /** Puts a single player back with an explicit score instead of "now". */
  readonly requeueAtScore: (args: {
    address: `0x${string}`;
    tierId: number;
    gameType: GameType;
    score: number;
  }) => Promise<void>;
  readonly now?: () => number;
}

export function createPendingMatchSweeper({ redis, requeueAtScore, now }: SweeperOptions) {
  return async (): Promise<number> => {
    const undone = await sweepExpiredProposals({
      redis,
      now,
      requeueAtOriginalPosition: async (proposal: ExpiredProposal) => {
        await clearProposalState(redis, proposal);
        await requeueAtScore({
          address: proposal.player1,
          tierId: proposal.tierId,
          gameType: proposal.gameType as GameType,
          score: proposal.score1,
        });
        await requeueAtScore({
          address: proposal.player2,
          tierId: proposal.tierId,
          gameType: proposal.gameType as GameType,
          score: proposal.score2,
        });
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
