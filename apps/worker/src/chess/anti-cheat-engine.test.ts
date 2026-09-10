/**
 * Anti-cheat: engine detection — RED tests.
 *
 * These tests define the contract for post-game Stockfish analysis.
 * They MUST fail because the functions do not exist yet.
 *
 * Metrics:
 * - ACPL (Average Center of Loss of Potential): measures average move quality loss.
 *   Lower = more optimal. Thresholds vary by rating bracket.
 * - STDCPL (Standard Deviation of CoL): measures consistency.
 *   Low std = suspiciously perfect play across many games.
 * - EMC (Engine Match Count): percentage of moves matching engine top line.
 *
 * Rating bracket thresholds (premise — subject to tuning):
 * - Tier 1-2 (0-1200): ACPL < 250 flagged
 * - Tier 3-4 (1200-2000): ACPL < 150 flagged
 * - Tier 5-6 (2000+): ACPL < 100 flagged
 */

import { describe, expect, it } from 'vitest';
import {
  analyzeGameWithEngine,
  type EngineAdapter,
  type EngineDetectionConfig,
} from './anti-cheat-engine.js';

const _PLAYER_A = '0x0000000000000000000000000000000000000001' as `0x${string}`;
const _PLAYER_B = '0x0000000000000000000000000000000000000002' as `0x${string}`;

const mockEngine: EngineAdapter = {
  analyzePosition: async () => ({ bestMove: 'e4', eval: 3 }),
  getVersion: () => 'stockfish-16',
  getNnueHash: () => 'abc123def',
};

// Sample PGN: a short legal game (Italian Game)
const SAMPLE_PGN =
  '[Event "Test"]\n' +
  '[Site "CryptoDuels"]\n' +
  '[Date "2026.08.06"]\n' +
  '[White "playerA"]\n' +
  '[Black "playerB"]\n' +
  '[Result "1-0"]\n' +
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 ' +
  'Nxd4 8. Nxd4 exd4 9. Qxd4 Nc6 10. Qe3 Bf5 11. O-O-O Qe7 12. Rhe1 O-O-O ' +
  '13. Bg5 d6 14. Bxf6 gxf6 15. Qh6 Rhg8 16. Kb1 Kb8 17. Re7 Qxe7 18. Qxh7 ' +
  'Bxc3 19. bxc3 Qxe1+ 20. c2 Qe3 21. Qxf7 Rdg8 22. h4 Qxg5 23. h5 Rxg2 ' +
  '24. Qxf6 Rh2 25. Qf4+ Ka8 26. Qxg5 dxe5 27. Qg8+ Rxg8 28. h6 Rdg8 29. h7 ' +
  'R8g7 30. f4 Rd8 31. f5 Rd1+ 32. Ka2 Rg2+ 33. Ka3 Rg3+ 34. Ka4 b5+ 35. Ka5 ' +
  'Rg5+ 36. Ka6 R5g6 37. h8=Q+ Rxh8 38. f6 Rg6 39. f7 Rg3 40. Kxb5 Rxf7 41. ' +
  'a4 Rf5+ 42. Kb4 Rf4+ 43. Kb3 Rf3+ 44. Kb2 Rf2+ 45. Kb3 Rf3+ 46. Kb4 Rf4+ ' +
  '47. Kb5 Rf5+ 48. Kb6 Rf6+ 49. Kc7 1-0';

describe('anti-cheat-engine', () => {
  it('analyzeGameWithEngine returns ACPL, STDCPL, EMC metrics', async () => {
    const config: EngineDetectionConfig = {
      ratingBracket: 'tier3-4',
      acplThreshold: 150,
      stdCplThreshold: 200,
      engineMatchThreshold: 90,
    };

    const result = await analyzeGameWithEngine(SAMPLE_PGN, 20, config, mockEngine);

    expect(result.acpl).toBeTypeOf('number');
    expect(result.stdCpl).toBeTypeOf('number');
    expect(result.evalOptimalCount).toBeTypeOf('number');
  });

  it('when ACPL below threshold for rating bracket, flags as ENGINE_SUSPECTED', async () => {
    const config: EngineDetectionConfig = {
      ratingBracket: 'tier3-4',
      acplThreshold: 5000,
      stdCplThreshold: 5000,
      engineMatchThreshold: 0,
    };

    const result = await analyzeGameWithEngine(SAMPLE_PGN, 20, config, mockEngine);

    expect(result.engineSuspected).toBe(true);
  });

  it('when ACPL within human range, does not flag', async () => {
    const config: EngineDetectionConfig = {
      ratingBracket: 'tier3-4',
      acplThreshold: 10,
      stdCplThreshold: 5000,
      engineMatchThreshold: 5000,
    };

    const result = await analyzeGameWithEngine(SAMPLE_PGN, 20, config, mockEngine);

    expect(result.engineSuspected).toBe(false);
  });

  it('returns engine version and NNUE weights hash for audit', async () => {
    const config: EngineDetectionConfig = {
      ratingBracket: 'tier3-4',
      acplThreshold: 5000,
      stdCplThreshold: 5000,
      engineMatchThreshold: 5000,
    };

    const result = await analyzeGameWithEngine(SAMPLE_PGN, 20, config, mockEngine);

    expect(result.engineVersion).toBe('stockfish-16');
    expect(result.nnueWeightsHash).toBe('abc123def');
  });
});
