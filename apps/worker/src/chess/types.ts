/**
 * Chess game types — server-authoritative state for skill-based duels.
 *
 * The server owns the Chess instance, clock, and replay log.
 * Clients send move inputs; the server validates and broadcasts state.
 */

import type { Chess } from 'chess.js';

/** Single entry in the server-authoritative replay log. */
export interface ReplayEntry {
  /** UCI format move (e.g., "e2e4", "e7e8q" for promotion) */
  move: string;
  /** FEN position after the move */
  fen: string;
  /** Server timestamp in milliseconds */
  timestamp: number;
}

/** Full server-side state for an active chess game. */
export interface ChessGameState {
  duelId: bigint;
  chess: Chess;
  whiteAddress: `0x${string}`;
  blackAddress: `0x${string}`;
  whiteTimeMs: number;
  blackTimeMs: number;
  lastMoveTimestamp: number;
  replayLog: ReplayEntry[];
  drawOfferedBy: `0x${string}` | null;
  startedAt: number;
  /** True if one player is the bot (affects bot scheduling). */
  isBot: boolean;
  /** Game lifecycle status. Prevents moves on games being resolved. */
  status?: 'active' | 'resolving' | 'resolved';
}

/** Reason a chess game ended — maps to on-chain resolution. */
export type ChessEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'timeout'
  | 'resign'
  | 'draw_agreement'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fifty_moves';

/** Result of a completed chess game — passed to the resolution callback. */
export interface ChessGameResult {
  duelId: bigint;
  /** Winning address, or null for draws. */
  winner: `0x${string}` | null;
  reason: ChessEndReason;
  replayLog: ReplayEntry[];
}
