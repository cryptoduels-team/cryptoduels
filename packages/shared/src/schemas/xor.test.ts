import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { xorSchema, xorPair } from './xor.js';

describe('xorSchema', () => {
  it('passes when exactly one variant matches', () => {
    const schema = xorSchema([
      z.object({ minPlayers: z.number() }),
      z.object({ maxPlayers: z.number() }),
    ]);

    const minResult = schema.safeParse({ minPlayers: 2 });
    expect(minResult.success).toBe(true);

    const maxResult = schema.safeParse({ maxPlayers: 10 });
    expect(maxResult.success).toBe(true);
  });

  it('fails when both variants match', () => {
    const schema = xorSchema([
      z.object({ minPlayers: z.number() }),
      z.object({ maxPlayers: z.number() }),
    ]);

    // Both minPlayers and maxPlayers are present — >1 match, should fail
    const result = schema.safeParse({ minPlayers: 2, maxPlayers: 10 });
    expect(result.success).toBe(false);
  });

  it('fails when no variant matches', () => {
    const schema = xorSchema([
      z.object({ minPlayers: z.number() }),
      z.object({ maxPlayers: z.number() }),
    ]);

    const result = schema.safeParse({ name: 'unknown' });
    expect(result.success).toBe(false);
  });
});

describe('xorPair', () => {
  it('works like xorSchema with two schemas', () => {
    const schema = xorPair(
      z.object({ a: z.number() }),
      z.object({ b: z.string() }),
    );

    expect(schema.safeParse({ a: 1 }).success).toBe(true);
    expect(schema.safeParse({ b: 'x' }).success).toBe(true);
    expect(schema.safeParse({ a: 1, b: 'x' }).success).toBe(false);
  });
});