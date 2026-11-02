/**
 * Engine-detection metrics — pure, deterministic, zero I/O.
 *
 * Computes centipawn-loss statistics from a sequence of per-move CPL values
 * and evaluates engine-consistency verdicts using configurable thresholds.
 *
 * THIS IS A POST-GAME SIGNAL ONLY. It is never a ban, never a fund action,
 * and never a final accusation. `anti-cheat-multigame.ts` is the intended
 * consumer of the `engineSuspected` token — that wiring lands in a later
 * increment; only then, and together with a human review loop, is any
 * enforcement action decided.
 *
 * ── Input contract ──────────────────────────────────────────────────────
 * `lossesCp[i]` is the **non-negative** centipawn loss of the move actually
 * played by the player under analysis, computed from the mover's perspective.
 * Sign normalisation is the caller's job — the engine analyzer (which
 * compares each move to Stockfish's best move) lands in a later increment.
 *
 * WARN: a sign error here silently inverts every metric. If the caller
 * passes gains as losses, acpl drops towards zero and stdCpl may collapse,
 * producing false-engine signals.
 */

// ── Types ───────────────────────────────────────────────────────────────

/**
 * Thresholds that govern engine-consistency detection.
 *
 * All centipawn thresholds use centipawns (1 cp = 0.01 pawn).
 *
 * - `stdCplThreshold` — population standard-deviation ceiling. Engine play
 *   shows unusually tight consistency.
 * - `cvThreshold` — coefficient-of-variation ceiling. Same signal from a
 *   relative-magnitude perspective (stdCpl / acpl).
 * - `minMovesForAnalysis` — games shorter than this are statistical noise
 *   and will never be flagged.
 */
export interface EngineDetectionConfig {
  stdCplThreshold: number;
  cvThreshold: number;
  minMovesForAnalysis: number;
}

/**
 * Computed metrics for a single game (or a single-player window).
 *
 * - `acpl` — arithmetic mean centipawn loss (centipawns).
 * - `stdCpl` — population standard deviation of centipawn loss (centipawns).
 *   Uses **N** (not N-1) because we observe the *entire* game; the metric
 *   describes the game's consistency, not an estimate of some population.
 * - `cv` — coefficient of variation (stdCpl / acpl); `null` when acpl is
 *   exactly 0 (avoids Infinity / NaN propagation).
 */
export interface MoveMetrics {
  moves: number;
  acpl: number;
  stdCpl: number;
  cv: number | null;
}

/**
 * Engine-detection verdict for a single game.
 *
 * - `engineSuspected` — true only when BOTH consistency signals fire.
 * - `reasons` — human-readable array describing which signals fired (or why
 *   the game was dismissed).
 */
export interface EngineDetectionVerdict {
  engineSuspected: boolean;
  reasons: readonly string[];
}

// ── Helpers ─────────────────────────────────────────────────────────────

function populationStd(values: readonly number[], mean: number): number {
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const diff = values[i] - mean;
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq / values.length);
}

// ── Public API ──────────────────────────────────────────────────────────

/**
 * Compute move-level statistics from a sequence of centipawn losses.
 *
 * @param lossesCp — non-negative centipawn loss per move (caller normalises
 *        sign; the engine analyzer that produces these values is in a later
 *        increment).
 * @throws {Error} on empty input, NaN, Infinity, or negative values.
 */
export function computeMoveMetrics(lossesCp: readonly number[]): MoveMetrics {
  const n = lossesCp.length;

  if (n === 0) {
    throw new Error(
      'computeMoveMetrics: empty input — cannot compute metrics on a game with zero moves',
    );
  }

  for (let i = 0; i < n; i++) {
    const v = lossesCp[i];
    if (Number.isNaN(v)) {
      throw new Error(
        `computeMoveMetrics: NaN at index ${i} — NaN poisoning would silently hide detection`,
      );
    }
    if (!Number.isFinite(v)) {
      throw new Error(
        `computeMoveMetrics: non-finite value ${v} at index ${i} — must be a finite number`,
      );
    }
    if (v < 0) {
      throw new Error(
        `computeMoveMetrics: negative CPL ${v} at index ${i} — negative CPL means the caller's sign convention is broken`,
      );
    }
  }

  let sum = 0;
  for (let i = 0; i < n; i++) sum += lossesCp[i];

  const acpl = sum / n;
  const stdCpl = populationStd(lossesCp, acpl);
  const cv = acpl === 0 ? null : stdCpl / acpl; // acpl=0 → cv=null (R3-cv-boundary)

  return { moves: n, acpl, stdCpl, cv };
}

/**
 * Evaluate whether a game's move statistics are consistent with engine play.
 *
 * Consensus rule: suspect **only when BOTH** `stdCpl < threshold` **and**
 * `cv < threshold` fire. Engine play is characterised by *consistency*
 * (low variance relative to the mean), not merely by low absolute loss.
 *
 * Games shorter than `minMovesForAnalysis` are dismissed as statistical noise
 * regardless of metrics.
 *
 * @remarks This is a **post-game signal**, never a ban, never a fund action.
 *          `anti-cheat-multigame.ts` will consume `engineSuspected` once the
 *          wiring increment lands (it is NOT wired today) and a human decides.
 *          **NEVER auto-ban**.
 */
export function evaluateEngineDetection(
  metrics: MoveMetrics,
  config: EngineDetectionConfig,
): EngineDetectionVerdict {
  const reasons: string[] = [];

  // Min-moves guard — short games are statistical noise.
  if (metrics.moves < config.minMovesForAnalysis) {
    return {
      engineSuspected: false,
      reasons: [
        `Game has ${metrics.moves} moves, below minimum ${config.minMovesForAnalysis} for analysis (statistical noise)`,
      ],
    };
  }

  let stdConsistent = false;
  let cvConsistent = false;

  if (metrics.stdCpl < config.stdCplThreshold) {
    stdConsistent = true;
    reasons.push(
      `stdCPL ${metrics.stdCpl.toFixed(2)} < threshold ${config.stdCplThreshold.toFixed(2)} cp`,
    );
  }

  if (metrics.cv !== null && metrics.cv < config.cvThreshold) {
    cvConsistent = true;
    reasons.push(`CV ${metrics.cv.toFixed(4)} < threshold ${config.cvThreshold.toFixed(4)}`);
  }

  // Suspect only when BOTH consistency signals fire.
  const engineSuspected = stdConsistent && cvConsistent;

  if (!engineSuspected) {
    reasons.push(
      `Consistency signals did NOT both fire (stdConsistent=${stdConsistent}, cvConsistent=${cvConsistent}) → human play`,
    );
  }

  return { engineSuspected, reasons };
}
