import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import { describe, expect, it } from 'vitest';
import { interpretResult } from './resolver';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

const registry = createDefaultRegistry();

describe('interpretResult', () => {
  describe('parity with shared canonical registry', () => {
    it('even seed (0n) → CARA wins (player[0])', () => {
      const [p1Side, p2Side] = registry.getAssignment(0, 0n);
      const expectedWinner = registry.resolve(0, 0n, PLAYER_A, PLAYER_B);

      const result = interpretResult(0n, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);
      expect(result.winnerDisplay).toBe(p1Side === 0n ? 'CARA' : 'CRUZ');
      expect(result.loserDisplay).toBe(p2Side === 0n ? 'CARA' : 'CRUZ');
      expect(result.isTie).toBe(false);
    });

    it('odd seed (1n) → CRUZ wins (player[1])', () => {
      const [p1Side, p2Side] = registry.getAssignment(0, 1n);
      const expectedWinner = registry.resolve(0, 1n, PLAYER_A, PLAYER_B);

      const result = interpretResult(1n, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);
      expect(result.winnerDisplay).toBe(p1Side === 0n ? 'CARA' : 'CRUZ');
      expect(result.loserDisplay).toBe(p2Side === 0n ? 'CARA' : 'CRUZ');
      expect(result.isTie).toBe(false);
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

    it('large VRF-like 256-bit seed → matches registry', () => {
      const largeSeed = 0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890n;
      const expectedWinner = registry.resolve(0, largeSeed, PLAYER_A, PLAYER_B);
      const [p1Side, p2Side] = registry.getAssignment(0, largeSeed);

      const result = interpretResult(largeSeed, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);
      expect(result.winnerDisplay).toBe(p1Side === 0n ? 'CARA' : 'CRUZ');
      expect(result.loserDisplay).toBe(p2Side === 0n ? 'CARA' : 'CRUZ');
    });

    it('large odd VRF seed → correct winner display', () => {
      const oddSeed = 0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567891n;
      const expectedWinner = registry.resolve(
        0,
        oddSeed,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const [p1Side, p2Side] = registry.getAssignment(0, oddSeed);
      const p1Display = p1Side === 0n ? 'CARA' : 'CRUZ';
      const p2Display = p2Side === 0n ? 'CARA' : 'CRUZ';

      const result = interpretResult(oddSeed, [PLAYER_A, PLAYER_B]);
      expect(result.winnerDisplay).toBe(expectedWinner === PLAYER_A ? p1Display : p2Display);
      expect(result.winnerId).toBe(expectedWinner);
    });

    it('deterministic: same seed → same result every time', () => {
      const seed = 0xabcdef1234567890n;
      const result1 = interpretResult(seed, [PLAYER_A, PLAYER_B]);
      const result2 = interpretResult(seed, [PLAYER_A, PLAYER_B]);
      expect(result1).toEqual(result2);
    });
  });

  describe('always returns isTie: false', () => {
    it('seed 0n → isTie false', () => {
      expect(interpretResult(0n, [PLAYER_A, PLAYER_B]).isTie).toBe(false);
    });

    it('seed 1n → isTie false', () => {
      expect(interpretResult(1n, [PLAYER_A, PLAYER_B]).isTie).toBe(false);
    });

    it('max seed → isTie false', () => {
      expect(
        interpretResult(0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffn, [
          PLAYER_A,
          PLAYER_B,
        ]).isTie,
      ).toBe(false);
    });
  });
});
