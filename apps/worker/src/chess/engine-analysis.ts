/**
 * Engine-analysis orchestrator — turns a UCI move list into centipawn-loss
 * inputs for the post-game engine-detection pipeline.
 *
 * ── Architecture ─────────────────────────────────────────────────────────
 * This module owns the UCI protocol conversation with Stockfish.  It does
 * NOT log (the caller adds game context), does NOT queue post-game work,
 * and does NOT schedule or retry — it either returns a complete result or
 * throws a typed error.
 *
 * ── Dual-pass per ply (sign convention) ──────────────────────────────────
 * For each ply the engine is searched twice:
 *
 *   1. **Best-eval pass** — `position <base> moves <moves before this ply>`
 *      (the `moves` clause is omitted when the prefix is empty) `go nodes N` →
 *      pick the engine's final best-score at the position BEFORE the ply.
 *
 *   2. **Played-eval pass** — the same base with the prefix extended by the
 *      played move (`position <base> moves <... this ply>`), then `go nodes N`
 *      → pick the engine's final best-score at the position AFTER the ply,
 *      then **negate** it.
 *
 *      Both `position` commands are built from the SAME base plus a cumulative
 *      move prefix, so the engine replays the game itself and no board state
 *      has to be kept in sync with the protocol.  (`chess.js` is used only to
 *      validate that each played move is legal.)
 *
 *      Negation brings the score back to the mover's perspective: the
 *      engine always scores from the side-to-move's view; the played-move
 *      position was evaluated from the opponent's perspective, so negating
 *      it tells us what the new position means for whoever just moved.
 *
 *      Both scores are now in the **mover's perspective** (positive =
 *      good for the side that just moved; negative = bad).
 *
 *   `loss[i] = clamp(bestEvals[i] - playedEvals[i], 0, MATE_CP_BOUND)`
 *
 *   A positive loss means the played move was worse than the engine's best
 *   move.  Clamped to [0, MATE_CP_BOUND] because search-path noise can
 *   briefly flip an eval, and the cap prevents mate-vs-mate deltas from
 *   exceeding the metric pipeline's universe.
 *   (MATE_CP_BOUND = 5000, imported from `uci-response-parser`.)
 *
 * ── Abort semantics ──────────────────────────────────────────────────────
 * The caller supplies `maxAnalysisMs`.  If the elapsed wall-clock time
 * since `analyzeGameWithEngine` was called exceeds this budget, analysis
 * aborts immediately (typed error) and the process is disposed.  The caller
 * should treat this as a transient failure: retry with lower `nodesPerMove`
 * or skip the game entirely.  Partial `lossesCp` arrays are never returned
 * on error — the consumer must never see them.
 *
 * ── Per-side attribution ─────────────────────────────────────────────────
 * `lossesCpBySide`, `metricsBySide`, and `verdictBySide` break the game
 * result into white (even ply indices 0,2,4…) and black (odd 1,3,5…).
 * A side with zero moves produces a not-suspect verdict with reason
 * "insufficient moves" and a neutral metrics snapshot (moves: 0).
 */

import { Chess } from 'chess.js';

import {
  computeMoveMetrics,
  type EngineDetectionConfig,
  type EngineDetectionVerdict,
  evaluateEngineDetection,
  type MoveMetrics,
} from './engine-metrics.js';
import type { IStockfishProcess } from './stockfish-process.js';
import { computeLossesCp, pickFinalScore } from './uci-response-parser.js';

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * Dependency surface injected so tests can supply a scripted fake engine.
 *
 * `createProcess()` may throw or return a process whose methods reject — the
 * caller should handle these before invoking the analysis.
 */
export interface EngineAnalysisDeps {
  createProcess(): IStockfishProcess;
  config: EngineDetectionConfig;
  nodesPerMove: number;
  maxAnalysisMs: number;
}

/**
 * Input for an engine analysis run.
 *
 * `fen` — the starting position in FEN format.  Omitted games begin at
 * `startpos` (standard opening).  Supplying a custom FEN is useful when
 * analysing a mid-game fragment or replay.
 */
export interface GameInput {
  moves: readonly string[];
  fen?: string;
}

/**
 * Full result from an engine analysis run.
 */
export interface EngineAnalysisResult {
  /** Per-ply centipawn loss, one value per move played. */
  lossesCp: number[];
  /** Computed metrics (acpl, stdCpl, cv). */
  metrics: MoveMetrics;
  /** Engine-detection verdict (post-game signal, NEVER a ban). */
  verdict: EngineDetectionVerdict;
  /** Total plies analysed (equals `moves.length`). */
  plies: number;

  // ── Per-side attribution ───────────────────────────────────────────
  /** Centipawn loss split by side: white (even ply indices), black (odd). */
  lossesCpBySide: { white: readonly number[]; black: readonly number[] };
  /** Metrics computed per-side (empty-side → not-suspect verdict). */
  metricsBySide: { white: MoveMetrics; black: MoveMetrics };
  /** Per-side engine-detection verdict. */
  verdictBySide: { white: EngineDetectionVerdict; black: EngineDetectionVerdict };
}

// ── Per-side attribution helpers ─────────────────────────────────────────

/**
 * Split a centipawn-loss array by side: even ply indices → white, odd → black.
 * Ply 0 is White's first move, ply 1 is Black's, etc.
 */
function splitBySide(lossesCp: readonly number[]): {
  white: readonly number[];
  black: readonly number[];
} {
  const white: number[] = [];
  const black: number[] = [];
  for (let i = 0; i < lossesCp.length; i++) {
    if (i % 2 === 0) white.push(lossesCp[i]);
    else black.push(lossesCp[i]);
  }
  return { white, black };
}

/**
 * Compute metrics for a side.  Throws if the side has zero moves
 * (caller must guard before calling).
 */
function computeSideMetrics(
  lossesCp: readonly number[],
  config: EngineDetectionConfig,
): {
  metrics: MoveMetrics;
  verdict: EngineDetectionVerdict;
} {
  const metrics = computeMoveMetrics(lossesCp);
  return {
    metrics,
    verdict: evaluateEngineDetection(metrics, config),
  };
}

/**
 * Neutral metrics for a side that has zero moves.  Never throws; the caller
 * must not pass an empty array to `computeMoveMetrics`.
 */
const EMPTY_SIDE_METRICS: MoveMetrics = { moves: 0, acpl: 0, stdCpl: 0, cv: null };

// ── Typed error ────────────────────────────────────────────────────────────

/**
 * Thrown when the total analysis time budget is exhausted before all plies
 * are analysed.
 *
 * The process is disposed before rejection so the caller never holds a
 * leaked engine process.  The caller should retry with lower
 * `nodesPerMove` or skip the game.
 */
export class AnalysisTimeoutError extends Error {
  override name = 'AnalysisTimeoutError';
  readonly elapsedMs: number;
  constructor(elapsedMs: number) {
    super(`Analysis time budget exceeded (${elapsedMs} ms)`);
    this.elapsedMs = elapsedMs;
  }
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Analyse a game's move list against Stockfish and return centipawn-loss
 * inputs for the engine-detection pipeline.
 *
 * Throws a typed error (never swallows):
 * - `AnalysisTimeoutError` when the time budget is exhausted mid-game.
 *   The process is disposed before rejection.
 * - The engine driver may throw `EngineTimeout`, `EngineExited`, or
 *   `EngineUnavailable` — these propagate as-is (no partial results).
 * - `Error` when `pickFinalScore` returns `undefined` on a ply (no score
 *   found on the engine's search line).
 *
 * **IMPORTANT**: the caller owns all logging.  This module emits no logs.
 */
export function analyzeGameWithEngine(
  deps: EngineAnalysisDeps,
  input: GameInput,
): Promise<EngineAnalysisResult> {
  const { createProcess, config, nodesPerMove, maxAnalysisMs } = deps;

  // Validate input before spawning any process.
  if (!input.moves || input.moves.length === 0) {
    return Promise.reject(new Error('analyzeGameWithEngine: moves must be a non-empty array'));
  }

  // The absolute deadline — all plies must complete before this.
  const startTime = performance.now();
  const bestEvals: number[] = new Array(input.moves.length);
  const playedEvals: number[] = new Array(input.moves.length);

  // Create the engine process via injected factory (allows scripted test fakes).
  const process = createProcess();

  // Tracks the run's own failure so cleanup can neither mask it with a
  // disposal error nor silently swallow the disposal error.
  let runFailure: unknown;
  let disposeFailure: unknown;
  let result: EngineAnalysisResult | undefined;

  return (async () => {
    try {
      // ── Start the engine process ─────────────────────────────────
      // `start()` is what spawns the binary; sending a command before it
      // would either throw or rely on undocumented lazy spawning.  Tests
      // use fakes that enforce this ordering, so a missing start fails
      // loudly here instead of hanging a production analysis.
      await process.start();

      // ── UCI handshake ────────────────────────────────────────────
      await process.send('uci');
      const uciokLines = await process.readUntil((line) => line.includes('uciok'));
      const hasUciok = uciokLines.some((l) => l.includes('uciok'));
      if (!hasUciok) {
        throw new Error('Engine handshake failed: did not receive "uciok"');
      }

      await process.send('isready');
      const readyokLines = await process.readUntil((line) => line.includes('readyok'));
      const hasReadyok = readyokLines.some((l) => l.includes('readyok'));
      if (!hasReadyok) {
        throw new Error('Engine handshake failed: did not receive "readyok"');
      }

      // Build ONE board outside the loop — used only for legality
      // validation of each played move.  The UCI protocol itself is
      // driven entirely from the base FEN and the move prefix.
      const board = new Chess(input.fen ?? 'startpos');

      // Base position specifier, defined once (startpos or fen <fen>).
      const base = input.fen ? `fen ${input.fen}` : 'startpos';

      // ── Dual-pass per ply ────────────────────────────────────────
      for (let i = 0; i < input.moves.length; i++) {
        const move = input.moves[i];

        // Check time budget before starting the next ply.
        const elapsed = performance.now() - startTime;
        if (elapsed >= maxAnalysisMs) {
          throw new AnalysisTimeoutError(Math.round(elapsed));
        }

        const prefix = input.moves.slice(0, i);
        const prefixMoves = prefix.length === 0 ? '' : ` moves ${prefix.join(' ')}`;

        // --- Pass 1: evaluate current position (before move i) ---
        await process.send(`position ${base}${prefixMoves}`);
        await process.send(`go nodes ${nodesPerMove}`);
        const bestLines = await process.readUntil((line) => line.startsWith('bestmove '));
        const bestScore = pickFinalScore(bestLines);
        if (bestScore === undefined) {
          throw new Error(
            `Engine returned no score on ply ${i + 1} (best-line search found no eval)`,
          );
        }
        bestEvals[i] = bestScore;

        // Validate the move is legal on the board (outside protocol
        // commands — the UCI position string is built independently).
        try {
          board.move(move);
        } catch {
          throw new Error(`Engine analysis failed: move "${move}" is illegal at ply ${i + 1}`);
        }

        // --- Pass 2: evaluate position AFTER move i ---
        await process.send(`position ${base} moves ${[...prefix, move].join(' ')}`);
        await process.send(`go nodes ${nodesPerMove}`);
        const playedLines = await process.readUntil((line) => line.startsWith('bestmove '));
        const playedScore = pickFinalScore(playedLines);
        if (playedScore === undefined) {
          throw new Error(
            `Engine returned no score on ply ${i + 1} played-move (best-line search found no eval)`,
          );
        }

        // Negate: engine scores from side-to-move's view at the new
        // position; negating brings it back to the mover's perspective.
        playedEvals[i] = -playedScore;
      }

      // ── Compute losses, metrics, verdict ─────────────────────────
      const lossesCp = computeLossesCp(bestEvals, playedEvals);
      const metrics = computeMoveMetrics(lossesCp);
      const verdict = evaluateEngineDetection(metrics, config);

      // ── Per-side attribution ─────────────────────────────────────
      // Split by ply parity: white (even indices), black (odd indices).
      const { white, black } = splitBySide(lossesCp);

      // Compute per-side metrics & verdict (guard: a side with zero plies
      // has not moved and cannot be assessed — no throw, no fabrication).
      let whiteSide: { metrics: MoveMetrics; verdict: EngineDetectionVerdict };
      let blackSide: { metrics: MoveMetrics; verdict: EngineDetectionVerdict };

      if (white.length === 0) {
        whiteSide = {
          metrics: EMPTY_SIDE_METRICS,
          verdict: {
            engineSuspected: false,
            reasons: ['White has no moves — insufficient moves'],
          },
        };
      } else {
        whiteSide = computeSideMetrics(white, config);
      }

      if (black.length === 0) {
        blackSide = {
          metrics: EMPTY_SIDE_METRICS,
          verdict: {
            engineSuspected: false,
            reasons: ['Black has no moves — insufficient moves'],
          },
        };
      } else {
        blackSide = computeSideMetrics(black, config);
      }

      result = {
        lossesCp,
        metrics,
        verdict,
        plies: lossesCp.length,
        lossesCpBySide: { white, black },
        metricsBySide: { white: whiteSide.metrics, black: blackSide.metrics },
        verdictBySide: { white: whiteSide.verdict, black: blackSide.verdict },
      };
    } catch (runError) {
      runFailure = runError;
      throw runError;
    } finally {
      // Unconditional cleanup: dispose even when a ply throws.  Nothing is
      // thrown from here — a rejection inside `finally` would overwrite the
      // control flow above.  The outcome is decided after cleanup instead.
      try {
        await process.dispose();
      } catch (disposeError) {
        disposeFailure = disposeError;
        // A run failure stays the error the caller sees; the cleanup failure
        // travels with it rather than replacing it.
        if (runFailure instanceof Error && runFailure.cause === undefined) {
          runFailure.cause = disposeError;
        }
      }
    }

    // A leaked engine process is a real failure, so it surfaces when the run
    // itself succeeded; it is never swallowed.
    if (disposeFailure !== undefined) throw disposeFailure;
    if (result === undefined) {
      throw new Error('analyzeGameWithEngine: no result and no failure recorded');
    }
    return result;
  })();
}
