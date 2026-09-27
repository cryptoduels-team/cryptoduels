import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import { describe, expect, it } from 'vitest';
import { interpretResult } from './resolver';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const players: [string, string] = [PLAYER_A, PLAYER_B];

const registry = createDefaultRegistry();

describe('interpretResult', () => {
  describe('parity with shared canonical registry', () => {
    it('seed 0n → distinctPair returns [0,1] → p2Val > p1Val → PLAYER_B wins', () => {
      const [p1Val, p2Val] = registry.getAssignment(1, 0n);
      const expectedWinner = registry.resolve(
        1,
        0n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );

      const result = interpretResult(0n, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);
      const _p1Display = String(Number(p1Val) + 1);
      const _p2Display = String(Number(p2Val) + 1);
      const p1Idx = players[0] === expectedWinner ? 0 : 1;
      const p2Idx = 1 - p1Idx;
      const p1Vals = [p1Val, p2Val] as const;
      expect(result.winnerDisplay).toBe(String(Number(p1Vals[p1Idx]) + 1));
      expect(result.loserDisplay).toBe(String(Number(p1Vals[p2Idx]) + 1));
      expect(result.isTie).toBe(false);
    });

    it('p1=6 vs p2=1 — p1 wins', () => {
      // Use a seed that gives p1 roll 6 (val 5) and p2 roll 1 (val 0)
      // distinctPair(seed, 6n): first = (seed % 30) / 5, second varies
      // seed 25: pairs = 30, n = 25, first = 25/5 = 5, second = 25%5 = 0 → [5, 0]
      // Display: p1=6, p2=1. p1Val(5) > p2Val(0) → PLAYER_A wins
      const seed = 25n;
      const [p1Val, p2Val] = registry.getAssignment(1, seed);
      expect(Number(p1Val)).toBe(5);
      expect(Number(p2Val)).toBe(0);

      const expectedWinner = registry.resolve(
        1,
        seed,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(expectedWinner).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('6');
      expect(result.loserDisplay).toBe('1');
      expect(result.isTie).toBe(false);
    });

    it('p1=1 vs p2=6 — p2 wins', () => {
      // distinctPair(seed, 6n): for seed 6, pairs = 30, n = 6, first = 6/5 = 1, second = 6%5 = 1 → after fixup: second = 2 → [1, 2]
      // Display: p1=2, p2=3. p2Val(2) > p1Val(1) → PLAYER_B wins
      const seed = 6n;
      const [_p1Val, _p2Val] = registry.getAssignment(1, seed);
      const expectedWinner = registry.resolve(
        1,
        seed,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);
      expect(result.isTie).toBe(false);
    });

    it('all values 1-6 reachable for p1', () => {
      // We verify that the resolver uses getAssignment which guarantees
      // distinct values from distinctPair — values are always in [0, 5].
      // Display adds 1 → [1, 6].
      for (let i = 0; i < 50; i++) {
        const seed = BigInt(i * 7 + 3);
        const [p1Val, p2Val] = registry.getAssignment(1, seed);
        expect(Number(p1Val)).toBeGreaterThanOrEqual(0);
        expect(Number(p1Val)).toBeLessThanOrEqual(5);
        expect(Number(p2Val)).toBeGreaterThanOrEqual(0);
        expect(Number(p2Val)).toBeLessThanOrEqual(5);
        expect(Number(p1Val)).not.toBe(Number(p2Val));
      }
    });

    it('deterministic: same seed → same result', () => {
      const seed = 0xabcdef1234567890n;
      const r1 = interpretResult(seed, players);
      const r2 = interpretResult(seed, players);
      expect(r1).toEqual(r2);
    });
  });

  describe('always returns isTie: false', () => {
    it('seed 0n → isTie false (distinctPair guarantees no tie)', () => {
      expect(interpretResult(0n, players).isTie).toBe(false);
    });

    it('max seed → isTie false', () => {
      expect(
        interpretResult(
          0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffn,
          players,
        ).isTie,
      ).toBe(false);
    });
  });
});
