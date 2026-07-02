import { describe, it, expect } from 'vitest';
import {
  DuelError,
  PlayerNotFoundError,
  InsufficientBalanceError,
  AlreadyInDuelError,
  InvalidTierError,
  DuelNotActiveError,
  type DuelErrorCode,
} from './duel-error.js';

describe('DuelError', () => {
  it('extends Error and has code property', () => {
    const err = new DuelError('test', 'INTERNAL_ERROR');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(DuelError);
    expect(err.code).toBe('INTERNAL_ERROR');
    expect(err.name).toBe('DuelError');
  });

  it('preserves cause chain', () => {
    const cause = new Error('root cause');
    const err = new DuelError('wrapped', 'MATCHMAKING_ERROR', { cause });
    expect(err.cause).toBe(cause);
  });

  it('subclasses have correct codes', () => {
    expect(new PlayerNotFoundError('0xabc').code).toBe('PLAYER_NOT_FOUND');
    expect(new InsufficientBalanceError('0xabc', 100n, 50n).code).toBe('INSUFFICIENT_BALANCE');
    expect(new AlreadyInDuelError('0xabc').code).toBe('ALREADY_IN_DUEL');
    expect(new InvalidTierError(99).code).toBe('INVALID_TIER');
    expect(new DuelNotActiveError(42n).code).toBe('DUEL_NOT_ACTIVE');
  });

  it('subclasses are instanceof DuelError', () => {
    expect(new PlayerNotFoundError('0xabc')).toBeInstanceOf(DuelError);
    expect(new InsufficientBalanceError('0xabc', 100n, 50n)).toBeInstanceOf(DuelError);
    expect(new AlreadyInDuelError('0xabc')).toBeInstanceOf(DuelError);
    expect(new InvalidTierError(99)).toBeInstanceOf(DuelError);
    expect(new DuelNotActiveError(42n)).toBeInstanceOf(DuelError);
  });
});

describe('WS error narrowing (instanceof chain)', () => {
  function classifyError(error: unknown): { type: string; code: string } {
    if (error instanceof DuelError) {
      return { type: 'domain', code: error.code };
    }
    if (error instanceof SyntaxError) {
      return { type: 'parse', code: 'INVALID_JSON' };
    }
    return { type: 'unknown', code: 'INTERNAL_ERROR' };
  }

  it('maps DuelError to its code', () => {
    const result = classifyError(new PlayerNotFoundError('0xabc'));
    expect(result).toEqual({ type: 'domain', code: 'PLAYER_NOT_FOUND' });
  });

  it('maps SyntaxError to INVALID_JSON', () => {
    const result = classifyError(new SyntaxError('Unexpected token'));
    expect(result).toEqual({ type: 'parse', code: 'INVALID_JSON' });
  });

  it('maps unknown errors to INTERNAL_ERROR', () => {
    const result = classifyError(new Error('something broke'));
    expect(result).toEqual({ type: 'unknown', code: 'INTERNAL_ERROR' });
  });

  it('maps non-Error values to INTERNAL_ERROR', () => {
    const result = classifyError('string error');
    expect(result).toEqual({ type: 'unknown', code: 'INTERNAL_ERROR' });
  });
});
