import { z, type ZodTypeAny } from 'zod';

export function recordSchema<K extends ZodTypeAny, V extends ZodTypeAny>(
  key: K,
  value: V,
): z.ZodRecord<K, V> {
  return z.record(key, value);
}
