import type { GameResult } from '../types';

/**
 * Extract individual dice rolls from VRF seed.
 * Exported for potential use by animation or verification components.
 */
export function extractRolls(seed: bigint): { p1Roll: number; p2Roll: number } {
  return {
    p1Roll: Number((seed % 6n) + 1n),
    p2Roll: Number(((seed >> 8n) % 6n) + 1n),
  };
}

/**
 * Dice resolver — deterministic, mirrors on-chain logic.
 * Each player rolls 1d6. Higher number wins. Tie → tiebreaker from seed.
 *
 * @security PARITY: This resolver MUST produce identical results to GameResolver.sol.
 * When the contract is written, add a parity test. See docs/product/GAMES.md.
 */
export function interpretResult(seed: bigint, players: [string, string]): GameResult {
  const { p1Roll, p2Roll } = extractRolls(seed);

  let winnerId: string;
  let loserId: string;
  const isTie = p1Roll === p2Roll;

  if (p1Roll > p2Roll) {
    winnerId = players[0];
    loserId = players[1];
  } else if (p2Roll > p1Roll) {
    winnerId = players[1];
    loserId = players[0];
  } else {
    // Tie: tiebreaker from higher seed bits
    const tieWinsP1 = (seed >> 16n) % 2n === 0n;
    winnerId = tieWinsP1 ? players[0] : players[1];
    loserId = tieWinsP1 ? players[1] : players[0];
  }

  const winnerRoll = winnerId === players[0] ? p1Roll : p2Roll;
  const loserRoll = winnerId === players[0] ? p2Roll : p1Roll;

  return {
    winnerId,
    loserId,
    winnerDisplay: String(winnerRoll),
    loserDisplay: String(loserRoll),
    isTie,
  };
}
