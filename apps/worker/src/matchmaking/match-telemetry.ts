/**
 * Best-effort side effects around the pairing attempt, split out of
 * redis-queue.ts to keep it under the 400-line gate. No pairing logic here.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { logger } from '../logger.js';
import { expireStaleQueueEntries } from './queue-timeout.js';
import type { RedisWithMatchmakingCommands } from './redis-queue-commands.js';

/**
 * Expire stale queue entries before a match attempt — prevents players from
 * being stuck in the sorted set after worker restarts. Best-effort: a Redis
 * error here must NOT block the match attempt.
 *
 * H2 (bot-consent-settlement-fix): the notifier is forwarded so an eviction
 * reaches the client as `queue:timeout` — the tier-1 sweep (30s) used to
 * remove players silently, before the 60s bot-offer timer could ever fire.
 */
export async function expireStaleBestEffort(
  redis: RedisWithMatchmakingCommands,
  tierId: number,
  gameType: GameType | undefined,
  notifyPlayer?: (address: string, message: ServerMessage) => void,
  botOffer?: (address: string, tier: number, gameType: GameType | undefined) => void,
): Promise<void> {
  try {
    await expireStaleQueueEntries(redis, gameType, tierId, notifyPlayer, botOffer);
  } catch (err) {
    logger.warn('queue:expire_stale_failed', {
      tierId,
      gameType,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * mm:matched telemetry for a pairing result. Split out of tryMatch; the
 * payload is observability only (waits, window widening, rating distance).
 */
// Stryker disable BlockStatement,CallExpression,ConditionalExpression,EqualityOperator,ArithmeticOperator,LogicalOperator: mm:matched payload is telemetry; removal or arithmetic flips there alter no return value
export function logMatchedTelemetry(args: {
  addr1: string;
  addr2: string;
  score1: string | number;
  score2: string | number;
  tierId: number;
  gameType: GameType;
  instantResolved: boolean;
  widenPts: string | number | undefined;
  anchorRating: string | number | undefined;
  mateRating: string | number | undefined;
}): void {
  const now = Date.now();
  logger.info('mm:matched', {
    player1: args.addr1,
    player2: args.addr2,
    tierId: args.tierId,
    gameType: args.gameType,
    instantResolved: args.instantResolved,
    p1WaitMs: now - Number(args.score1),
    p2WaitMs: now - Number(args.score2),
    waitSec: (now - Number(args.score1)) / 1000,
    widenPts: Number(args.widenPts ?? 0),
    ratingDiff: Math.abs(Number(args.anchorRating ?? 0) - Number(args.mateRating ?? 0)),
  });
}
