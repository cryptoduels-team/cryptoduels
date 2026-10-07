/**
 * Per-side attribution of engine suspicion.
 *
 * A duel has two players, so a single game-level verdict cannot justify
 * flagging anybody: the side that appears engine-assisted has to be named.
 * Losses already exist per ply, so attribution costs no extra engine time —
 * it only has to know which side owned ply 0.
 */

import type {
  EngineDetectionConfig,
  EngineDetectionVerdict,
  MoveMetrics,
} from './engine-metrics.js';
import { computeMoveMetrics, evaluateEngineDetection } from './engine-metrics.js';

/**
 * Which side plays the first analysed ply.
 *
 * Ply parity alone is not enough: a game may start from a custom FEN with
 * Black to move, and then ply 0 is Black's.  Reading the active colour out of
 * the position itself is what keeps the attribution honest — swapping it would
 * flag the wrong player.
 */
export function firstMover(fen: string | undefined): 'white' | 'black' {
  if (!fen) return 'white'; // standard start position: White moves first
  // FEN field 2 is the active colour: `w` or `b`.
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/**
 * Split a centipawn-loss array by side.  `mover` owns ply 0 and the sides then
 * alternate.
 */
export function splitBySide(
  lossesCp: readonly number[],
  mover: 'white' | 'black',
): {
  white: readonly number[];
  black: readonly number[];
} {
  const white: number[] = [];
  const black: number[] = [];
  const whiteParity = mover === 'white' ? 0 : 1;
  for (let i = 0; i < lossesCp.length; i++) {
    if (i % 2 === whiteParity) white.push(lossesCp[i]);
    else black.push(lossesCp[i]);
  }
  return { white, black };
}

/**
 * Compute metrics for a side.  Throws if the side has zero moves
 * (caller must guard before calling).
 */
export function computeSideMetrics(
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
export const EMPTY_SIDE_METRICS: MoveMetrics = { moves: 0, acpl: 0, stdCpl: 0, cv: null };
