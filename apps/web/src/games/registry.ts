import type { Icon } from '@phosphor-icons/react';
import {
  ArrowsDownUp,
  CoinVertical,
  Crown,
  DiceFive,
  GameController,
} from '@phosphor-icons/react/dist/ssr';
import { chessPlugin } from '@/games/chess/config';
import { coinFlipPlugin } from '@/games/coin-flip/config';
import { dicePlugin } from '@/games/dice/config';
import { higherLowerPlugin } from '@/games/higher-lower/config';
import { pongPlugin } from '@/games/pong/config';
import type { GamePlugin } from '@/games/types';

/**
 * Static game plugin registry keyed by gameType integer.
 * gameType MUST match GameResolver.sol — never reuse or skip IDs.
 *
 * Frozen at module load to prevent accidental mutation at runtime.
 */

/** Canonical game-type IDs. Must match the contract's `gameType` argument. */
export const COIN_FLIP_GAME_ID = 0 as const;
export const DICE_GAME_ID = 1 as const;
export const HIGHER_LOWER_GAME_ID = 2 as const;
export const CHESS_GAME_ID = 3 as const;
export const PONG_GAME_ID = 4 as const;

const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  [COIN_FLIP_GAME_ID]: coinFlipPlugin,
  [DICE_GAME_ID]: dicePlugin,
  [HIGHER_LOWER_GAME_ID]: higherLowerPlugin,
  [CHESS_GAME_ID]: chessPlugin,
  [PONG_GAME_ID]: pongPlugin,
});

export function getGame(gameType: number): GamePlugin | undefined {
  return REGISTRY[gameType];
}

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  [COIN_FLIP_GAME_ID]: CoinVertical,
  [DICE_GAME_ID]: DiceFive,
  [HIGHER_LOWER_GAME_ID]: ArrowsDownUp,
  [CHESS_GAME_ID]: Crown,
  [PONG_GAME_ID]: GameController,
});

export function getGameIcon(gameId: number): Icon {
  return GAME_ICONS[gameId] ?? CoinVertical;
}
