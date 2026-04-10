import { describe, expect, it } from 'vitest';
import { extractRolls, interpretResult } from './resolver';

const PLAYER_A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const PLAYER_B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const players: [string, string] = [PLAYER_A, PLAYER_B];

/**
 * Helper: construct a seed that produces specific dice rolls.
 *
 * p1Roll = (seed % 6) + 1
 * p2Roll = ((seed >> 8) % 6) + 1
 * tiebreaker = (seed >> 16) % 2  →  0 = p1 wins, 1 = p2 wins
 *
 * Since 256 mod 6 = 4, the p2 byte bleeds into the p1 modulo.
 * We compensate by adjusting the low byte so the full seed % 6 is correct.
 */
function makeSeed(p1Roll: number, p2Roll: number, tieP1Wins = true): bigint {
  // We need:
  //   seed % 6 = p1Roll - 1
  //   (seed >> 8) % 6 = p2Roll - 1
  //   (seed >> 16) % 2 = tieP1Wins ? 0 : 1
  //
  // Bit layout: [tieBit @ 16] [p2Adj @ 8..15] [p1Adj @ 0..7]
  // Upper bits bleed into lower modulos (256 % 6 = 4), so we solve top-down.
  const tieBit = tieP1Wins ? 0n : 1n;
  const tieVal = tieBit << 16n; // value at bit 16

  // (seed >> 8) = (tieVal >> 8) + p2Byte = tieBit * 256 + p2Byte
  // We need (tieBit * 256 + p2Byte) % 6 = p2Roll - 1
  const p2Target = BigInt(p2Roll - 1);
  const tieBleedIntoP2 = (tieBit * 256n) % 6n; // 0 or 4
  const p2Byte = (((p2Target - tieBleedIntoP2) % 6n) + 6n) % 6n;

  const highPart = tieVal + (p2Byte << 8n);

  // seed = highPart + lowByte. seed % 6 must equal p1Roll - 1.
  const p1Target = BigInt(p1Roll - 1);
  const bleedIntoP1 = highPart % 6n;
  const lowByte = (((p1Target - bleedIntoP1) % 6n) + 6n) % 6n;

  return highPart + lowByte;
}

describe('extractRolls', () => {
  it('returns correct rolls from a constructed seed', () => {
    const seed = makeSeed(4, 2);
    const { p1Roll, p2Roll } = extractRolls(seed);
    expect(p1Roll).toBe(4);
    expect(p2Roll).toBe(2);
  });

  it('returns 1 for minimum values', () => {
    const seed = makeSeed(1, 1);
    const { p1Roll, p2Roll } = extractRolls(seed);
    expect(p1Roll).toBe(1);
    expect(p2Roll).toBe(1);
  });

  it('returns 6 for maximum values', () => {
    const seed = makeSeed(6, 6);
    const { p1Roll, p2Roll } = extractRolls(seed);
    expect(p1Roll).toBe(6);
    expect(p2Roll).toBe(6);
  });
});

describe('interpretResult', () => {
  describe('player 1 wins', () => {
    it('p1=6 vs p2=1 — p1 wins', () => {
      const seed = makeSeed(6, 1);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('6');
      expect(result.loserDisplay).toBe('1');
    });

    it('p1=4 vs p2=3 — p1 wins', () => {
      const seed = makeSeed(4, 3);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('4');
      expect(result.loserDisplay).toBe('3');
    });
  });

  describe('player 2 wins', () => {
    it('p1=1 vs p2=6 — p2 wins', () => {
      const seed = makeSeed(1, 6);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('6');
      expect(result.loserDisplay).toBe('1');
    });

    it('p1=2 vs p2=5 — p2 wins', () => {
      const seed = makeSeed(2, 5);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('5');
      expect(result.loserDisplay).toBe('2');
    });
  });

  describe('tiebreaker', () => {
    it('p1=3 vs p2=3, tiebreaker → p1 wins', () => {
      const seed = makeSeed(3, 3, true);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
      expect(result.winnerDisplay).toBe('3');
      expect(result.loserDisplay).toBe('3');
    });

    it('p1=3 vs p2=3, tiebreaker → p2 wins', () => {
      const seed = makeSeed(3, 3, false);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
      expect(result.winnerDisplay).toBe('3');
      expect(result.loserDisplay).toBe('3');
    });

    it('p1=6 vs p2=6, tiebreaker → p1 wins', () => {
      const seed = makeSeed(6, 6, true);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_A);
      expect(result.loserId).toBe(PLAYER_B);
    });

    it('p1=1 vs p2=1, tiebreaker → p2 wins', () => {
      const seed = makeSeed(1, 1, false);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      expect(result.loserId).toBe(PLAYER_A);
    });
  });

  describe('all rolls reachable', () => {
    it.each([1, 2, 3, 4, 5, 6])('p1 can roll %i', (roll) => {
      const seed = makeSeed(roll, 1);
      const { p1Roll } = extractRolls(seed);
      expect(p1Roll).toBe(roll);
    });

    it.each([1, 2, 3, 4, 5, 6])('p2 can roll %i', (roll) => {
      const seed = makeSeed(1, roll);
      const { p2Roll } = extractRolls(seed);
      expect(p2Roll).toBe(roll);
    });
  });

  describe('edge cases', () => {
    it('large 256-bit VRF seed → deterministic', () => {
      const largeSeed = 0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890n;
      const result1 = interpretResult(largeSeed, players);
      const result2 = interpretResult(largeSeed, players);

      // Same seed → same result every time
      expect(result1.winnerId).toBe(result2.winnerId);
      expect(result1.loserId).toBe(result2.loserId);
      expect(result1.winnerDisplay).toBe(result2.winnerDisplay);
      expect(result1.loserDisplay).toBe(result2.loserDisplay);
    });

    it('large seed produces valid dice rolls (1-6)', () => {
      const largeSeed = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffn;
      const { p1Roll, p2Roll } = extractRolls(largeSeed);
      expect(p1Roll).toBeGreaterThanOrEqual(1);
      expect(p1Roll).toBeLessThanOrEqual(6);
      expect(p2Roll).toBeGreaterThanOrEqual(1);
      expect(p2Roll).toBeLessThanOrEqual(6);
    });

    it('seed 0n → p1=1, p2=1 with tiebreaker to p1', () => {
      const result = interpretResult(0n, players);
      expect(result.winnerDisplay).toBe('1');
      expect(result.loserDisplay).toBe('1');
      // (0 >> 16) % 2 === 0 → p1 wins tiebreaker
      expect(result.winnerId).toBe(PLAYER_A);
    });

    it('winnerDisplay always shows winner roll, loserDisplay shows loser roll', () => {
      // p2 wins: p1=2, p2=5
      const seed = makeSeed(2, 5);
      const result = interpretResult(seed, players);
      expect(result.winnerId).toBe(PLAYER_B);
      // Winner display should be the winner's roll (5), not player order
      expect(result.winnerDisplay).toBe('5');
      expect(result.loserDisplay).toBe('2');
    });
  });
});
