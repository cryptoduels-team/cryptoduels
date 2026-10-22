/**
 * Re-queue a player at a score they already had.
 *
 * `addPlayer` always stamps `Date.now()`, which is right for a fresh join and
 * wrong for a player whose pairing nobody signed: they did not choose to wait
 * again, and the constitution's property #1 says the queue order is the position
 * they had. This is the only entry point that writes an older score, and it exists
 * for exactly one caller: the pending-match sweeper.
 *
 * The whole thing is one script because the check and the writes must not be
 * separated: between "is this player in another duel?" and "put them in the queue"
 * the sweeper of another replica could pair them. That window is small and the
 * damage is small too — the player would sit in the queue and in a duel at once
 * until the next pop — but this module exists to remove exactly that class of
 * inconsistency, so the check runs inside the same atomic step.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { DUEL_KEY, INDUEL_KEY, PLAYER_KEY, QUEUE_KEY } from './redis-queue-keys.js';

/**
 * KEYS[1] in-duel set, KEYS[2] queue zset, KEYS[3] player hash, KEYS[4] duel hash
 * ARGV[1] address, ARGV[2] score, ARGV[3] tier, ARGV[4] gameType, ARGV[5] ttl
 * Returns 1 when re-queued, 0 when the player is genuinely in another duel.
 */
export const REQUEUE_AT_SCORE_LUA = `
if redis.call('SISMEMBER', KEYS[1], ARGV[1]) == 1 then return 0 end
redis.call('ZADD', KEYS[2], ARGV[2], ARGV[1])
redis.call('HSET', KEYS[3], 'tierId', ARGV[3], 'gameType', ARGV[4], 'joinedAt', ARGV[2])
redis.call('EXPIRE', KEYS[3], ARGV[5])
redis.call('DEL', KEYS[4])
return 1
`;

export interface RequeueAtScoreArgs {
  readonly address: `0x${string}`;
  readonly tierId: number;
  readonly gameType: GameType;
  readonly score: number;
  readonly playerKeyTtlSeconds: number;
}

export interface RequeueAtScoreResult {
  readonly requeued: boolean;
  /** Reason when the player was not re-queued, so the sweeper can log it. */
  readonly reason?: 'ALREADY_IN_DUEL_ELSEWHERE';
}

export async function requeueAtScore(
  redis: Redis,
  args: RequeueAtScoreArgs,
): Promise<RequeueAtScoreResult> {
  const result = await redis.eval(
    REQUEUE_AT_SCORE_LUA,
    4,
    INDUEL_KEY,
    QUEUE_KEY(args.tierId, args.gameType),
    PLAYER_KEY(args.address),
    DUEL_KEY(args.address),
    args.address,
    String(args.score),
    String(args.tierId),
    String(args.gameType),
    String(args.playerKeyTtlSeconds),
  );

  return Number(result) === 1
    ? { requeued: true }
    : { requeued: false, reason: 'ALREADY_IN_DUEL_ELSEWHERE' };
}
