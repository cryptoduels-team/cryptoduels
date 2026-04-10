import { describe, expect, it } from 'vitest';
import { mapChessResult } from './resolver';

const PLAYER_A = '0xAaaa000000000000000000000000000000000001';
const PLAYER_B = '0xBbbb000000000000000000000000000000000002';

describe('mapChessResult', () => {
  it('returns correct result for checkmate', () => {
    const result = mapChessResult(PLAYER_A, PLAYER_B, 'checkmate');

    expect(result.winnerId).toBe(PLAYER_A);
    expect(result.loserId).toBe(PLAYER_B);
    expect(result.winnerDisplay).toBe('Jaque mate');
    expect(result.loserDisplay).toBe('Derrotado');
    expect(result.isTie).toBe(false);
  });

  it('returns correct result for timeout', () => {
    const result = mapChessResult(PLAYER_B, PLAYER_A, 'timeout');

    expect(result.winnerId).toBe(PLAYER_B);
    expect(result.loserId).toBe(PLAYER_A);
    expect(result.winnerDisplay).toBe('Tiempo agotado');
    expect(result.isTie).toBe(false);
  });

  it('returns correct result for resign', () => {
    const result = mapChessResult(PLAYER_A, PLAYER_B, 'resign');

    expect(result.winnerId).toBe(PLAYER_A);
    expect(result.loserId).toBe(PLAYER_B);
    expect(result.winnerDisplay).toBe('Rival se rindió');
    expect(result.isTie).toBe(false);
  });

  it('returns tie result for draw', () => {
    const result = mapChessResult(null, PLAYER_B, 'draw');

    expect(result.winnerId).toBe('');
    expect(result.loserId).toBe('');
    expect(result.winnerDisplay).toBe('Tablas');
    expect(result.loserDisplay).toBe('Tablas');
    expect(result.isTie).toBe(true);
  });

  it('returns tie result for stalemate', () => {
    const result = mapChessResult(null, PLAYER_A, 'stalemate');

    expect(result.winnerId).toBe('');
    expect(result.loserId).toBe('');
    expect(result.winnerDisplay).toBe('Tablas (ahogado)');
    expect(result.loserDisplay).toBe('Tablas (ahogado)');
    expect(result.isTie).toBe(true);
  });

  it('preserves player addresses for decisive results', () => {
    const longAddr = '0x1234567890abcdef1234567890abcdef12345678';
    const result = mapChessResult(longAddr, PLAYER_B, 'checkmate');

    expect(result.winnerId).toBe(longAddr);
    expect(result.loserId).toBe(PLAYER_B);
  });
});
