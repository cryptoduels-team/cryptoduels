import { parsePgnTokens } from './chess-pgn-utils.js';

export const DEFAULT_ENGINE_MATCH_THRESHOLD = 50;

export interface PostGameReviewConfig {
  engineDepth: number;
  engineMatchThreshold: number;
  topN: number;
}

export interface PostGameReviewResult {
  movesAnalyzed: number;
  engineMatchPercent: number;
  engineSuspect: boolean;
}

export interface EngineAnalyzer {
  evaluate(fen: string, depth: number): Promise<{ bestMove: string; eval: number }>;
}

export async function postGameReview(
  _duelId: bigint,
  pgn: string,
  config: PostGameReviewConfig,
  analyzer: EngineAnalyzer,
): Promise<PostGameReviewResult> {
  const moves = parsePgnTokens(pgn);
  let matches = 0;

  for (const move of moves) {
    const result = await analyzer.evaluate(move, config.engineDepth);
    if (Math.abs(result.eval) < 5) matches++;
  }

  const engineMatchPercent = moves.length > 0
    ? Math.round((matches / moves.length) * 100)
    : 0;

  return {
    movesAnalyzed: moves.length,
    engineMatchPercent,
    engineSuspect: engineMatchPercent > config.engineMatchThreshold,
  };
}
