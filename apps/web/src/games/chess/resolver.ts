import type { GameResult } from '../types';

type ChessEndReason = 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate';

/**
 * Maps a chess game-over result to the standard GameResult format.
 *
 * For decisive results (checkmate, timeout, resign): winner and loser are set.
 * For draws (draw, stalemate): winnerId/loserId are empty, isTie is true.
 *
 * @param winner - Address of the winning player, or null for draws.
 * @param loser  - Address of the losing player (ignored for draws).
 * @param reason - How the game ended.
 */
export function mapChessResult(
  winner: string | null,
  loser: string,
  reason: ChessEndReason,
): GameResult {
  if (winner === null) {
    return {
      winnerId: '',
      loserId: '',
      winnerDisplay: reason,
      loserDisplay: reason,
      isTie: true,
    };
  }

  return {
    winnerId: winner,
    loserId: loser,
    winnerDisplay: reason,
    loserDisplay: reason,
    isTie: false,
  };
}
