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
 *
 * Server contract drift IS reported via structured log so engineering can
 * notice when the worker emits a new reason variant the frontend hasn't
 * been updated for. Without the log, drift is invisible (every unknown
 * reason silently maps to "Tablas").
 */
export function parseChessGameOverReason(input: string): ChessGameOverReason {
  if (CHESS_GAME_OVER_REASONS.has(input)) {
    return input as ChessGameOverReason;
  }
  console.error(
    JSON.stringify({
      action: 'chess:contract_drift',
      field: 'reason',
      received: input,
      fallback: 'draw',
    }),
  );
  return 'draw';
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
  | { type: 'FEN_RESYNCED'; fen: string }
  | { type: 'GAME_OVER'; reason: ChessGameOverReason; result: GameResult }
  | { type: 'CONFIRM_RESIGN_TOGGLE' }
  | { type: 'DRAW_OFFERED' }
  | { type: 'OPPONENT_OFFERED_DRAW' };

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
    case 'FEN_RESYNCED':
      // Server forced a position resync (illegal-move rejection / desync recovery).
      // lastMove is intentionally NOT cleared here — the previously highlighted
      // move on the board may still be the last legitimate move. Same UX flag
      // reset as MOVE_APPLIED because the board state is back at a checkpoint.
      return {
        ...state,
        fen: action.fen,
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
      // Always sets to true. The flag is cleared implicitly by MOVE_APPLIED
      // and FEN_RESYNCED — no producer ever needs to dispatch a "clear"
      // explicitly, so the action carries no payload.
      return { ...state, opponentOfferedDraw: true };
    default:
      return state;
  }
}
