import { describe, expect, it } from 'vitest';
import { interpretSeed } from './interpret-seed';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

describe('interpretSeed', () => {
  describe('coin-flip (gameType 0)', () => {
    it('even seed → CARA wins (player[0])', () => {
      const result = interpretSeed(0n, 0, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('CARA');
    });

    it('odd seed → CRUZ wins (player[1])', () => {
      const result = interpretSeed(1n, 0, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('CRUZ');
    });

    it('with choices → respects player selection', () => {
      const choices = {
        [PLAYER_A as `0x${string}`]: 'CRUZ',
        [PLAYER_B as `0x${string}`]: 'CARA',
      } as const;
      const result = interpretSeed(0n, 0, [PLAYER_A, PLAYER_B], choices);
      expect(result.winnerId).toBe(PLAYER_B);
    });
  });

  describe('dice (gameType 1)', () => {
    it('seed 0n → both roll 1, tiebreak to player[0]', () => {
      const result = interpretSeed(0n, 1, [PLAYER_A, PLAYER_B]);
      expect(result.winnerDisplay).toBe('1');
      expect(result.loserDisplay).toBe('1');
      expect(result.isTie).toBe(true);
    });
  });

  describe('higher-lower (gameType 2)', () => {
    it('seed 5n → p1 gets 6, p2 gets 1', () => {
      const result = interpretSeed(5n, 2, [PLAYER_A, PLAYER_B]);
      expect(result.winnerDisplay).toBe('6');
      expect(result.loserDisplay).toBe('1');
    });
  });

  describe('unknown gameType', () => {
    it('throws for unknown gameType', () => {
      expect(() => interpretSeed(0n, 99, [PLAYER_A, PLAYER_B])).toThrow(/Unknown gameType/);
    });
  });

  describe('determinism', () => {
    it('same seed + same gameType → same result', () => {
      const seed = 0xabcdef1234567890n;
      const r1 = interpretSeed(seed, 0, [PLAYER_A, PLAYER_B]);
      const r2 = interpretSeed(seed, 0, [PLAYER_A, PLAYER_B]);
      expect(r1).toEqual(r2);
    });
  });
});
