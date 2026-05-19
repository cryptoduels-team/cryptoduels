/**
 * Shared helper for resolving an instant-mode game type at pair time.
 *
 * Matchmaking design intent (`packages/shared/src/types/duel.ts:21`):
 *   "All instant game types — unified into a single queue."
 *
 * When a client sends `queue:join` without a `gameType` (instant mode —
 * "Juegos rápidos"), the worker keeps both players in the same logical
 * bucket and assigns a concrete `GameType` ONCE per pair at `tryMatch` time.
 *
 * Previously `pickRandomInstantGame` lived in `ws/commands/join-queue.ts`
 * and was called per-player BEFORE addPlayer, which meant Player A and
 * Player B could land in different queues with ~67% probability of never
 * matching (engram #1681 — tech-debt/integration-matchmaking-not-pairing).
 *
 * Now both `MatchmakingQueue` (in-memory) and `RedisMatchmakingQueue`
 * call this helper from inside `tryMatch` when the queue's `gameType` is
 * `undefined`. The result is symmetric for both players in the pair.
 */

import crypto from 'node:crypto';
import { type GameType, INSTANT_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';

/** Sentinel string used as queue-key suffix when gameType is undefined. */
export const INSTANT_QUEUE_KEY_SUFFIX = 'instant';

/** Picks a random instant game type using crypto-safe randomness. */
export function pickRandomInstantGame(): GameType {
  const idx = crypto.randomInt(INSTANT_GAME_TYPES.length);
  const picked = INSTANT_GAME_TYPES[idx];
  if (picked === undefined) {
    throw new Error('pickRandomInstantGame: INSTANT_GAME_TYPES is empty');
  }
  return picked;
}

/** Returns the queue-key suffix for the given gameType (sentinel for instant). */
export function queueGameSuffix(gameType: GameType | undefined): string {
  return gameType === undefined ? INSTANT_QUEUE_KEY_SUFFIX : String(gameType);
}

/** Parses the stored gameType field — `'instant'` literal returns undefined. */
export function parseStoredGameType(raw: string | undefined): GameType | undefined {
  if (raw === undefined || raw === INSTANT_QUEUE_KEY_SUFFIX) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? (n as GameType) : undefined;
}
