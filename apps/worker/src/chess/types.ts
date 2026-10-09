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

/** Draw reasons — no winner, escrow returned. */
export const DRAW_REASONS = [
  'stalemate',
  'draw_agreement',
  'insufficient_material',
  'threefold_repetition',
  'fifty_moves',
] as const;
/** Win reasons — one player takes the prize pool. */
export const WIN_REASONS = ['checkmate', 'timeout', 'resign'] as const;

export type DrawReason = (typeof DRAW_REASONS)[number];
export type WinReason = (typeof WIN_REASONS)[number];
export type ChessEndReason = DrawReason | WinReason;

/** Result of a completed chess game — discriminated union on winner field. */
export type ChessGameResult =
  | { duelId: bigint; winner: `0x${string}`; reason: WinReason; replayLog: ReplayEntry[] }
  | { duelId: bigint; winner: null; reason: DrawReason; replayLog: ReplayEntry[] };

/**
 * Extended game-end payload — includes player addresses and bot flag
 * so downstream consumers (anti-cheat wiring) have the full context
 * without needing to reconstruct it from the game state.
 *
 * Note: ChessGameEndPayload is NOT a subtype of ChessGameResult (TypeScript
 * does not allow extending a union with an interface). Callers who need the
 * base ChessGameResult can pick the discriminant fields: duelId, winner, reason, replayLog.
 */
export interface ChessGameEndPayload {
  duelId: bigint;
  winner: `0x${string}` | null;
  reason: ChessEndReason;
  replayLog: ReplayEntry[];
  /** Address of the white player. */
  whiteAddress: `0x${string}`;
  /** Address of the black player. */
  blackAddress: `0x${string}`;
  /** True if the game involved the bot (analysis must skip). */
  isBot: boolean;
}

/** Read-only snapshot of a chess game for WS command handlers. */
export interface ChessGameSnapshot {
  readonly duelId: bigint;
  readonly whiteAddress: `0x${string}`;
  readonly blackAddress: `0x${string}`;
  readonly fen: string;
  readonly whiteTimeMs: number;
  readonly blackTimeMs: number;
  readonly turn: 'w' | 'b';
  readonly drawOfferedBy: `0x${string}` | null;
  readonly isBot: boolean;
  readonly status: 'active' | 'resolving' | 'resolved' | undefined;
}
