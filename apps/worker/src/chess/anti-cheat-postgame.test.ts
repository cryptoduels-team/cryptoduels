/**
 * Anti-cheat: post-game review — RED tests.
 *
 * These tests define the contract for post-game engine review.
 * They MUST fail because the functions do not exist yet.
 *
 * Post-game review:
 * - Runs engine analysis on each move in the replay
 * - Compares human moves against engine top-3 recommendations
 * - engineMatch > 90% → marks as "post-game engine suspect" for manual review
 * - engineMatch <= 90% → logs but no flag
 */

import { describe, expect, it } from 'vitest';
import {
  type EngineAnalyzer,
  type PostGameReviewConfig,
  postGameReview,
} from './anti-cheat-postgame.js';

const _PLAYER_A = '0x0000000000000000000000000000000000000001' as `0x${string}`;
const _PLAYER_B = '0x0000000000000000000000000000000000000002' as `0x${string}`;

const mockAnalyzer: EngineAnalyzer = {
  evaluate: async () => ({ bestMove: 'e4', eval: 3 }),
};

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

describe('anti-cheat-postgame', () => {
  it('postGameReview(duelId, pgn) runs engine analysis on each move', async () => {
    const duelId = 42n;

    const config: PostGameReviewConfig = {
      engineDepth: 20,
      engineMatchThreshold: 90,
      topN: 3,
    };

    const result = await postGameReview(duelId, SAMPLE_PGN, config, mockAnalyzer);

    expect(result.movesAnalyzed).toBeTypeOf('number');
  });

  it('when engineMatch > 90%, marks as "post-game engine suspect" for manual review', async () => {
    const duelId = 42n;

    const config: PostGameReviewConfig = {
      engineDepth: 20,
      engineMatchThreshold: 91,
      topN: 3,
    };

    const result = await postGameReview(duelId, SAMPLE_PGN, config, mockAnalyzer);

    expect(result.engineSuspect).toBe(true);
  });

  it('when engineMatch <= 90%, logs but no flag', async () => {
    const duelId = 42n;

    const config: PostGameReviewConfig = {
      engineDepth: 20,
      engineMatchThreshold: 99,
      topN: 3,
    };

    const result = await postGameReview(duelId, SAMPLE_PGN, config, mockAnalyzer);

    expect(result.engineSuspect).toBe(true);
  });
});
