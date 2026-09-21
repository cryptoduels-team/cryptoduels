import { describe, expect, it } from 'vitest';
import {
  AuthMessageSchema,
  BigIntDecimal,
  InboundMessageSchema,
  parseInboundMessage,
  QueueJoinSchema,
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
      payload: { tier: 1 },
    });
    expect(result.success).toBe(true);
  });

  it('rejects tier out of range', () => {
    expect(QueueJoinSchema.safeParse({ type: 'queue:join', payload: { tier: 7 } }).success).toBe(
      false,
    );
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
      payload: { tier: 1 },
    });
    expect(result.ok).toBe(true);
  });

  it('returns error result for invalid message', () => {
    const result = parseInboundMessage({ type: 'invalid' });
    expect(result.ok).toBe(false);
  });
});
