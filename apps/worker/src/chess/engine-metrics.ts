import { parsePgnTokens } from './chess-pgn-utils.js';

export interface EngineMetrics {
  acpl: number;
  stdCpl: number;
  evalOptimalCount: number;
}

export async function computeEngineMetrics<_T>(
  pgn: string,
  analyzer: (move: string) => Promise<number>,
): Promise<EngineMetrics> {
  const moves = parsePgnTokens(pgn);
  const evals: number[] = [];

  for (const move of moves) {
    evals.push(await analyzer(move));
  }

  const acpl = computeAcpl(evals);
  return {
    acpl,
    stdCpl: computeStdCpl(evals, acpl),
    evalOptimalCount: computeEvalOptimalCount(evals),
  };
}

function computeAcpl(evals: number[]): number {
  if (evals.length === 0) return 0;
  const sum = evals.reduce((a, b) => a + Math.abs(b), 0);
  return Math.round((sum / evals.length) * 100) / 100;
}

function computeStdCpl(evals: number[], mean: number): number {
  if (evals.length === 0) return 0;
  const variance = evals.reduce((a, e) => a + (Math.abs(e) - mean) ** 2, 0) / evals.length;
  return Math.round(Math.sqrt(variance) * 100) / 100;
}

function computeEvalOptimalCount(evals: number[]): number {
  if (evals.length === 0) return 0;
  const optimalCount = evals.filter((e) => Math.abs(e) < 5).length;
  return Math.round((optimalCount / evals.length) * 100);
}
