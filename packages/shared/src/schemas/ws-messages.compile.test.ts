import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AuthMessageSchema } from './ws-messages.js';

// The dead `InboundMessageSchema` (ODD audit-prevention-gates S4) no longer
// exists; compile-fidelity is pinned on the file's surviving union instead.

const validMessage = {
  type: 'auth:siwe',
  payload: { message: 'siwe message', signature: '0xabc' },
};
const invalidMessage = {
  type: 'auth:siwe',
  payload: { message: 'siwe message' },
};

describe('z.compile(AuthMessageSchema)', () => {
  it('compiled safeParse produces identical data for a valid auth:siwe message', () => {
    const original = AuthMessageSchema.safeParse(validMessage);
    const compiled = z.compile(AuthMessageSchema).safeParse(validMessage);
    if (!original.success || !compiled.success) {
      throw new Error('valid fixture must parse successfully on both parsers');
    }
    expect(compiled.data).toEqual(original.data);
  });

  it('compiled safeParse produces identical issues for a message with a missing signature', () => {
    const original = AuthMessageSchema.safeParse(invalidMessage);
    const compiled = z.compile(AuthMessageSchema).safeParse(invalidMessage);
    if (original.success || compiled.success) {
      throw new Error('invalid fixture must fail on both parsers');
    }
    expect(compiled.error.issues).toEqual(original.error.issues);
  });

  it('z.validate returns true for a valid message and false for an invalid one', () => {
    expect(z.validate(AuthMessageSchema, validMessage)).toBe(true);
    expect(z.validate(AuthMessageSchema, invalidMessage)).toBe(false);
  });
});
