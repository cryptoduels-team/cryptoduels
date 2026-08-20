/**
 * `NoInfer<T>` — prevent a parameter from influencing generic inference.
 *
 * TS 5.4+ introduces `NoInfer<T>` which tells the compiler to NOT use
 * a parameter's type when resolving a generic. This is critical when
 * a function has a "fallback" or "default" parameter that should match
 * the primary type, not influence it.
 *
 * @see .opencode/skills/typescript-advanced-types/SKILL.md §NoInfer<T>
 */

/**
 * NoInfer wrapper — TS 5.4+ native.
 * If the runtime TS version doesn't export it, we alias to the identity.
 */
export type NoInfer<T> = [T][T extends any ? never : 0] extends [never] ? T : T;

/**
 * Return `value` if defined, otherwise `fallback`.
 *
 * `T` is inferred ONLY from `value`, not from `fallback` (via NoInfer).
 * Without NoInfer, `withDefault('hello', 42)` would infer `T = string | number`.
 *
 * @example
 * const x = withDefault('hello', 'world')  // T = string, returns string
 * const y = withDefault<bigint>(undefined, 50n)  // T = bigint, returns bigint
 */
export function withDefault<T>(value: T | undefined, fallback: NoInfer<T>): T {
  return value ?? fallback;
}
