import { computeEngineMetrics } from './engine-metrics.js';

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
  const metrics = await computeEngineMetrics(pgn, (move) =>
    engine.analyzePosition(move, depth).then((r) => r.eval),
  );

  return {
    ...metrics,
    engineSuspected:
      metrics.acpl <= config.acplThreshold &&
      metrics.stdCpl <= config.stdCplThreshold &&
      metrics.evalOptimalCount >= config.engineMatchThreshold,
    engineVersion: engine.getVersion(),
    nnueWeightsHash: engine.getNnueHash(),
  };
}
