import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { InboundMessageSchema } from './ws-messages.js';

const validMessage = {
  type: 'queue:join',
  correlationId: '019abcdef0123456789abcdef0',
  payload: { tier: 1 },
};
const invalidMessage = {
  type: 'queue:join',
  correlationId: '019abcdef0123456789abcdef0',
  payload: {},
};

describe('z.compile(InboundMessageSchema)', () => {
  it('compiled safeParse produces identical data for a valid queue:join message', () => {
    const original = InboundMessageSchema.safeParse(validMessage);
    const compiled = z.compile(InboundMessageSchema).safeParse(validMessage);
    if (!original.success || !compiled.success) {
      throw new Error('valid fixture must parse successfully on both parsers');
    }
    expect(compiled.data).toEqual(original.data);
  });

  it('compiled safeParse produces identical issues for a message with a missing payload field', () => {
    const original = InboundMessageSchema.safeParse(invalidMessage);
    const compiled = z.compile(InboundMessageSchema).safeParse(invalidMessage);
    if (original.success || compiled.success) {
      throw new Error('invalid fixture must fail on both parsers');
    }
    expect(compiled.error.issues).toEqual(original.error.issues);
  });

  it('z.validate returns true for a valid message and false for an invalid one', () => {
    expect(z.validate(InboundMessageSchema, validMessage)).toBe(true);
    expect(z.validate(InboundMessageSchema, invalidMessage)).toBe(false);
  });
});
