import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import { describe, expect, it } from 'vitest';
import { interpretResult } from './resolver';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const players: [string, string] = [PLAYER_A, PLAYER_B];

const registry = createDefaultRegistry();

describe('interpretResult', () => {
  describe('parity with shared canonical registry', () => {
    it('seed 0n → distinctPair(3) returns [0,1] (Piedra vs Papel) → p2 wins (Papel beats Piedra)', () => {
      const [p1Val, p2Val] = registry.getAssignment(5, 0n);
      const expectedWinner = registry.resolve(
        5,
        0n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );

      const result = interpretResult(0n, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);
      const displayMap = ['Piedra', 'Papel', 'Tijera'] as const;
      expect(result.winnerDisplay).toBe(displayMap[Number(p2Val)]);
      expect(result.loserDisplay).toBe(displayMap[Number(p1Val)]);
      expect(result.isTie).toBe(false);
    });

    it('seed 137n → matches registry resolve + getAssignment', () => {
      const [p1Val, p2Val] = registry.getAssignment(5, 137n);
      const expectedWinner = registry.resolve(
        5,
        137n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );

      const result = interpretResult(137n, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);

      const displayMap = ['Piedra', 'Papel', 'Tijera'] as const;
      const p1Idx = players[0] === expectedWinner ? 0 : 1;
      const p1Vals = [p1Val, p2Val] as const;
      expect(result.winnerDisplay).toBe(displayMap[Number(p1Vals[p1Idx])]);
      expect(result.loserDisplay).toBe(displayMap[Number(p1Vals[1 - p1Idx])]);
      expect(result.isTie).toBe(false);
    });

    it('large VRF-like 256-bit seed → matches registry', () => {
      const largeSeed = 0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890n;
      const [p1Val, p2Val] = registry.getAssignment(5, largeSeed);
      const expectedWinner = registry.resolve(
        5,
        largeSeed,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );

      const result = interpretResult(largeSeed, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);

      const displayMap = ['Piedra', 'Papel', 'Tijera'] as const;
      const p1Idx = players[0] === expectedWinner ? 0 : 1;
      const p1Vals = [p1Val, p2Val] as const;
      expect(result.winnerDisplay).toBe(displayMap[Number(p1Vals[p1Idx])]);
      expect(result.loserDisplay).toBe(displayMap[Number(p1Vals[1 - p1Idx])]);
      expect(result.isTie).toBe(false);
    });

    it('all elements "Piedra", "Papel", "Tijera" reachable as displays', () => {
      const displayMap = ['Piedra', 'Papel', 'Tijera'] as const;
      // Test a range of seeds to verify all display values appear
      const seenDisplays = new Set<string>();
      for (let i = 0n; i < 100n; i++) {
        const [p1Val, p2Val] = registry.getAssignment(5, i);
        seenDisplays.add(displayMap[Number(p1Val)]);
        seenDisplays.add(displayMap[Number(p2Val)]);
      }
      expect(seenDisplays.size).toBe(3);
      expect(seenDisplays).toContain('Piedra');
      expect(seenDisplays).toContain('Papel');
      expect(seenDisplays).toContain('Tijera');
    });

    it('deterministic: same seed → same result every time', () => {
      const seed = 0xabcdef1234567890n;
      const result1 = interpretResult(seed, players);
      const result2 = interpretResult(seed, players);
      expect(result1).toEqual(result2);
    });
  });

  describe('two different elements, never the same', () => {
    it('p1Val ≠ p2Val for every tested seed', () => {
      for (let i = 0n; i < 500n; i++) {
        const [p1Val, p2Val] = registry.getAssignment(5, i);
        expect(p1Val).not.toBe(p2Val);
      }
    });

    it('winnerDisplay ≠ loserDisplay for every tested seed', () => {
      for (let i = 0n; i < 500n; i++) {
        const result = interpretResult(i, players);
        expect(result.winnerDisplay).not.toBe(result.loserDisplay);
      }
    });

    it('values always in range [0, 2] (three elements)', () => {
      for (let i = 0n; i < 1000n; i++) {
        const [p1Val, p2Val] = registry.getAssignment(5, i);
        expect(Number(p1Val)).toBeGreaterThanOrEqual(0);
        expect(Number(p1Val)).toBeLessThanOrEqual(2);
        expect(Number(p2Val)).toBeGreaterThanOrEqual(0);
        expect(Number(p2Val)).toBeLessThanOrEqual(2);
      }
    });
  });

  describe('display names are correct Spanish element names', () => {
    it('0 → "Piedra"', () => {
      const [p1Val] = registry.getAssignment(5, 0n);
      expect(p1Val).toBe(0n); // first from distinctPair(seed=0, options=3) is 0
    });

    it('displays use correct Spanish names', () => {
      for (let i = 0n; i < 100n; i++) {
        const result = interpretResult(i, players);
        expect(['Piedra', 'Papel', 'Tijera']).toContain(result.winnerDisplay);
        expect(['Piedra', 'Papel', 'Tijera']).toContain(result.loserDisplay);
      }
    });
  });

  describe('winner logic matches contract: (p1 - p2 + 3) % 3 === 1', () => {
    it('p1Val=0 (Piedra) vs p2Val=2 (Tijera) → p1 wins', () => {
      // We need a seed that produces [0, 2]
      // distinctPair(seed, 3): pairs = 3*2 = 6
      // n = seed % 6, first = n / 2, second = n % 2. if second >= first, second++
      // n=3: first=3/2=1, second=3%2=1. 1>=1 → second=2. [1, 2]. That's Papel vs Tijera
      // n=2: first=2/2=1, second=2%2=0. 0<1. [1, 0]. That's Papel vs Piedra
      // n=1: first=1/2=0, second=1%2=1. 1>=0 → second=2. [0, 2]. Piedra vs Tijera!
      // seed 1: n=1, first=0, second=1→2. [0, 2]
      // (0 - 2 + 3) % 3 = 1 → p1 wins. Correct: Piedra beats Tijera.
      const seed = 1n;
      const [p1Val, p2Val] = registry.getAssignment(5, seed);
      expect(Number(p1Val)).toBe(0);
      expect(Number(p2Val)).toBe(2);

      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('Piedra');
      expect(result.loserDisplay).toBe('Tijera');
      expect((0n - 2n + 3n) % 3n).toBe(1n); // contract rule verified
    });

    it('p1Val=1 (Papel) vs p2Val=0 (Piedra) → p1 wins', () => {
      // Need [1, 0]: n=2 → first=1, second=0. [1, 0]. seed 2: n=2.
      // (1 - 0 + 3) % 3 = 1 → p1 wins. Correct: Papel beats Piedra.
      const seed = 2n;
      const [p1Val, p2Val] = registry.getAssignment(5, seed);
      expect(Number(p1Val)).toBe(1);
      expect(Number(p2Val)).toBe(0);

      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('Papel');
      expect(result.loserDisplay).toBe('Piedra');
      expect((1n - 0n + 3n) % 3n).toBe(1n);
    });

    it('p1Val=2 (Tijera) vs p2Val=1 (Papel) → p1 wins', () => {
      // Need [2, 1]: n=? → first=2/2=1... that gives [1, x].
      // To get first=2: n must be >= 4. n=4: first=4/2=2, second=4%2=0. [2, 0]. That's Tijera vs Piedra.
      // n=5: first=5/2=2, second=5%2=1. 1<2 → [2, 1]. seed 5: n=5.
      // (2 - 1 + 3) % 3 = 1 → p1 wins. Correct: Tijera beats Papel.
      const seed = 5n;
      const [p1Val, p2Val] = registry.getAssignment(5, seed);
      expect(Number(p1Val)).toBe(2);
      expect(Number(p2Val)).toBe(1);

      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('Tijera');
      expect(result.loserDisplay).toBe('Papel');
      expect((2n - 1n + 3n) % 3n).toBe(1n);
    });

    it('p1Val=2 (Tijera) vs p2Val=0 (Piedra) → p2 wins', () => {
      // Need [2, 0]: n=4 → first=2, second=0. [2, 0]. seed 4: n=4.
      // (2 - 0 + 3) % 3 = 2 ≠ 1 → p2 wins. Correct: Piedra beats Tijera.
      const seed = 4n;
      const [p1Val, p2Val] = registry.getAssignment(5, seed);
      expect(Number(p1Val)).toBe(2);
      expect(Number(p2Val)).toBe(0);

      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('Piedra');
      expect(result.loserDisplay).toBe('Tijera');
      expect((2n - 0n + 3n) % 3n).toBe(2n); // p2 wins
    });
  });

  describe('always returns isTie: false', () => {
    it('seed 0n → isTie false', () => {
      expect(interpretResult(0n, players).isTie).toBe(false);
    });

    it('seed 1n → isTie false', () => {
      expect(interpretResult(1n, players).isTie).toBe(false);
    });

    it('max seed → isTie false (distinctPair guarantees no tie)', () => {
      expect(
        interpretResult(
          0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffn,
          players,
        ).isTie,
      ).toBe(false);
    });

    it('isTie is false for 1000 consecutive seeds', () => {
      for (let i = 0n; i < 1000n; i++) {
        expect(interpretResult(i, players).isTie).toBe(false);
      }
    });
  });
});
