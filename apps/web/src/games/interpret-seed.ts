import type { GameResult } from './types';

import { interpretResult as coinFlipResolve } from './coin-flip/resolver';
import { interpretResult as diceResolve } from './dice/resolver';
import { interpretResult as higherLowerResolve } from './higher-lower/resolver';

const COIN_FLIP = 0;
const DICE = 1;
const HIGHER_LOWER = 2;

/**
 * Unified seed interpreter — dispatches to the correct game resolver by gameType.
 *
 * @security PARITY: Each delegate MUST produce identical results to GameResolver.sol.
 * @throws Error if gameType is unknown.
 */
export function interpretSeed(
  seed: bigint,
  gameType: number,
  players: [string, string],
  choices?: Readonly<Record<`0x${string}`, string>>,
): GameResult {
  switch (gameType) {
    case COIN_FLIP:
      return coinFlipResolve(seed, players, choices);
    case DICE:
      return diceResolve(seed, players);
    case HIGHER_LOWER:
      return higherLowerResolve(seed, players);
    default:
      throw new Error(`Unknown gameType: ${gameType}`);
  }
}
