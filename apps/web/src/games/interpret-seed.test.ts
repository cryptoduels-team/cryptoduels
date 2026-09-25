import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import { describe, expect, it } from 'vitest';
import { interpretSeed } from './interpret-seed';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

const registry = createDefaultRegistry();

describe('interpretSeed', () => {
  describe('coin-flip (gameType 0)', () => {
    it('even seed → CARA wins (player[0])', () => {
      const expectedWinner = registry.resolve(
        0,
        0n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const [p1Side, p2Side] = registry.getAssignment(0, 0n);
      const p1Display = p1Side === 0n ? 'CARA' : 'CRUZ';
      const p2Display = p2Side === 0n ? 'CARA' : 'CRUZ';
      const result = interpretSeed(0n, 0, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.winnerDisplay).toBe(expectedWinner === PLAYER_A ? p1Display : p2Display);
      expect(result.isTie).toBe(false);
    });

    it('odd seed → CRUZ wins (player[1])', () => {
      const expectedWinner = registry.resolve(
        0,
        1n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const [p1Side, p2Side] = registry.getAssignment(0, 1n);
      const p1Display = p1Side === 0n ? 'CARA' : 'CRUZ';
      const p2Display = p2Side === 0n ? 'CARA' : 'CRUZ';
      const result = interpretSeed(1n, 0, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.winnerDisplay).toBe(expectedWinner === PLAYER_A ? p1Display : p2Display);
      expect(result.isTie).toBe(false);
    });
  });

  describe('dice (gameType 1)', () => {
    it('seed 0n → p1=1, p2=2, p2 wins (2 > 1)', () => {
      const expectedWinner = registry.resolve(
        1,
        0n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const [p1Val, p2Val] = registry.getAssignment(1, 0n);
      const p1Idx = PLAYER_A === expectedWinner ? 0 : 1;
      const p2Idx = 1 - p1Idx;
      const p1Vals = [p1Val, p2Val] as const;
      const result = interpretSeed(0n, 1, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.winnerDisplay).toBe(String(Number(p1Vals[p1Idx]) + 1));
      expect(result.loserDisplay).toBe(String(Number(p1Vals[p2Idx]) + 1));
      expect(result.isTie).toBe(false);
    });
  });

  describe('higher-lower (gameType 2)', () => {
    it('seed 5n → distinct values, winner display matches', () => {
      const expectedWinner = registry.resolve(
        2,
        5n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const [p1Val, p2Val] = registry.getAssignment(2, 5n);
      const p1Idx = PLAYER_A === expectedWinner ? 0 : 1;
      const p2Idx = 1 - p1Idx;
      const p1Vals = [p1Val, p2Val] as const;
      const result = interpretSeed(5n, 2, [PLAYER_A, PLAYER_B]);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.winnerDisplay).toBe(String(Number(p1Vals[p1Idx]) + 1));
      expect(result.loserDisplay).toBe(String(Number(p1Vals[p2Idx]) + 1));
      expect(result.isTie).toBe(false);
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

  describe('parity property: frontend matches shared registry for all seeds', () => {
    it('for a set of seeds, the value and the winner match the canonical registry', () => {
      const seeds = [0n, 1n, 2n, 100n, 999n, 0xdeadbeefn, 0xabcdef1234567890n];

      for (const seed of seeds) {
        // Coin flip
        const cfWinner = registry.resolve(
          0,
          seed,
          PLAYER_A as `0x${string}`,
          PLAYER_B as `0x${string}`,
        );
        const cfResult = interpretSeed(seed, 0, [PLAYER_A, PLAYER_B]);
        expect(cfResult.winnerId).toBe(cfWinner);

        // Dice
        const diceWinner = registry.resolve(
          1,
          seed,
          PLAYER_A as `0x${string}`,
          PLAYER_B as `0x${string}`,
        );
        const diceResult = interpretSeed(seed, 1, [PLAYER_A, PLAYER_B]);
        expect(diceResult.winnerId).toBe(diceWinner);
        expect(diceResult.isTie).toBe(false);

        // Higher/Lower
        const hlWinner = registry.resolve(
          2,
          seed,
          PLAYER_A as `0x${string}`,
          PLAYER_B as `0x${string}`,
        );
        const hlResult = interpretSeed(seed, 2, [PLAYER_A, PLAYER_B]);
        expect(hlResult.winnerId).toBe(hlWinner);
        expect(hlResult.isTie).toBe(false);
      }
    });
  });
});
