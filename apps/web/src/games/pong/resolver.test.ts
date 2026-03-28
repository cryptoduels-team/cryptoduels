import { describe, it, expect } from 'vitest';
import { mapPongResult } from './resolver';

const PLAYER_A = '0xAaaa000000000000000000000000000000000001';
const PLAYER_B = '0xBbbb000000000000000000000000000000000002';

describe('mapPongResult', () => {
  it('returns correct result for a normal win (5-2)', () => {
    const result = mapPongResult(PLAYER_A, PLAYER_B, 5, 2);

    expect(result.winnerId).toBe(PLAYER_A);
    expect(result.loserId).toBe(PLAYER_B);
    expect(result.winnerDisplay).toBe('5');
    expect(result.loserDisplay).toBe('2');
    expect(result.isTie).toBe(false);
  });

  it('returns correct result for a shutout (5-0)', () => {
    const result = mapPongResult(PLAYER_A, PLAYER_B, 5, 0);

    expect(result.winnerId).toBe(PLAYER_A);
    expect(result.loserId).toBe(PLAYER_B);
    expect(result.winnerDisplay).toBe('5');
    expect(result.loserDisplay).toBe('0');
    expect(result.isTie).toBe(false);
  });

  it('returns correct result for a close game (5-4)', () => {
    const result = mapPongResult(PLAYER_B, PLAYER_A, 5, 4);

    expect(result.winnerId).toBe(PLAYER_B);
    expect(result.loserId).toBe(PLAYER_A);
    expect(result.winnerDisplay).toBe('5');
    expect(result.loserDisplay).toBe('4');
    expect(result.isTie).toBe(false);
  });

  it('isTie is always false', () => {
    const scenarios = [
      { winnerScore: 5, loserScore: 0 },
      { winnerScore: 5, loserScore: 2 },
      { winnerScore: 5, loserScore: 4 },
      { winnerScore: 10, loserScore: 8 },
    ];

    for (const { winnerScore, loserScore } of scenarios) {
      const result = mapPongResult(PLAYER_A, PLAYER_B, winnerScore, loserScore);
      expect(result.isTie).toBe(false);
    }
  });

  it('winnerDisplay and loserDisplay show scores as strings', () => {
    const result = mapPongResult(PLAYER_A, PLAYER_B, 7, 3);

    expect(typeof result.winnerDisplay).toBe('string');
    expect(typeof result.loserDisplay).toBe('string');
    expect(result.winnerDisplay).toBe('7');
    expect(result.loserDisplay).toBe('3');
  });

  it('preserves player addresses', () => {
    const longAddr = '0x1234567890abcdef1234567890abcdef12345678';
    const result = mapPongResult(longAddr, PLAYER_B, 5, 1);

    expect(result.winnerId).toBe(longAddr);
    expect(result.loserId).toBe(PLAYER_B);
  });
});
