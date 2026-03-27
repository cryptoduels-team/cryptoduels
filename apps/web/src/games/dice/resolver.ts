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
 * Extract re-roll display values from higher seed bits for tie animation.
 * These are purely visual — the actual winner is already decided by the tiebreaker.
 * The re-roll shows different numbers so the viewer sees a clear winner on round 2.
 *
 * Guarantees: p1Reroll !== p2Reroll (no second visual tie).
 */
export function extractRerollValues(seed: bigint): { p1Reroll: number; p2Reroll: number } {
  let p1 = Number(((seed >> 24n) % 6n) + 1n);
  let p2 = Number(((seed >> 32n) % 6n) + 1n);
  // Ensure reroll produces a visual winner (no second tie)
  if (p1 === p2) {
    p1 = p1 < 6 ? p1 + 1 : p1 - 1;
  }
  return { p1Reroll: p1, p2Reroll: p2 };
}

/**
 * Dice resolver — deterministic, mirrors on-chain logic.
 * Each player rolls 1d6. Higher number wins. Tie → tiebreaker from seed.
 *
 * @security PARITY: This resolver MUST produce identical results to GameResolver.sol.
 * When the contract is written, add a parity test. See docs/GAMES.md.
 */
export function interpretResult(
  seed: bigint,
  players: [string, string],
): GameResult {
  const { p1Roll, p2Roll } = extractRolls(seed);

  let winnerId: string;
  let loserId: string;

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
  };
}
