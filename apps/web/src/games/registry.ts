import type { GamePlugin } from '@/games/types';
import { coinFlipPlugin } from '@/games/coin-flip/config';

/**
 * Static game plugin registry keyed by gameType integer.
 * gameType MUST match GameResolver.sol — never reuse or skip IDs.
 */
const REGISTRY: Record<number, GamePlugin> = {
  0: coinFlipPlugin,
  // 1: dicePlugin  — added when Dice is implemented
  // 2: higherLowerPlugin  — added when Higher/Lower is implemented
};

export function getGame(gameType: number): GamePlugin | undefined {
  return REGISTRY[gameType];
}
