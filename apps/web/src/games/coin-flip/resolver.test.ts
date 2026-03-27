import { describe, it, expect } from 'vitest';
import { interpretResult } from './resolver';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

describe('interpretResult', () => {
  describe('legacy mode (no choices)', () => {
    it('even seed (0n) → CARA wins (player[0])', () => {
      const result = interpretResult(0n, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('CARA');
      expect(result.loserDisplay).toBe('CRUZ');
    });

    it('odd seed (1n) → CRUZ wins (player[1])', () => {
      const result = interpretResult(1n, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('CRUZ');
      expect(result.loserDisplay).toBe('CARA');
    });

    it('even seed (2n) → CARA wins', () => {
      const result = interpretResult(2n, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('CARA');
    });

    it('odd seed (999n) → CRUZ wins', () => {
      const result = interpretResult(999n, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('CRUZ');
    });
  });

  describe('with choices', () => {
    it('player who chose CARA wins on even seed', () => {
      const choices = {
        [PLAYER_A as `0x${string}`]: 'CARA',
        [PLAYER_B as `0x${string}`]: 'CRUZ',
      } as const;
      const result = interpretResult(0n, [PLAYER_A, PLAYER_B], choices);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('CARA');
      expect(result.loserDisplay).toBe('CRUZ');
    });

    it('player who chose CRUZ wins on odd seed', () => {
      const choices = {
        [PLAYER_A as `0x${string}`]: 'CARA',
        [PLAYER_B as `0x${string}`]: 'CRUZ',
      } as const;
      const result = interpretResult(1n, [PLAYER_A, PLAYER_B], choices);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('CRUZ');
      expect(result.loserDisplay).toBe('CARA');
    });

    it('choices swapped: player[1] chose CARA, player[0] chose CRUZ', () => {
      const choices = {
        [PLAYER_A as `0x${string}`]: 'CRUZ',
        [PLAYER_B as `0x${string}`]: 'CARA',
      } as const;

      // Even seed → CARA wins → PLAYER_B wins (who chose CARA)
      const result = interpretResult(0n, [PLAYER_A, PLAYER_B], choices);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('CARA');
      expect(result.loserDisplay).toBe('CRUZ');
    });

    it('invalid choices (both CARA) → throws Error', () => {
      const choices = {
        [PLAYER_A as `0x${string}`]: 'CARA',
        [PLAYER_B as `0x${string}`]: 'CARA',
      } as const;
      expect(() => interpretResult(0n, [PLAYER_A, PLAYER_B], choices)).toThrow(
        /Invalid choices/,
      );
    });

    it('invalid choices (both CRUZ) → throws Error', () => {
      const choices = {
        [PLAYER_A as `0x${string}`]: 'CRUZ',
        [PLAYER_B as `0x${string}`]: 'CRUZ',
      } as const;
      expect(() => interpretResult(0n, [PLAYER_A, PLAYER_B], choices)).toThrow(
        /Invalid choices/,
      );
    });
  });

  describe('edge cases', () => {
    it('empty choices object → falls back to legacy mode', () => {
      const result = interpretResult(0n, [PLAYER_A, PLAYER_B], {} as Record<`0x${string}`, string>);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('CARA');
    });

    it('undefined choices → falls back to legacy mode', () => {
      const result = interpretResult(0n, [PLAYER_A, PLAYER_B], undefined);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('CARA');
    });

    it('large VRF-like 256-bit seed → deterministic', () => {
      // Real VRF seeds are 256-bit numbers
      const largeSeed = 0xABCDEF1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF1234567890n;
      const result1 = interpretResult(largeSeed, [PLAYER_A, PLAYER_B]);
      const result2 = interpretResult(largeSeed, [PLAYER_A, PLAYER_B]);

      // Same seed → same result every time
      expect(result1.winnerId).toBe(result2.winnerId);
      expect(result1.loserId).toBe(result2.loserId);
      expect(result1.winnerDisplay).toBe(result2.winnerDisplay);

      // This specific seed is even (ends in 0) → CARA wins
      expect(largeSeed % 2n).toBe(0n);
      expect(result1.winnerDisplay).toBe('CARA');
    });

    it('large odd VRF seed → CRUZ wins', () => {
      const oddSeed = 0xABCDEF1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF1234567891n;
      expect(oddSeed % 2n).toBe(1n);

      const result = interpretResult(oddSeed, [PLAYER_A, PLAYER_B]);
      expect(result.winnerDisplay).toBe('CRUZ');
    });
  });
});
