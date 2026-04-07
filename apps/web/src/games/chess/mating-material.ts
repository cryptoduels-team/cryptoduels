import type { Chess } from 'chess.js';

/**
 * Check if the given color has sufficient material to deliver checkmate.
 * FIDE rule: if your opponent's clock runs out but you cannot checkmate
 * by any legal sequence of moves, the result is a draw (not a win).
 *
 * Insufficient: K alone, K+B, K+N. Sufficient: any Q/R/P, or 2+ minor pieces.
 */
export function hasMatingMaterial(game: InstanceType<typeof Chess>, color: 'w' | 'b'): boolean {
  const board = game.board();
  const pieces: string[] = [];

  for (const row of board) {
    for (const sq of row) {
      if (sq && sq.color === color && sq.type !== 'k') {
        pieces.push(sq.type);
      }
    }
  }

  if (pieces.length === 0) return false;
  if (pieces.some((p) => p === 'q' || p === 'r' || p === 'p')) return true;
  if (pieces.length >= 2) return true;
  return false;
}
