import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { generateUlidBranded } from '../lib/ulid.js';
import { GameType } from '../types/duel.js';
import {
  AuthMessageSchema,
  BigIntDecimal,
  CorrelationId,
  QueueJoinSchema,
  SKILL_GAME_TYPE,
} from './ws-messages.js';

describe('BigIntDecimal', () => {
  it('accepts valid decimal integer string', () => {
    expect(BigIntDecimal.parse('123')).toBe('123');
  });

  it('accepts large uint256', () => {
    expect(
      BigIntDecimal.parse(
        '115792089237316195423570985008687907853269984665640564039457584007913129639935',
      ),
    ).toBeDefined();
  });

  it('rejects hex strings', () => {
    expect(() => BigIntDecimal.parse('0xabc')).toThrow();
  });

  it('rejects negative numbers', () => {
    expect(() => BigIntDecimal.parse('-1')).toThrow();
  });

  it('rejects floats', () => {
    expect(() => BigIntDecimal.parse('1.5')).toThrow();
  });

  it('rejects empty string', () => {
    expect(() => BigIntDecimal.parse('')).toThrow();
  });
});

describe('CorrelationId', () => {
  it('accepts a UUID with hyphens', () => {
    expect(CorrelationId.parse('550e8400-e29b-41d4-a716-446655440000')).toBe(
      '550e8400-e29b-41d4-a716-446655440000',
    );
  });

  it('accepts a UUID without hyphens', () => {
    expect(CorrelationId.parse('550e8400e29b41d4a716446655440000')).toBe(
      '550e8400e29b41d4a716446655440000',
    );
  });

  it('accepts a real ULID from generateUlidBranded()', () => {
    const ulid = generateUlidBranded();
    expect(CorrelationId.parse(ulid)).toBe(ulid);
  });

  it('trims whitespace and returns the trimmed value', () => {
    const ulid = generateUlidBranded();
    const padded = `  ${ulid}  `;
    expect(CorrelationId.parse(padded)).toBe(ulid);
  });

  it('rejects an empty string', () => {
    expect(CorrelationId.safeParse('').success).toBe(false);
  });

  it('rejects a string longer than 64 characters', () => {
    expect(CorrelationId.safeParse('a'.repeat(65)).success).toBe(false);
  });

  it('rejects a junk string', () => {
    expect(CorrelationId.safeParse('no-soy-un-id!!').success).toBe(false);
  });
});

describe('AuthMessageSchema', () => {
  it('validates auth:siwe message', () => {
    const result = AuthMessageSchema.safeParse({
      type: 'auth:siwe',
      payload: { message: 'siwe message', signature: '0xabc' },
    });
    expect(result.success).toBe(true);
  });

  it('validates auth:resume message with 64-hex token', () => {
    const result = AuthMessageSchema.safeParse({
      type: 'auth:resume',
      payload: { token: 'a'.repeat(64) },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('auth:resume');
  });

  it('validates auth:resume with lastSeq', () => {
    const result = AuthMessageSchema.safeParse({
      type: 'auth:resume',
      v: 1,
      payload: { token: 'b'.repeat(64) },
      lastSeq: 42,
    });
    expect(result.success).toBe(true);
  });

  it('rejects auth:resume with invalid token (too short)', () => {
    const result = AuthMessageSchema.safeParse({
      type: 'auth:resume',
      payload: { token: 'a'.repeat(63) },
    });
    expect(result.success).toBe(false);
  });

  it('rejects auth:resume with invalid token (too long)', () => {
    const result = AuthMessageSchema.safeParse({
      type: 'auth:resume',
      payload: { token: 'a'.repeat(65) },
    });
    expect(result.success).toBe(false);
  });

  it('rejects auth:resume with non-hex token', () => {
    const result = AuthMessageSchema.safeParse({
      type: 'auth:resume',
      payload: { token: 'gg'.repeat(32) },
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty payload', () => {
    expect(AuthMessageSchema.safeParse({ type: 'auth:siwe', payload: {} }).success).toBe(false);
  });
});

describe('QueueJoinSchema', () => {
  it('validates queue:join with tier', () => {
    const result = QueueJoinSchema.safeParse({
      type: 'queue:join',
      correlationId: '019abcdef0123456789abcdef0', // ULID
      payload: { tier: 1 },
    });
    expect(result.success).toBe(true);
  });

  it('rejects tier out of range', () => {
    expect(
      QueueJoinSchema.safeParse({
        type: 'queue:join',
        correlationId: '019abcdef0123456789abcdef0',
        payload: { tier: 7 },
      }).success,
    ).toBe(false);
  });
});

// ─── SKILL_GAME_TYPE — literal narrowing (compile-time guard) ─────────

describe('SKILL_GAME_TYPE — literal narrowing', () => {
  // Type-level guard: the schema admits only the declared skill games.
  type SkillGameTypeValue = z.infer<typeof SKILL_GAME_TYPE>;
  // @ts-expect-error an instant game must not be assignable to skill preselection
  const _acceptsChessOnly: SkillGameTypeValue = 0;
  // @ts-expect-error an instant game must not be assignable to skill preselection
  const _acceptsChessOnly2: SkillGameTypeValue = GameType.COIN_FLIP;
  // CHESS and PONG must be accepted (no error)
  const _acceptsChess: SkillGameTypeValue = GameType.CHESS;
  const _acceptsPong: SkillGameTypeValue = GameType.PONG;

  it('accepts CHESS (3) and PONG (4)', () => {
    expect(SKILL_GAME_TYPE.parse(GameType.CHESS)).toBe(3);
    expect(SKILL_GAME_TYPE.parse(GameType.PONG)).toBe(4);
  });

  it('rejects instant game types (0, 1, 2, 5)', () => {
    for (const invalid of [0, 1, 2, 5]) {
      expect(SKILL_GAME_TYPE.safeParse(invalid).success).toBe(false);
    }
  });

  it('rejects out-of-range numbers (-1, 99)', () => {
    expect(SKILL_GAME_TYPE.safeParse(-1).success).toBe(false);
    expect(SKILL_GAME_TYPE.safeParse(99).success).toBe(false);
  });

  it('rejects floats (3.5)', () => {
    expect(SKILL_GAME_TYPE.safeParse(3.5).success).toBe(false);
  });

  it('rejects strings ("3")', () => {
    expect(SKILL_GAME_TYPE.safeParse('3' as unknown as number).success).toBe(false);
  });

  it('rejects 0 (COIN_FLIP explicitly)', () => {
    expect(SKILL_GAME_TYPE.safeParse(0).success).toBe(false);
  });
});
