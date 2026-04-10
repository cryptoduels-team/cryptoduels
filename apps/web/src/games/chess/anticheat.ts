import type { MoveLogEntry, TimingAnalysis } from '@cryptoduels/shared/src/types/anticheat';

/**
 * Analyze timing patterns in player moves to detect engine assistance.
 *
 * Engines produce moves with unnaturally uniform timing (low CV).
 * Humans think longer in complex positions and faster in forced positions.
 *
 * @param log - Full move log from the game
 * @returns Timing analysis with CV and suspicious flag
 */
export function analyzeTimingAnomaly(log: readonly MoveLogEntry[]): TimingAnalysis {
  const playerMoves = log.filter((m) => m.isPlayer);
  if (playerMoves.length < 5) {
    return { cv: 1, suspicious: false, playerMoveCount: playerMoves.length };
  }

  const times: number[] = [];
  for (let i = 1; i < playerMoves.length; i++) {
    const curr = playerMoves[i];
    const prev = playerMoves[i - 1];
    if (!curr || !prev) continue;
    times.push(curr.timestamp - prev.timestamp);
  }

  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const std = Math.sqrt(times.reduce((a, t) => a + (t - mean) ** 2, 0) / times.length);
  const cv = mean > 0 ? std / mean : 1;

  return {
    cv: Math.round(cv * 1000) / 1000, // 3 decimal places
    suspicious: cv < 0.15 && playerMoves.length >= 10,
    playerMoveCount: playerMoves.length,
  };
}

/**
 * Calculate complexity-time correlation.
 * Humans think longer in positions with more legal moves.
 * Engines don't correlate thinking time with complexity.
 *
 * Returns Pearson correlation coefficient [-1, 1].
 * High positive correlation = human-like. Near zero = suspicious.
 */
export function complexityTimeCorrelation(log: readonly MoveLogEntry[]): number {
  const playerMoves = log.filter((m) => m.isPlayer);
  if (playerMoves.length < 5) return 0.5; // not enough data

  const complexities: number[] = playerMoves.map((m) => m.legalMoves);
  const times: number[] = [];
  for (let i = 1; i < playerMoves.length; i++) {
    const curr = playerMoves[i];
    const prev = playerMoves[i - 1];
    if (!curr || !prev) continue;
    times.push(curr.timestamp - prev.timestamp);
  }

  // Align arrays (times has N-1 entries)
  const cx = complexities.slice(1);
  if (cx.length !== times.length || cx.length < 3) return 0.5;

  // Pearson correlation
  const n = cx.length;
  const meanCx = cx.reduce((a, b) => a + b, 0) / n;
  const meanT = times.reduce((a, b) => a + b, 0) / n;

  let num = 0,
    denCx = 0,
    denT = 0;
  for (let i = 0; i < n; i++) {
    const cxVal = cx[i];
    const tVal = times[i];
    if (cxVal === undefined || tVal === undefined) continue;
    const dx = cxVal - meanCx;
    const dt = tVal - meanT;
    num += dx * dt;
    denCx += dx * dx;
    denT += dt * dt;
  }

  const den = Math.sqrt(denCx * denT);
  return den > 0 ? Math.round((num / den) * 1000) / 1000 : 0;
}
