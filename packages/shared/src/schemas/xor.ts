import { z } from 'zod';

export function xorSchema<T extends readonly z.core.SomeType[]>(
  schemas: T,
): z.ZodXor<T> {
  return z.xor(schemas);
}

export function xorPair<A extends z.core.SomeType, B extends z.core.SomeType>(
  a: A,
  b: B,
): z.ZodXor<[A, B]> {
  return z.xor([a, b] as const);
}