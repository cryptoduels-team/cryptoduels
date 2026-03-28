import type { GameResult } from '../types';

/**
 * Map Pong game-over to GameResult format.
 * winnerDisplay/loserDisplay show the final scores.
 */
export function mapPongResult(
  winner: string,
  loser: string,
  winnerScore: number,
  loserScore: number,
): GameResult {
  return {
    winnerId: winner,
    loserId: loser,
    winnerDisplay: String(winnerScore),
    loserDisplay: String(loserScore),
    isTie: false, // Pong always has a winner (sudden death on tie)
  };
}
