import { describe, it, expect } from 'vitest';
import { interpretResult, extractValues } from './resolver';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const players: [string, string] = [PLAYER_A, PLAYER_B];

/**
 * Helper: construct a seed that produces specific Higher/Lower values.
 *
 * p1Value = (seed % 100) + 1                → uses full seed mod 100
 * p2Value = ((seed >> 128) % 100) + 1       → high 128 bits mod 100
 * tiebreaker = (seed >> 16) % 2             → bit 16
 *
 * Higher bits bleed into lower modulos, so we solve top-down:
 * 1. Place p2 byte at bits 128+
 * 2. Add tie bit at bit 16
 * 3. Compensate low byte so full seed % 100 hits p1 target
 */
function makeSeed(p1Value: number, p2Value: number, tieP1Wins = true): bigint {
  // Step 1: p2 in high half — (seed >> 128) % 100 = p2Value - 1
  const p2Part = BigInt(p2Value - 1) << 128n;

  // Step 2: tie bit at position 16
  const tiePart = tieP1Wins ? 0n : (1n << 16n);

  const highPart = p2Part + tiePart;

  // Step 3: highPart bleeds into seed % 100, so compensate with low byte
  const p1Target = BigInt(p1Value - 1);
  const bleed = highPart % 100n;
  const lowByte = ((p1Target - bleed) % 100n + 100n) % 100n;

  return highPart + lowByte;
}

describe('extractValues', () => {
  it('returns correct values from a constructed seed', () => {
    const seed = makeSeed(75, 30);
    const { p1Value, p2Value } = extractValues(seed);
    expect(p1Value).toBe(75);
    expect(p2Value).toBe(30);
  });

  it('returns 1 for minimum values', () => {
    const seed = makeSeed(1, 1);
    const { p1Value, p2Value } = extractValues(seed);
    expect(p1Value).toBe(1);
    expect(p2Value).toBe(1);
  });

  it('returns 100 for maximum values', () => {
    const seed = makeSeed(100, 100);
    const { p1Value, p2Value } = extractValues(seed);
    expect(p1Value).toBe(100);
    expect(p2Value).toBe(100);
  });
});

describe('interpretResult', () => {
  describe('player 1 wins', () => {
    it('p1=100 vs p2=1 — p1 wins, display "100"/"1"', () => {
      const seed = makeSeed(100, 1);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('100');
      expect(result.loserDisplay).toBe('1');
      expect(result.isTie).toBe(false);
    });

    it('p1=73 vs p2=42 — p1 wins', () => {
      const seed = makeSeed(73, 42);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('73');
      expect(result.loserDisplay).toBe('42');
      expect(result.isTie).toBe(false);
    });
  });

  describe('player 2 wins', () => {
    it('p1=1 vs p2=100 — p2 wins, display "100"/"1"', () => {
      const seed = makeSeed(1, 100);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('100');
      expect(result.loserDisplay).toBe('1');
      expect(result.isTie).toBe(false);
    });

    it('p1=25 vs p2=88 — p2 wins', () => {
      const seed = makeSeed(25, 88);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('88');
      expect(result.loserDisplay).toBe('25');
      expect(result.isTie).toBe(false);
    });
  });

  describe('tiebreaker', () => {
    it('p1=50 vs p2=50, tiebreaker → p1 wins, isTie=true', () => {
      const seed = makeSeed(50, 50, true);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('50');
      expect(result.loserDisplay).toBe('50');
      expect(result.isTie).toBe(true);
    });

    it('p1=50 vs p2=50, tiebreaker → p2 wins, isTie=true', () => {
      const seed = makeSeed(50, 50, false);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('50');
      expect(result.loserDisplay).toBe('50');
      expect(result.isTie).toBe(true);
    });

    it('p1=100 vs p2=100, tiebreaker → p1 wins', () => {
      const seed = makeSeed(100, 100, true);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.isTie).toBe(true);
    });

    it('p1=1 vs p2=1, tiebreaker → p2 wins', () => {
      const seed = makeSeed(1, 1, false);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.isTie).toBe(true);
    });
  });

  describe('all values reachable', () => {
    it.each([1, 50, 100])('p1 can get value %i', (value) => {
      const seed = makeSeed(value, 1);
      const { p1Value } = extractValues(seed);
      expect(p1Value).toBe(value);
    });

    it.each([1, 50, 100])('p2 can get value %i', (value) => {
      const seed = makeSeed(1, value);
      const { p2Value } = extractValues(seed);
      expect(p2Value).toBe(value);
    });
  });

  describe('isTie flag correctness', () => {
    it('isTie is false when p1 > p2', () => {
      const seed = makeSeed(80, 20);
      const result = interpretResult(seed, players);
      expect(result.isTie).toBe(false);
    });

    it('isTie is false when p2 > p1', () => {
      const seed = makeSeed(20, 80);
      const result = interpretResult(seed, players);
      expect(result.isTie).toBe(false);
    });

    it('isTie is true ONLY when values are equal', () => {
      const seed = makeSeed(42, 42);
      const result = interpretResult(seed, players);
      expect(result.isTie).toBe(true);
    });
  });

  describe('edge cases', () => {
    it('large 256-bit VRF seed → deterministic', () => {
      const largeSeed = 0xABCDEF1234567890ABCDEF1234567890ABCDEF1234567890ABCDEF1234567890n;
      const result1 = interpretResult(largeSeed, players);
      const result2 = interpretResult(largeSeed, players);

      // Same seed → same result every time
      expect(result1.winnerId).toBe(result2.winnerId);
      expect(result1.loserId).toBe(result2.loserId);
      expect(result1.winnerDisplay).toBe(result2.winnerDisplay);
      expect(result1.loserDisplay).toBe(result2.loserDisplay);
    });

    it('large seed produces valid values (1-100)', () => {
      const largeSeed = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFn;
      const { p1Value, p2Value } = extractValues(largeSeed);
      expect(p1Value).toBeGreaterThanOrEqual(1);
      expect(p1Value).toBeLessThanOrEqual(100);
      expect(p2Value).toBeGreaterThanOrEqual(1);
      expect(p2Value).toBeLessThanOrEqual(100);
    });

    it('seed 0n → p1=1, p2=1 with tiebreaker to p1', () => {
      const result = interpretResult(0n, players);
      expect(result.winnerDisplay).toBe('1');
      expect(result.loserDisplay).toBe('1');
      // (0 >> 16) % 2 === 0 → p1 wins tiebreaker
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.isTie).toBe(true);
    });

    it('winnerDisplay always shows winner value, loserDisplay shows loser value', () => {
      // p2 wins: p1=25, p2=88
      const seed = makeSeed(25, 88);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      // Winner display should be the winner's value (88), not player order
      expect(result.winnerDisplay).toBe('88');
      expect(result.loserDisplay).toBe('25');
    });
  });
});
