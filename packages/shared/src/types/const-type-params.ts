/**
 * `<const T>` — preserves literal types in generic functions.
 *
 * Without `<const T>`, TS widens `"bronze"` to `string`.
 * With `<const T>`, TS keeps `"bronze"` as the literal type.
 */

/** Extract literal value types from a `as const` object or array. */
export type ConstValues<T> = T extends ReadonlyArray<infer U> ? U : T[keyof T];

/** Extract literal key types from a `as const` object. */
export type ConstKeys<T extends Record<string, unknown>> = keyof T;

/**
 * Expand a complex type (intersections, nested generics) into a flat object
 * for better IDE hover hints and error messages.
 *
 * @example
 * type Expanded = Prettify<{ a: string } & { b: number }>;
 * // { a: string; b: number }
 */
export type Prettify<T> = {
  [K in keyof T]: T[K];
} & {};

/**
 * Mark a function parameter as `<const T>` to preserve literal types.
 *
 * @example
 * function createTier<T extends string>(name: ConstParam<T>) { ... }
 * createTier('bronze'); // T is 'bronze', not string
 */
export type ConstParam<T> = T;