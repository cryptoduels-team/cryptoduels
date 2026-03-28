import { describe, it, expect } from 'vitest';
import { mapChessResult } from './resolver';

const PLAYER_A = '0xAaaa000000000000000000000000000000000001';
const PLAYER_B = '0xBbbb000000000000000000000000000000000002';

describe('mapChessResult', () => {
  it('returns correct result for checkmate', () => {
    const result = mapChessResult(PLAYER_A, PLAYER_B, 'checkmate');

    expect(result.winnerId).toBe(PLAYER_A);
    expect(result.loserId).toBe(PLAYER_B);
    expect(result.winnerDisplay).toBe('checkmate');
    expect(result.loserDisplay).toBe('checkmate');
    expect(result.isTie).toBe(false);
  });

  it('returns correct result for timeout', () => {
    const result = mapChessResult(PLAYER_B, PLAYER_A, 'timeout');

    expect(result.winnerId).toBe(PLAYER_B);
    expect(result.loserId).toBe(PLAYER_A);
    expect(result.winnerDisplay).toBe('timeout');
    expect(result.isTie).toBe(false);
  });

  it('returns correct result for resign', () => {
    const result = mapChessResult(PLAYER_A, PLAYER_B, 'resign');

    expect(result.winnerId).toBe(PLAYER_A);
    expect(result.loserId).toBe(PLAYER_B);
    expect(result.winnerDisplay).toBe('resign');
    expect(result.isTie).toBe(false);
  });

  it('returns tie result for draw', () => {
    const result = mapChessResult(null, PLAYER_B, 'draw');

    expect(result.winnerId).toBe('');
    expect(result.loserId).toBe('');
    expect(result.winnerDisplay).toBe('draw');
    expect(result.loserDisplay).toBe('draw');
    expect(result.isTie).toBe(true);
  });

  it('returns tie result for stalemate', () => {
    const result = mapChessResult(null, PLAYER_A, 'stalemate');

    expect(result.winnerId).toBe('');
    expect(result.loserId).toBe('');
    expect(result.winnerDisplay).toBe('stalemate');
    expect(result.loserDisplay).toBe('stalemate');
    expect(result.isTie).toBe(true);
  });

  it('preserves player addresses for decisive results', () => {
    const longAddr = '0x1234567890abcdef1234567890abcdef12345678';
    const result = mapChessResult(longAddr, PLAYER_B, 'checkmate');

    expect(result.winnerId).toBe(longAddr);
    expect(result.loserId).toBe(PLAYER_B);
  });
});
