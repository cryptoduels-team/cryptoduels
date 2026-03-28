import type { GameResult } from '../types';

/**
 * Extract individual scores from VRF seed.
 *
 * Bit ranges (256-bit seed):
 *   - p1Value: bits 0–127   → (seed % 100) + 1          → 1-100
 *   - p2Value: bits 128–255 → ((seed >> 128) % 100) + 1 → 1-100
 *   - tiebreaker: bit 16    → (seed >> 16) % 2           → 0 or 1 (within low half, no overlap with >> 128)
 */
export function extractValues(seed: bigint): { p1Value: number; p2Value: number } {
  return {
    p1Value: Number((seed % 100n) + 1n),             // 1-100 (low 128 bits)
    p2Value: Number(((seed >> 128n) % 100n) + 1n),   // 1-100 (high 128 bits)
  };
}

/**
 * Higher/Lower resolver — deterministic, mirrors on-chain logic.
 * Each player gets a number 1-100. Higher number wins. Tie → tiebreaker from seed.
 *
 * @security PARITY: This resolver MUST produce identical results to GameResolver.sol.
 * Parity test required before mainnet — tracked in docs/PHASES.md.
 */
export function interpretResult(
  seed: bigint,
  players: [string, string],
): GameResult {
  const { p1Value, p2Value } = extractValues(seed);

  let winnerId: string;
  let loserId: string;
  const isTie = p1Value === p2Value;

  if (p1Value > p2Value) {
    winnerId = players[0];
    loserId = players[1];
  } else if (p2Value > p1Value) {
    winnerId = players[1];
    loserId = players[0];
  } else {
    // Tie: tiebreaker from higher seed bits
    const tieWinsP1 = (seed >> 16n) % 2n === 0n;
    winnerId = tieWinsP1 ? players[0] : players[1];
    loserId = tieWinsP1 ? players[1] : players[0];
  }

  const winnerValue = winnerId === players[0] ? p1Value : p2Value;
  const loserValue = winnerId === players[0] ? p2Value : p1Value;

  return {
    winnerId,
    loserId,
    winnerDisplay: String(winnerValue),
    loserDisplay: String(loserValue),
    isTie,
  };
}
