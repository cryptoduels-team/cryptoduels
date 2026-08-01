/**
 * Shared matchmaking step-definition helpers (C1).
 *
 * Single source of truth for the game-type string → GameType mapping used
 * by the queue-ops and validation step definitions.
 *
 * @module matchmaking-shared
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';

/** Game name (feature text) → numeric GameType. */
export const GAME_TYPE_MAP: Readonly<Record<string, GameType>> = Object.freeze({
  Pong: 4,
  Dice: 1,
  Chess: 3,
  CoinFlip: 0,
  HigherLower: 2,
} as const);

/**
 * Resolve a game-type string from a feature step to the engine value.
 * 'instant' or empty → undefined (instant bucket). Unknown names → undefined.
 */
export function resolveGameType(gameTypeStr: string | undefined): GameType | undefined {
  if (!gameTypeStr || gameTypeStr === 'instant') return undefined;
  return GAME_TYPE_MAP[gameTypeStr];
}
