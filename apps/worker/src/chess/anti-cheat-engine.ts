import { parsePgnTokens } from './chess-pgn-utils.js';

export type RatingBracket = 'tier1-2' | 'tier3-4' | 'tier5-6';

export interface EngineDetectionConfig {
  ratingBracket: RatingBracket;
  acplThreshold: number;
  stdCplThreshold: number;
  engineMatchThreshold: number;
}

export interface EngineAnalysisResult {
  acpl: number;
  stdCpl: number;
  evalOptimalCount: number;
  engineSuspected: boolean;
  engineVersion: string;
  nnueWeightsHash: string;
}

export interface EngineAdapter {
  analyzePosition(fen: string, depth: number): Promise<{ bestMove: string; eval: number }>;
  getVersion(): string;
  getNnueHash(): string;
}

export async function analyzeGameWithEngine(
  pgn: string,
  depth: number,
  config: EngineDetectionConfig,
  engine: EngineAdapter,
): Promise<EngineAnalysisResult> {
  const moves = parsePgnTokens(pgn);
  const evals: number[] = [];

  for (const _move of moves) {
    const result = await engine.analyzePosition('', depth);
    evals.push(result.eval);
  }

  const acpl = computeAcpl(evals);
  const stdCpl = computeStdCpl(evals, acpl);
  const evalOptimalCount = computeEvalOptimalCount(evals);

  return {
    acpl,
    stdCpl,
    evalOptimalCount,
    engineSuspected:
      acpl <= config.acplThreshold &&
      stdCpl <= config.stdCplThreshold &&
      evalOptimalCount >= config.engineMatchThreshold,
    engineVersion: engine.getVersion(),
    nnueWeightsHash: engine.getNnueHash(),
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
