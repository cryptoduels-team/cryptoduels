import { describe, it, expect } from 'vitest';
import { interpretResult, extractValues } from './resolver';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const players: [string, string] = [PLAYER_A, PLAYER_B];

/**
 * Helper: construct a seed that produces specific Higher/Lower values.
 *
 * p1Value = (seed % 100) + 1
 * p2Value = ((seed >> 8) % 100) + 1
 * tiebreaker = (seed >> 16) % 2  →  0 = p1 wins, 1 = p2 wins
 *
 * Since 256 mod 100 = 56, the p2 byte bleeds into the p1 modulo.
 * We compensate by adjusting the low byte so the full seed % 100 is correct.
 */
function makeSeed(p1Value: number, p2Value: number, tieP1Wins = true): bigint {
  // We need:
  //   seed % 100 = p1Value - 1
  //   (seed >> 8) % 100 = p2Value - 1
  //   (seed >> 16) % 2 = tieP1Wins ? 0 : 1
  //
  // Bit layout: [tieBit @ 16] [p2Adj @ 8..15] [p1Adj @ 0..7]
  // Upper bits bleed into lower modulos (256 % 100 = 56), so we solve top-down.
  const tieBit = tieP1Wins ? 0n : 1n;
  const tieVal = tieBit << 16n; // value at bit 16

  // (seed >> 8) = (tieVal >> 8) + p2Byte = tieBit * 256 + p2Byte
  // We need (tieBit * 256 + p2Byte) % 100 = p2Value - 1
  const p2Target = BigInt(p2Value - 1);
  const tieBleedIntoP2 = (tieBit * 256n) % 100n; // 0 or 56
  const p2Byte = ((p2Target - tieBleedIntoP2) % 100n + 100n) % 100n;

  const highPart = tieVal + (p2Byte << 8n);

  // seed = highPart + lowByte. seed % 100 must equal p1Value - 1.
  const p1Target = BigInt(p1Value - 1);
  const bleedIntoP1 = highPart % 100n;
  const lowByte = ((p1Target - bleedIntoP1) % 100n + 100n) % 100n;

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
