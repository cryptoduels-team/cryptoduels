/**
 * Cross-tier matching logic extracted from MatchmakingQueue.
 *
 * Provides the standalone `crossTierMatch` function that pairs players
 * from two adjacent tiers when no same-tier pair exists.
 *
 * @module cross-tier-match
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { MatchResult, PlayerEntry } from '../infra/interfaces.js';
import { pickRandomInstantGame } from './instant-game-picker.js';

/** Internal metadata stored in the inDuel map for a paired player. */
interface DuelEntry {
  readonly tierId: number;
  readonly gameType: GameType;
  readonly partner: string;
}

/** Mutable context required by cross-tier matching. */
export interface CrossTierMatchContext {
  readonly queues: Map<string, PlayerEntry[]>;
  readonly playerQueues: Map<string, string>;
  readonly matchedPlayers: Set<string>;
  readonly inDuel: Map<string, DuelEntry>;
}

export type PickGameFn = () => GameType;
export type LogFn = (event: string, data: Record<string, unknown>) => void;
export type QueueKeyFn = (tierId: number, gameType: GameType | undefined) => string;

/** Dependencies for the tiered matching seam. */
export interface TryMatchTieredDeps {
  readonly sameTierMatch: (tierId: number, gameType: GameType | undefined) => Promise<MatchResult | null>;
  readonly queueKey: QueueKeyFn;
  readonly pickGame: PickGameFn;
  readonly log: LogFn;
}

/**
 * Attempt a cross-tier match between two tiers.
 *
 * Takes the first eligible player from each tier's queue and pairs them.
 * Returns the match result with `{ crossTier: true }`, or null when either
 * side is empty.
 */
export function crossTierMatch(
  ctx: CrossTierMatchContext,
  primaryTierId: number,
  otherTierId: number,
  gameType: GameType | undefined,
  opts: { queueKey: QueueKeyFn; pickGame: PickGameFn; log: LogFn },
): MatchResult | null {
  const p1Key = opts.queueKey(primaryTierId, gameType);
  const p2Key = opts.queueKey(otherTierId, gameType);

  const p1Queue = ctx.queues.get(p1Key);
  const p2Queue = ctx.queues.get(p2Key);
  const p1 = p1Queue?.[0];
  const p2 = p2Queue?.[0];

  if (!p1 || !p2 || !p1Queue || !p2Queue) return null;

  const resolvedGameType: GameType = gameType ?? opts.pickGame();

  // Remove both players from their queues
  p1Queue.shift();
  p2Queue.shift();

  if (p1Queue.length === 0) ctx.queues.delete(p1Key);
  if (p2Queue.length === 0) ctx.queues.delete(p2Key);

  ctx.playerQueues.delete(p1.address);
  ctx.playerQueues.delete(p2.address);

  // Mark as in duel with partner reference for pair invariant
  ctx.matchedPlayers.add(p1.address);
  ctx.matchedPlayers.add(p2.address);
  ctx.inDuel.set(p1.address, {
    tierId: primaryTierId,
    gameType: resolvedGameType,
    partner: p2.address,
  });
  ctx.inDuel.set(p2.address, {
    tierId: primaryTierId,
    gameType: resolvedGameType,
    partner: p1.address,
  });

  opts.log('queue:cross-tier-matched', {
    player1: p1.address,
    player2: p2.address,
    tierId: primaryTierId,
    gameType: resolvedGameType,
  });

  return {
    player1: p1.address,
    player2: p2.address,
    tierId: primaryTierId,
    gameType: resolvedGameType,
    crossTier: true,
  };
}

/**
 * Tiered matching algorithm: same-tier fast path, then tier+1, then tier-1.
 *
 * Steps:
 *   1. Try same-tier first (fast path — no cross-tier needed)
 *   2. If no pair, try tier+1 cross-tier
 *   3. If no pair, try tier-1 cross-tier
 *   4. Returns null when no match found
 *
 * Returns a match with `{ crossTier: true }` on cross-tier matches, or
 * `{ crossTier: false }` on same-tier matches.
 */
export async function tryMatchTiered(
  ctx: CrossTierMatchContext,
  tierId: number,
  gameType: GameType | undefined,
  deps: TryMatchTieredDeps,
): Promise<MatchResult | null> {
  // 1. Try same-tier first (fast path — no cross-tier needed)
  const sameTier = await deps.sameTierMatch(tierId, gameType);
  if (sameTier) {
    return { ...sameTier, crossTier: false };
  }

  // 2. Try tier+1 cross-tier
  if (tierId < 6) {
    const cross = crossTierMatch(ctx, tierId, tierId + 1, gameType, {
      queueKey: deps.queueKey,
      pickGame: deps.pickGame,
      log: deps.log,
    });
    if (cross) return cross;
  }

  // 3. Try tier-1 cross-tier
  if (tierId > 1) {
    const cross = crossTierMatch(ctx, tierId, tierId - 1, gameType, {
      queueKey: deps.queueKey,
      pickGame: deps.pickGame,
      log: deps.log,
    });
    if (cross) return cross;
  }

  return null;
}
