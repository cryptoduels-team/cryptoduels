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
import { PENDING_MATCH_TTL_MS } from './pending-match.js';
import type { ExpiredProposal } from './pending-sweep.js';
import { clearProposalState, sweepExpiredProposals } from './pending-sweep.js';

/**
 * How often the worker looks for abandoned pairings. Derived from the proposal
 * TTL so the two cannot drift: a third of the window means a proposal is swept
 * within a few seconds of expiring, without polling every tick.
 */
export const PENDING_SWEEP_INTERVAL_MS = Math.max(1_000, Math.floor(PENDING_MATCH_TTL_MS / 3));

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
        // Both players must come back even if one fails: clearing the proposal
        // removes their in-duel marks, so a player left un-queued here would be
        // neither in a duel nor in a queue — the exact limbo this sweep prevents.
        // The two attempts are therefore independent and both are awaited.
        const results = await Promise.allSettled([
          requeueAtScore({
            address: proposal.player1,
            tierId: proposal.tierId,
            gameType: proposal.gameType as GameType,
            score: proposal.score1,
          }),
          requeueAtScore({
            address: proposal.player2,
            tierId: proposal.tierId,
            gameType: proposal.gameType as GameType,
            score: proposal.score2,
          }),
        ]);
        await clearProposalState(redis, proposal);

        const failed = results.filter((r) => r.status === 'rejected');
        if (failed.length > 0) {
          logger.error('pairing:sweep_requeue_failed', {
            proposal: `${proposal.player1}:${proposal.player2}`,
            failures: failed.length,
          });
          // Rethrow so the entry is not silently counted as undone.
          throw new Error('requeue failed for at least one player');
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
