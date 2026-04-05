import type { GameResult } from '../types';

type ChessEndReason = 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate';

/** Spanish labels for chess end reasons — winner perspective (UI strings). */
const WINNER_LABELS: Record<string, string> = {
  checkmate: 'Jaque mate',
  timeout: 'Tiempo agotado',
  resign: 'Rival se rindió',
  draw: 'Tablas',
  stalemate: 'Tablas (ahogado)',
};

/** Spanish labels for chess end reasons — loser perspective (UI strings). */
const LOSER_LABELS: Record<string, string> = {
  checkmate: 'Derrotado',
  timeout: 'Sin tiempo',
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
  const winLabel = WINNER_LABELS[reason] ?? reason;
  const loseLabel = LOSER_LABELS[reason] ?? reason;

  if (winner === null) {
    // Draws use the same label on both sides
    return {
      winnerId: '',
      loserId: '',
      winnerDisplay: winLabel,
      loserDisplay: winLabel,
      isTie: true,
    };
  }

  return {
    winnerId: winner,
    loserId: loser,
    winnerDisplay: winLabel,
    loserDisplay: loseLabel,
    isTie: false,
  };
}
