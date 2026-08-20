/**
 * `const` type parameters — preserve literal types in generic functions.
 *
 * `<const T>` (TS 5.0+) prevents TypeScript from widening literal types
 * to their base types when inferring generics. Without `const`, an array
 * `['pending', 'settled']` infers as `string[]`. With `const`, it infers
 * as `readonly ['pending', 'settled']`.
 *
 * @see .opencode/skills/typescript-advanced-types/SKILL.md §const Type Parameters
 */

/**
 * Create a readonly tuple preserving literal types via `<const T>`.
 *
 * @example
 * const labels = makeConst(['pending', 'settled'])
 * // type: readonly ['pending', 'settled'] — literals preserved
 */
export function makeConst<const T extends readonly unknown[]>(values: T): T {
  return values;
}

/**
 * Create a readonly tuple from individual arguments, preserving order.
 *
 * @example
 * const games = constTuple('coin_flip', 'dice', 'higher_lower')
 * // type: readonly ['coin_flip', 'dice', 'higher_lower']
 */
export function constTuple<const T extends readonly unknown[]>(...values: T): T {
  return values;
}

/**
 * Extract a literal union from a `const` array.
 *
 * @example
 * const gameTypes = ['coin_flip', 'dice'] as const
 * type Values = ConstValues<typeof gameTypes> // 'coin_flip' | 'dice'
 */
export type ConstValues<T extends readonly unknown[]> = T[number];

/**
 * Extract literal keys from a `const` object.
 *
 * @example
 * const config = { vrf: 1, skill: 2 } as const
 * type Keys = ConstKeys<typeof config> // 'vrf' | 'skill'
 */
export type ConstKeys<T> = keyof T;

/**
 * Flatten intersection types for readable hover tooltips.
 *
 * @example
 * type Flat = Prettify<{ a: string } & { b: number }>
 * // hover shows { a: string; b: number } instead of { a: string } & { b: number }
 */
export type Prettify<T> = { [K in keyof T]: T[K] } & {};
