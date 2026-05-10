import { Chess } from 'chess.js';
import type { GameResult } from '@/games/types';

/**
 * Pure reducer for ChessGame UI state. Extracted to satisfy
 * react-doctor `prefer-useReducer` and to make state transitions
 * unit-testable without React.
 *
 * Scope: only state owned by the ChessGame component itself. The actual
 * `chess.js` instance lives in a ref in the component (it is mutable and
 * does not fit a pure reducer). The reducer holds the FEN snapshot the UI
 * renders, plus the orthogonal flags (gameOver, draw offers, confirm-resign).
 */

export type ChessGameOverReason = 'checkmate' | 'timeout' | 'resign' | 'draw' | 'stalemate';

// Set<string> instead of readonly array — Set.has() takes a plain `string`,
// avoiding the `as readonly string[]` cast that .includes() would force.
const CHESS_GAME_OVER_REASONS: ReadonlySet<string> = new Set<ChessGameOverReason>([
  'checkmate',
  'timeout',
  'resign',
  'draw',
  'stalemate',
]);

/**
 * Validate a server-provided reason string against the canonical union.
 * Falls back to 'draw' (neutral, non-claiming) if the server sends a value
 * outside the contract — that way the UI never shows a misleading label,
 * the duel still ends, and the GameResult payload still controls the
 * winner determination.
 */
export function parseChessGameOverReason(input: string): ChessGameOverReason {
  return CHESS_GAME_OVER_REASONS.has(input) ? (input as ChessGameOverReason) : 'draw';
}

export interface ChessGameState {
  /** Latest FEN that drives ChessBoard rendering. */
  fen: string;
  /** Last move as `{from, to}` in algebraic squares — null at game start. */
  lastMove: { from: string; to: string } | null;
  /** True once the duel has ended (any reason). Idempotent — never flips back. */
  gameOver: boolean;
  /** Human-readable reason rendered in the game-over badge. */
  gameOverReason: ChessGameOverReason | null;
  /** Result payload forwarded to the parent's onGameOver callback. */
  pendingResult: GameResult | null;
  /** "Click resign once → confirm" two-step UX flag. */
  confirmResign: boolean;
  /** Local player has just sent a draw offer; UI disables the button. */
  drawOffered: boolean;
  /** Opponent has offered a draw; UI swaps Offer → Accept. */
  opponentOfferedDraw: boolean;
}

export const initialChessGameState: ChessGameState = {
  fen: new Chess().fen(),
  lastMove: null,
  gameOver: false,
  gameOverReason: null,
  pendingResult: null,
  confirmResign: false,
  drawOffered: false,
  opponentOfferedDraw: false,
};

export type ChessGameAction =
  | { type: 'MOVE_APPLIED'; fen: string; lastMove: { from: string; to: string } }
  | { type: 'GAME_OVER'; reason: ChessGameOverReason; result: GameResult }
  | { type: 'CONFIRM_RESIGN_TOGGLE' }
  | { type: 'DRAW_OFFERED' }
  | { type: 'OPPONENT_OFFERED_DRAW'; offered: boolean };

export function chessGameReducer(state: ChessGameState, action: ChessGameAction): ChessGameState {
  switch (action.type) {
    case 'MOVE_APPLIED':
      // Any successful move clears stale resign/draw confirmations — committing
      // a move means the player chose to keep playing.
      return {
        ...state,
        fen: action.fen,
        lastMove: action.lastMove,
        confirmResign: false,
        drawOffered: false,
        opponentOfferedDraw: false,
      };
    case 'GAME_OVER':
      // Idempotent: first GAME_OVER wins. Subsequent calls are no-ops, returning
      // the SAME reference so React skips re-render and the parent's onGameOver
      // is not double-fired (the host component still keeps a resultSentRef
      // guard in case two pathways race the dispatch).
      if (state.gameOver) return state;
      return {
        ...state,
        gameOver: true,
        gameOverReason: action.reason,
        pendingResult: action.result,
      };
    case 'CONFIRM_RESIGN_TOGGLE':
      return { ...state, confirmResign: !state.confirmResign };
    case 'DRAW_OFFERED':
      return { ...state, drawOffered: true };
    case 'OPPONENT_OFFERED_DRAW':
      return { ...state, opponentOfferedDraw: action.offered };
    default:
      return state;
  }
}
