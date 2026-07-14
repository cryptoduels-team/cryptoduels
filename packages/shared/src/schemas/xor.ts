import { z } from 'zod';

export function xorSchema<T extends readonly z.core.SomeType[]>(
  schemas: T,
): z.ZodUnion<T> {
  return z.union(schemas);
}

export function xorPair<A extends z.core.SomeType, B extends z.core.SomeType>(
  a: A,
  b: B,
): z.ZodUnion<[A, B]> {
  return z.union([a, b] as const);
}