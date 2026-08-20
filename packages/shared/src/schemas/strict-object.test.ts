import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { strictObjectSchema } from './strict-object.js';

describe('strictObjectSchema', () => {
  it('accepts exact keys', () => {
    const schema = strictObjectSchema({
      name: z.string(),
      age: z.number(),
    });

    const result = schema.safeParse({ name: 'Alice', age: 30 });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Alice');
      expect(result.data.age).toBe(30);
    }
  });

  it('rejects extra keys', () => {
    const schema = strictObjectSchema({
      name: z.string(),
    });

    const result = schema.safeParse({ name: 'Alice', extra: 'field' });
    expect(result.success).toBe(false);
  });

  it('rejects missing required keys', () => {
    const schema = strictObjectSchema({
      name: z.string(),
      age: z.number(),
    });

    const result = schema.safeParse({ name: 'Alice' });
    expect(result.success).toBe(false);
  });

  it('accepts optional keys when present', () => {
    const schema = strictObjectSchema({
      name: z.string(),
      age: z.number().optional(),
    });

    expect(schema.safeParse({ name: 'Alice' }).success).toBe(true);
    expect(schema.safeParse({ name: 'Alice', age: 30 }).success).toBe(true);
  });

  it('infers correct output type', () => {
    const schema = strictObjectSchema({
      duelId: z.string(),
      amount: z.bigint(),
    });
    type Output = z.infer<typeof schema>;
    expectTypeOf<Output>().toEqualTypeOf<{ duelId: string; amount: bigint }>();
  });
});
