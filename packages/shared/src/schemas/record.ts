import { z } from 'zod';

export function recordSchema<K extends z.ZodType<string | number | symbol>, V extends z.ZodType>(
  key: K,
  value: V,
) {
  return z.record(key, value);
}
