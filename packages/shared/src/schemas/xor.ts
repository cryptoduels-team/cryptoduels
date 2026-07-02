import { z, type ZodTypeAny } from 'zod';

export function xorSchema<T extends [ZodTypeAny, ZodTypeAny, ...ZodTypeAny[]]>(
  schemas: T,
): z.ZodXor<T[number]> {
  return z.xor(schemas);
}

export function xorPair<A extends ZodTypeAny, B extends ZodTypeAny>(
  a: A,
  b: B,
): z.ZodXor<A | B> {
  return z.xor([a, b] as const);
}