/**
 * Re-queue both halves of an abandoned pairing in one step.
 *
 * The per-player version left a real window: if the worker died between the first
 * and the second player, one came back to the queue and the other waited for its
 * proposal to expire (90s since ADR-0040) before rejoining. Small, but this module exists to
 * remove exactly that class of limbo, so the pair is restored as a pair.
 *
 * One script also decides the order: proposal hash, in-duel marks, duel hashes and
 * both queue entries all change together or not at all. Redis Lua does not roll
 * back on error, but every command here is unconditional, so the only way out is
 * "all of it ran".
 *
 * A player genuinely in another duel is skipped, not failed: the partner recorded
 * in the duel hash is compared against the proposal partner, so a stale proposal
 * can never drag somebody out of a real match.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { pendingMatchKey } from './pending-match.js';
import { DUEL_KEY, INDUEL_KEY, PLAYER_KEY, QUEUE_KEY } from './redis-queue-keys.js';

/**
 * KEYS[1] in-duel set
 * KEYS[2..5] player1 queue, player1 player-hash, player2 queue, player2 player-hash
 * KEYS[6..9] player1 duel-hash, player2 duel-hash, player1 pending, player2 pending
 * ARGV[1] player1, ARGV[2] player1 score, ARGV[3] player2, ARGV[4] player2 score
 * ARGV[5] tier, ARGV[6] gameType, ARGV[7] player-key TTL seconds
 * Returns the number of players re-queued (0, 1 or 2).
 */
export const REQUEUE_PAIR_LUA = `
local function restore(addr, score, other, queueKey, playerKey, duelKey, pendingKey)
  -- Being in the in-duel set is normal here: the pairing script put both players
  -- there, so refusing on membership alone would mean never restoring anyone.
  -- What matters is WHO they are in a duel with. A different partner is a real
  -- duel that this stale proposal has no business touching.
  local partner = redis.call('HGET', duelKey, 'partner')
  if partner and partner ~= other then return 0 end
  redis.call('ZADD', queueKey, score, addr)
  redis.call('HSET', playerKey, 'tierId', ARGV[5], 'gameType', ARGV[6], 'joinedAt', score)
  redis.call('EXPIRE', playerKey, ARGV[7])
  redis.call('DEL', duelKey)
  redis.call('DEL', pendingKey)
  -- Only ever for a player this script restored: the in-duel mark belongs to this
  -- pairing, and clearing it for anyone else would tell the system that a player
  -- in a real duel is free.
  redis.call('SREM', KEYS[1], addr)
  return 1
end
local requeued = 0
requeued = requeued + restore(ARGV[1], ARGV[2], ARGV[3], KEYS[2], KEYS[3], KEYS[6], KEYS[8])
requeued = requeued + restore(ARGV[3], ARGV[4], ARGV[1], KEYS[4], KEYS[5], KEYS[7], KEYS[9])
return requeued
`;

export interface RequeuePairArgs {
  readonly player1: `0x${string}`;
  readonly score1: number;
  readonly player2: `0x${string}`;
  readonly score2: number;
  readonly tierId: number;
  readonly gameType: GameType;
  readonly playerKeyTtlSeconds: number;
}

export async function requeuePair(redis: Redis, args: RequeuePairArgs): Promise<number> {
  const result = await redis.eval(
    REQUEUE_PAIR_LUA,
    9,
    INDUEL_KEY,
    QUEUE_KEY(args.tierId, args.gameType),
    PLAYER_KEY(args.player1),
    QUEUE_KEY(args.tierId, args.gameType),
    PLAYER_KEY(args.player2),
    DUEL_KEY(args.player1),
    DUEL_KEY(args.player2),
    pendingMatchKey(args.player1),
    pendingMatchKey(args.player2),
    args.player1,
    String(args.score1),
    args.player2,
    String(args.score2),
    String(args.tierId),
    String(args.gameType),
    String(args.playerKeyTtlSeconds),
  );
  return Number(result);
}
