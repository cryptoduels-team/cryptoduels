/**
 * Practice mode domain types.
 *
 * Design invariants:
 *  - NO money fields (USDC, entry, prize, fee, txHash, amount).
 *  - NO casino terminology (bet, gamble, stake).
 *  - Player identifier: synthetic 'tú' (or wallet address if connected).
 *  - Opponent identifier: always 'máquina'.
 *  - Session state is purely ephemeral — not persisted on-chain.
 */

/** Three-phase lifecycle of a single practice session. */
export type PracticePhase = 'choosing' | 'playing' | 'result';

/** Ordered tuple of all valid phases — useful for runtime checks and tests. */
export const PRACTICE_PHASES: readonly PracticePhase[] = [
  'choosing',
  'playing',
  'result',
] as const;

/** Outcome of one completed practice game from the player's perspective. */
export type PracticeOutcome = 'win' | 'loss' | 'draw';

/**
 * Result of a completed practice game.
 *
 * `playerResult` and `opponentResult` are display strings sourced from the
 * game resolver (e.g. "Jaque mate", "6", "CARA") — never monetary values.
 */
export interface PracticeResult {
  outcome: PracticeOutcome;
  /** Human-readable label for the player's side, regardless of outcome (e.g. "CARA", "6", "Jaque mate"). */
  playerResult: string;
  /** Human-readable label for the opponent's side, regardless of outcome. */
  opponentResult: string;
}

/**
 * Supported game IDs for practice mode.
 * Mirrors GAME_META ids from @cryptoduels/shared — string literals for
 * decoupled import (avoids pulling in shared package at this layer).
 */
export type PracticeGameId =
  | 'coin-flip'
  | 'dice'
  | 'higher-lower'
  | 'chess'
  | 'pong';

/** Identifies which resolution strategy the game uses. */
export type GameResolutionMode = 'instant' | 'interactive';

/** Full state of an in-progress practice session. */
export type PracticeState =
  | { phase: 'choosing' }
  | { phase: 'playing'; gameId: PracticeGameId }
  | { phase: 'result'; gameId: PracticeGameId; result: PracticeResult };
