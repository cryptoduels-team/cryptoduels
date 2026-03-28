import type { GamePlugin } from '@/games/types';
import type { Icon } from '@phosphor-icons/react';
import { CoinVertical, DiceFive, ArrowsDownUp } from '@phosphor-icons/react/dist/ssr';
import { coinFlipPlugin } from '@/games/coin-flip/config';
import { dicePlugin } from '@/games/dice/config';
import { higherLowerPlugin } from '@/games/higher-lower/config';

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
});

export function getGame(gameType: number): GamePlugin | undefined {
  return REGISTRY[gameType];
}

export const GAME_ICONS: Readonly<Record<number, Icon>> = Object.freeze({
  0: CoinVertical,
  1: DiceFive,
  2: ArrowsDownUp,
});

export function getGameIcon(gameId: number): Icon {
  return GAME_ICONS[gameId] ?? CoinVertical;
}
