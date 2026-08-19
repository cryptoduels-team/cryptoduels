import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { looseObjectSchema } from './loose-object.js';

describe('looseObjectSchema', () => {
  it('accepts exact keys', () => {
    const schema = looseObjectSchema({
      name: z.string(),
    });

    const result = schema.safeParse({ name: 'Alice' });
    expect(result.success).toBe(true);
  });

  it('allows extra keys to pass through', () => {
    const schema = looseObjectSchema({
      name: z.string(),
    });

    const result = schema.safeParse({ name: 'Alice', extra: 'field', count: 42 });
    expect(result.success).toBe(true);
  });

  it('rejects missing required keys', () => {
    const schema = looseObjectSchema({
      name: z.string(),
      age: z.number(),
    });

    const result = schema.safeParse({ name: 'Alice' });
    expect(result.success).toBe(false);
  });

  it('preserves known key types', () => {
    const schema = looseObjectSchema({
      duelId: z.string(),
      amount: z.bigint(),
    });

    const result = schema.safeParse({ duelId: '0xabc', amount: 100n, extra: true });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.duelId).toBe('0xabc');
      expect(result.data.amount).toBe(100n);
    }
  });
});
