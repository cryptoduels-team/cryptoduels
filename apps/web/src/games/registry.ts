import type { Icon } from '@phosphor-icons/react';
import {
  ArrowsDownUpIcon,
  CoinVerticalIcon,
  CrownIcon,
  DiceFiveIcon,
  GameControllerIcon,
  HandPeaceIcon,
} from '@phosphor-icons/react/dist/ssr';
import { chessPlugin } from '@/games/chess/config';
import { coinFlipPlugin } from '@/games/coin-flip/config';
import { dicePlugin } from '@/games/dice/config';
import { higherLowerPlugin } from '@/games/higher-lower/config';
import { pongPlugin } from '@/games/pong/config';
import { rockPaperScissorsPlugin } from '@/games/rock-paper-scissors/config';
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
/** Rock-Paper-Scissors — system-assigned instant game. */
export const ROCK_PAPER_SCISSORS_GAME_ID = 5 as const;

const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  [COIN_FLIP_GAME_ID]: coinFlipPlugin,
  [DICE_GAME_ID]: dicePlugin,
  [HIGHER_LOWER_GAME_ID]: higherLowerPlugin,
  [CHESS_GAME_ID]: chessPlugin,
  [PONG_GAME_ID]: pongPlugin,
  [ROCK_PAPER_SCISSORS_GAME_ID]: rockPaperScissorsPlugin,
});

export function getGame(gameType: number): GamePlugin | undefined {
  return REGISTRY[gameType];
}

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  [COIN_FLIP_GAME_ID]: CoinVerticalIcon,
  [DICE_GAME_ID]: DiceFiveIcon,
  [HIGHER_LOWER_GAME_ID]: ArrowsDownUpIcon,
  [CHESS_GAME_ID]: CrownIcon,
  [PONG_GAME_ID]: GameControllerIcon,
  [ROCK_PAPER_SCISSORS_GAME_ID]: HandPeaceIcon,
});

export function getGameIcon(gameId: number): Icon {
  return GAME_ICONS[gameId] ?? CoinVerticalIcon;
}
