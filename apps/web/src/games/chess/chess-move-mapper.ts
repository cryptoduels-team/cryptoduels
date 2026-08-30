import type { Chess, Square } from 'chess.js';

/** Legal move target consumed by ChessBoard: dot when isCapture is false, ring when true. */
export interface MoveTarget {
  to: string;
  isCapture: boolean;
}

/**
 * Map the legal moves of the piece on `square` to board move-indicator targets.
 *
 * A move is rendered as a capture ring only when it takes a piece that is
 * actually standing on the target square. En passant reports `captured` in
 * chess.js but the target square is visually empty, so it maps to a dot.
 */
export function mapMoveTargets(_game: InstanceType<typeof Chess>, _square: Square): MoveTarget[] {
  return [];
}
