/**
 * Re-queue a player at a score they already had.
 *
 * `addPlayer` always stamps `Date.now()`, which is right for a fresh join and
 * wrong for a player whose pairing nobody signed: they did not choose to wait
 * again, and the constitution's property #1 says the queue order is the position
 * they had. This is the only entry point that writes an older score, and it exists
 * for exactly one caller: the pending-match sweeper.
 *
 * It runs as one pipeline so a player can never be half re-queued (in the set but
 * without their metadata, or the reverse).
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { DUEL_KEY, INDUEL_KEY, PLAYER_KEY, QUEUE_KEY } from './redis-queue-keys.js';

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
  const queueKey = QUEUE_KEY(args.tierId, args.gameType);
  const playerKey = PLAYER_KEY(args.address);

  // A player who is genuinely in another duel must not be pulled back into the
  // queue by a stale proposal from an earlier pairing.
  const inDuelElsewhere = await redis.sismember(INDUEL_KEY, args.address);
  if (inDuelElsewhere === 1) {
    return { requeued: false, reason: 'ALREADY_IN_DUEL_ELSEWHERE' };
  }

  const pipeline = redis.pipeline();
  pipeline.zadd(queueKey, args.score, args.address);
  pipeline.hset(playerKey, {
    tierId: String(args.tierId),
    gameType: String(args.gameType),
    joinedAt: String(args.score),
  });
  pipeline.expire(playerKey, args.playerKeyTtlSeconds);
  pipeline.del(DUEL_KEY(args.address));
  await pipeline.exec();

  return { requeued: true };
}
