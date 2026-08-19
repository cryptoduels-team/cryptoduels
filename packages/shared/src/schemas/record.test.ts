import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { recordSchema } from './record.js';

describe('recordSchema', () => {
  it('validates a record with string keys and number values', () => {
    const schema = recordSchema(z.string(), z.number());
    const result = schema.safeParse({ a: 1, b: 2 });
    expect(result.success).toBe(true);
  });

  it('rejects records with wrong value types', () => {
    const schema = recordSchema(z.string(), z.number());
    const result = schema.safeParse({ a: 'not-a-number' });
    expect(result.success).toBe(false);
  });
});
