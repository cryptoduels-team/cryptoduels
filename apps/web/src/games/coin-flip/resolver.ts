import type { GameResult } from '@/games/types';

/**
 * Mirrors GameResolver.sol CoinFlip logic exactly.
 * seed % 2n === 0n → HEADS → player at index 0 wins.
 * seed % 2n === 1n → TAILS → player at index 1 wins.
 *
 * MUST produce identical results to the on-chain GameResolver for every seed.
 */
export function interpretResult(seed: bigint, players: [string, string]): GameResult {
  const isHeads = seed % 2n === 0n;

  const winnerId = isHeads ? players[0] : players[1];
  const loserId = isHeads ? players[1] : players[0];
  const winnerDisplay = isHeads ? 'HEADS' : 'TAILS';
  const loserDisplay = isHeads ? 'TAILS' : 'HEADS';

  return { winnerId, loserId, winnerDisplay, loserDisplay };
}
