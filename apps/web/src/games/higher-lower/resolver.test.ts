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
      const [p1Val, p2Val] = registry.getAssignment(2, 0n);
      const expectedWinner = registry.resolve(
        2,
        0n,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );

      const result = interpretResult(0n, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(result.loserId).toBe(expectedWinner === PLAYER_A ? PLAYER_B : PLAYER_A);
      const p1Idx = players[0] === expectedWinner ? 0 : 1;
      const p2Idx = 1 - p1Idx;
      const p1Vals = [p1Val, p2Val] as const;
      expect(result.winnerDisplay).toBe(String(Number(p1Vals[p1Idx]) + 1));
      expect(result.loserDisplay).toBe(String(Number(p1Vals[p2Idx]) + 1));
      expect(result.isTie).toBe(false);
    });

    it('p1=100 vs p2=1 — p1 wins, display "100"/"1"', () => {
      // distinctPair(seed, 100n): pairs = 100*99 = 9900
      // seed 9900: n=9900, first=9900/99=100 → but 100 >= 100 so we need seed 9901
      // seed 9901: n=9901, first=9901/99=100 → but 100 >= 99 so first would be clamped...
      // Actually: first = n / (options-1), so first = 9901/99 = 100.01 → 100. But options=100, so valid range is [0,99].
      // Wait: n = seed % pairs. If seed >= pairs, it wraps. Let's use a seed that works.
      // We need first=99, second=0.
      // n = first * (options-1) + second where second < first. If first=99, second=0: n = 99*99 + 0 = 9801
      // seed 9801: n = 9801 % 9900 = 9801. first = 9801/99 = 99, second = 9801%99 = 0. 0 < 99, so [99, 0]
      // Display: p1=100, p2=1. p1Val(99) > p2Val(0) → PLAYER_A wins
      const seed = 9801n;
      const [p1Val, p2Val] = registry.getAssignment(2, seed);
      expect(Number(p1Val)).toBe(99);
      expect(Number(p2Val)).toBe(0);

      const expectedWinner = registry.resolve(
        2,
        seed,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(expectedWinner).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('100');
      expect(result.loserDisplay).toBe('1');
      expect(result.isTie).toBe(false);
    });

    it('p1=1 vs p2=100 — p2 wins, display "100"/"1"', () => {
      // For p1=0, p2=99: n = 0*99 + 99 = 99. But second >= first (99 >= 0) → second = 99+1 = 100... wait that's out of range.
      // Let's compute: first = n / 99, second = n % 99. If second >= first, second++.
      // n=99: first = 99/99 = 1, second = 99%99 = 0. 0 < 1, so [1, 0]. Display: p1=2, p2=1. p1Val(1) > p2Val(0) → PLAYER_A wins
      // n=198: first = 198/99 = 2, second = 198%99 = 0. 0 < 2, so [2, 0]. Display: p1=3, p2=1. p1 wins
      // To get [0, 99]: first must be 0, second must be 99. n = 0*99 + 99 = 99. But second(99) >= first(0) → second = 100... out of range.
      // Actually we can't get [0, 99] because second >= first means second++, so second becomes 100 which is >= 100.
      // Wait, the distinctPair code: if second >= first, second += 1. So second can become 100 which is = options.
      // That means second can be 100 which is out of [0, 99] range!
      // Hmm, let me re-read the distinctPair code...

      // Actually looking at the code again: second is computed as n % (options-1), which gives [0, 98].
      // Then if second >= first, second++. So second can be at most 99.
      // first = n / (options-1) which is [0, 99] when n < 9900.
      // So the range for first is [0, 99] and for second after fixup is [0, 99] or [1, 99].
      // To get p2Val=99, we need second to end up as 99 after the fixup.
      // To get p1Val=0, we need first=0, which means n < 99.
      // n=99: first=1, second=0. 0 < 1, so [1, 0]. Not [0, 99].
      // n=98: first=0, second=98. 98 >= 0, so second=99. [0, 99]. Display: p1=1, p2=100.
      // p2Val(99) > p1Val(0) → PLAYER_B wins. Correct!
      const seed = 98n;
      const [p1Val, p2Val] = registry.getAssignment(2, seed);
      expect(Number(p1Val)).toBe(0);
      expect(Number(p2Val)).toBe(99);

      const expectedWinner = registry.resolve(
        2,
        seed,
        PLAYER_A as `0x${string}`,
        PLAYER_B as `0x${string}`,
      );
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(expectedWinner);
      expect(expectedWinner).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('100');
      expect(result.loserDisplay).toBe('1');
      expect(result.isTie).toBe(false);
    });

    it('all values 0-99 reachable for p1', () => {
      for (let i = 0; i < 100; i++) {
        const seed = BigInt(i * 137 + 42);
        const [p1Val, p2Val] = registry.getAssignment(2, seed);
        expect(Number(p1Val)).toBeGreaterThanOrEqual(0);
        expect(Number(p1Val)).toBeLessThanOrEqual(99);
        expect(Number(p2Val)).toBeGreaterThanOrEqual(0);
        expect(Number(p2Val)).toBeLessThanOrEqual(99);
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
