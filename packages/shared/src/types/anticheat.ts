/** Move log entry for post-game analysis */
export interface MoveLogEntry {
  readonly move: string;
  readonly fen: string;
  readonly timestamp: number;
  readonly legalMoves: number;
  readonly isPlayer: boolean;
}

/** Result of timing analysis */
export interface TimingAnalysis {
  readonly cv: number;
  readonly suspicious: boolean;
  readonly playerMoveCount: number;
}

/** Result of engine correlation analysis (Phase 2 — Stockfish) */
export interface EngineAnalysis {
  readonly acpl: number;
  readonly stdcpl: number;
  readonly top1MatchRate: number;
  readonly top3MatchRate: number;
  readonly suspicionScore: number;
}

/** Combined anti-cheat verdict for a game */
export interface AntiCheatVerdict {
  readonly timing: TimingAnalysis;
  readonly engine?: EngineAnalysis; // null until Stockfish integration
  readonly flagged: boolean;
  readonly reason?: string;
}
