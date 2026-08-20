import { type ZodType, type ZodTypeAny, z } from 'zod';

// Variable hoisting lets `lazy` reference itself before the factory runs.
export function recursiveSchema<T>(factory: (self: ZodType<T>) => ZodTypeAny): ZodType<T> {
  let schema: ZodType;
  schema = z.lazy(() => factory(schema as unknown as ZodType<T>));
  return schema as ZodType<T>;
}
