import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { InboundMessageSchema } from './ws-messages.js';

const validMessage = { type: 'queue:join', payload: { tier: 1 } };
const invalidMessage = { type: 'queue:join', payload: {} };

describe('z.compile(InboundMessageSchema)', () => {
  it('compiled safeParse produces identical data for a valid queue:join message', () => {
    const original = InboundMessageSchema.safeParse(validMessage);
    const compiled = z.compile(InboundMessageSchema).safeParse(validMessage);
    expect(original.success).toBe(true);
    expect(compiled.success).toBe(true);
    if (original.success && compiled.success) {
      expect(compiled.data).toEqual(original.data);
    }
  });

  it('compiled safeParse produces identical issues for a message with a missing payload field', () => {
    const original = InboundMessageSchema.safeParse(invalidMessage);
    const compiled = z.compile(InboundMessageSchema).safeParse(invalidMessage);
    expect(original.success).toBe(false);
    expect(compiled.success).toBe(false);
    if (!original.success && !compiled.success) {
      expect(compiled.error.issues).toEqual(original.error.issues);
    }
  });

  it('z.validate returns true for a valid message and false for an invalid one', () => {
    expect(z.validate(InboundMessageSchema, validMessage)).toBe(true);
    expect(z.validate(InboundMessageSchema, invalidMessage)).toBe(false);
  });
});
