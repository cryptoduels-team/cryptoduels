import type { GameResult } from '../types';

type ChessEndReason = 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate';

/** Spanish labels for chess end reasons (UI strings). */
const REASON_LABELS: Record<string, string> = {
  checkmate: 'Jaque mate',
  timeout: 'Tiempo agotado',
  resign: 'Rendición',
  draw: 'Tablas',
  stalemate: 'Tablas (ahogado)',
};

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
  const label = REASON_LABELS[reason] ?? reason;

  if (winner === null) {
    return {
      winnerId: '',
      loserId: '',
      winnerDisplay: label,
      loserDisplay: label,
      isTie: true,
    };
  }

  return {
    winnerId: winner,
    loserId: loser,
    winnerDisplay: label,
    loserDisplay: label,
    isTie: false,
  };
}
