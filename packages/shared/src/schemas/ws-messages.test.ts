import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { generateUlidBranded } from '../lib/ulid.js';
import { GameType } from '../types/duel.js';
import {
  AuthMessageSchema,
  BigIntDecimal,
  CommitRevealRevealSchema,
  CommitRevealSubmitSchema,
  CorrelationId,
  DuelCommittedSchema,
  DuelRevealedSchema,
  InboundMessageSchema,
  OpponentCommittedSchema,
  OutboundMessageSchema,
  parseInboundMessage,
  QueueJoinSchema,
  SKILL_GAME_TYPE,
  TimeoutClaimedSchema,
  WsEnvelopeSchema,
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

describe('WsEnvelopeSchema', () => {
  it('validates minimal envelope with type', () => {
    const result = WsEnvelopeSchema.safeParse({ type: 'auth:siwe' });
    expect(result.success).toBe(true);
  });

  it('strips unknown keys', () => {
    const result = WsEnvelopeSchema.parse({ type: 'test', extra: 'ignored' });
    expect(result).not.toHaveProperty('extra');
  });

  it('rejects missing type', () => {
    expect(WsEnvelopeSchema.safeParse({}).success).toBe(false);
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

describe('InboundMessageSchema', () => {
  it('discriminates auth:siwe', () => {
    const result = InboundMessageSchema.safeParse({
      type: 'auth:siwe',
      payload: { message: 'test', signature: '0xabc' },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('auth:siwe');
  });

  it('discriminates auth:resume', () => {
    const result = InboundMessageSchema.safeParse({
      type: 'auth:resume',
      payload: { token: 'c'.repeat(64) },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('auth:resume');
  });

  it('discriminates queue:join', () => {
    const result = InboundMessageSchema.safeParse({
      type: 'queue:join',
      correlationId: '019abcdef0123456789abcdef0', // ULID
      payload: { tier: 1 },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('queue:join');
  });

  it('rejects unknown type', () => {
    expect(InboundMessageSchema.safeParse({ type: 'unknown:type' }).success).toBe(false);
  });
});

describe('parseInboundMessage', () => {
  it('returns success result for valid message', () => {
    const result = parseInboundMessage({
      type: 'queue:join',
      correlationId: '019abcdef0123456789abcdef0', // ULID
      payload: { tier: 1 },
    });
    expect(result.ok).toBe(true);
  });

  it('returns error result for invalid message', () => {
    const result = parseInboundMessage({ type: 'invalid' });
    expect(result.ok).toBe(false);
  });
});

// ─── Commit-Reveal Inbound Schemas ──────────────────────────────────

describe('CommitRevealSubmitSchema', () => {
  it('validates a commit:submit message', () => {
    const result = CommitRevealSubmitSchema.safeParse({
      type: 'commit:submit',
      payload: {
        duelId: '1',
        txHash: `0x${'ab'.repeat(32)}`,
      },
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid txHash (too short)', () => {
    const result = CommitRevealSubmitSchema.safeParse({
      type: 'commit:submit',
      payload: { duelId: '1', txHash: '0xabc' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing payload', () => {
    expect(CommitRevealSubmitSchema.safeParse({ type: 'commit:submit' }).success).toBe(false);
  });
});

describe('CommitRevealRevealSchema', () => {
  it('validates a reveal:submit message', () => {
    const result = CommitRevealRevealSchema.safeParse({
      type: 'reveal:submit',
      payload: {
        duelId: '42',
        txHash: `0x${'cd'.repeat(32)}`,
      },
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid txHash', () => {
    const result = CommitRevealRevealSchema.safeParse({
      type: 'reveal:submit',
      payload: { duelId: '42', txHash: 'invalid' },
    });
    expect(result.success).toBe(false);
  });
});

describe('InboundMessageSchema discriminated union', () => {
  it('accepts commit:submit', () => {
    const result = InboundMessageSchema.safeParse({
      type: 'commit:submit',
      payload: { duelId: '1', txHash: `0x${'ff'.repeat(32)}` },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('commit:submit');
  });

  it('accepts reveal:submit', () => {
    const result = InboundMessageSchema.safeParse({
      type: 'reveal:submit',
      payload: { duelId: '2', txHash: `0x${'ee'.repeat(32)}` },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('reveal:submit');
  });
});

// ─── Commit-Reveal Outbound Schemas ─────────────────────────────────

describe('DuelCommittedSchema', () => {
  it('validates a duel:committed notification', () => {
    const result = DuelCommittedSchema.safeParse({
      type: 'duel:committed',
      payload: { duelId: '1', player: `0x${'aa'.repeat(20)}` },
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid player address', () => {
    const result = DuelCommittedSchema.safeParse({
      type: 'duel:committed',
      payload: { duelId: '1', player: 'not-an-address' },
    });
    expect(result.success).toBe(false);
  });
});

describe('OpponentCommittedSchema', () => {
  it('validates opponent:committed', () => {
    const result = OpponentCommittedSchema.safeParse({
      type: 'opponent:committed',
      payload: { duelId: '3', revealDeadlineBlock: 2000 },
    });
    expect(result.success).toBe(true);
  });
});

describe('DuelRevealedSchema', () => {
  it('validates duel:revealed', () => {
    const result = DuelRevealedSchema.safeParse({
      type: 'duel:revealed',
      payload: { duelId: '4', player: `0x${'bb'.repeat(20)}` },
    });
    expect(result.success).toBe(true);
  });
});

describe('TimeoutClaimedSchema', () => {
  it('validates timeout:claimed', () => {
    const result = TimeoutClaimedSchema.safeParse({
      type: 'timeout:claimed',
      payload: { duelId: '5', winner: `0x${'cc'.repeat(20)}` },
    });
    expect(result.success).toBe(true);
  });
});

describe('OutboundMessageSchema discriminated union', () => {
  it('accepts duel:committed', () => {
    const result = OutboundMessageSchema.safeParse({
      type: 'duel:committed',
      payload: { duelId: '1', player: `0x${'dd'.repeat(20)}` },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('duel:committed');
  });

  it('accepts timeout:claimed', () => {
    const result = OutboundMessageSchema.safeParse({
      type: 'timeout:claimed',
      payload: { duelId: '2', winner: `0x${'ee'.repeat(20)}` },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.type).toBe('timeout:claimed');
  });

  it('rejects unknown outbound type', () => {
    expect(OutboundMessageSchema.safeParse({ type: 'unknown:type' }).success).toBe(false);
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
});

// ─── SKILL_GAME_TYPE — literal narrowing (compile-time guard) ─────────

describe('SKILL_GAME_TYPE — literal narrowing', () => {
  // Type-level guard: the schema admits only the declared skill games.
  // If the literal narrowing is ever lost (e.g. by reintroducing a cast),
  // the @ts-expect-error below becomes unused and `tsc` fails.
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
