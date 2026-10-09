/**
 * Activity-feed emission for a resolved duel.
 *
 * Extracted from `processor.ts` when it crossed the 400-line cap for production
 * source. Behaviour is unchanged; the reasoning travels with the code.
 *
 * The contract it implements: emit **best-effort**, DECOUPLED from the duel
 * pipeline. Awaiting this would couple processing — and with it the players'
 * resolution notifications — to the health of a non-essential feed. A degraded
 * Redis would then stall the pipeline that announces duels, which is a far worse
 * failure than a late feed entry. Order is still guaranteed: these writes go to
 * the same Redis connection, and Redis executes commands from one connection in
 * order.
 */
import type { GameType } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import type { Log } from 'viem';
import { recordResolvedDuelActivity } from '../infra/activity-feed.js';

/** The duel fields the feed needs, snapshotted before the command finalises it. */
export interface FeedDuelSnapshot {
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
}

/** Convert a viem Log blockTimestamp (bigint of Unix seconds) to Unix ms. */
export function blockTimestampToMs(blockTimestamp: bigint | number | null | undefined): number {
  if (blockTimestamp == null) return Date.now();
  // viem returns block timestamps as bigint seconds; normalize to ms exactly once.
  return Number(blockTimestamp) * 1000;
}

/**
 * Loser is derived from the snapshot taken before the command removes the duel
 * from state — after that, `getDuel()` is undefined and the loser field would be
 * silently lost. Same convention as `events/commands/resolved.ts`.
 */
function deriveLoser(
  winner: string,
  duel: FeedDuelSnapshot | undefined,
): `0x${string}` | undefined {
  if (!duel) return undefined;
  const w = winner.toLowerCase();
  if (duel.player1.toLowerCase() === w) return duel.player2;
  if (duel.player2.toLowerCase() === w) return duel.player1;
  return undefined;
}

/** Emit the feed entry. Never throws and never blocks the caller. */
export function emitResolvedDuelActivity(params: {
  readonly redis: Redis;
  readonly duelId: string;
  readonly gameType: GameType;
  readonly winner: `0x${string}`;
  readonly prize: string;
  readonly log: Log;
  readonly feedDuel: FeedDuelSnapshot | undefined;
}): void {
  const { redis, duelId, gameType, winner, prize, log, feedDuel } = params;

  void recordResolvedDuelActivity(redis, {
    duelId,
    gameType,
    winner,
    loser: deriveLoser(winner, feedDuel),
    prize,
    blockNumber: log.blockNumber?.toString() ?? '',
    resolvedAt: blockTimestampToMs(log.blockTimestamp),
    txHash: log.transactionHash ?? '',
  }).catch(() => {
    // The function swallows its own errors; this catch is the belt to those
    // braces. A detached promise that rejects becomes an unhandled rejection,
    // and a best-effort feed is never worth taking the process down for.
  });
}
