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
const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  0: coinFlipPlugin,
  1: dicePlugin,
  2: higherLowerPlugin,
  3: chessPlugin,
  4: pongPlugin,
});

export function getGame(gameType: number): GamePlugin | undefined {
  return REGISTRY[gameType];
}

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  0: CoinVertical,
  1: DiceFive,
  2: ArrowsDownUp,
  3: Crown,
  4: GameController,
});

export function getGameIcon(gameId: number): Icon {
  return GAME_ICONS[gameId] ?? CoinVertical;
}
