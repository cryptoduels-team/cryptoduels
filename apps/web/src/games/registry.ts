import type { GamePlugin } from '@/games/types';
import { coinFlipPlugin } from '@/games/coin-flip/config';

/**
 * Static game plugin registry keyed by gameType integer.
 * gameType MUST match GameResolver.sol — never reuse or skip IDs.
 *
 * Frozen at module load to prevent accidental mutation at runtime.
 */
const REGISTRY: Readonly<Record<number, GamePlugin>> = Object.freeze({
  0: coinFlipPlugin,
  // 1: dicePlugin  — added when Dice is implemented
  // 2: higherLowerPlugin  — added when Higher/Lower is implemented
});

export function getGame(gameType: number): GamePlugin | undefined {
  return REGISTRY[gameType];
}
