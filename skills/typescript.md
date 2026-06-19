# TypeScript / JavaScript Review Rules

REJECT if:

- `any` type without `// @ts-expect-error` justification
- `implicit any` — `strict: true` always. Use `unknown` + type guards.
- `as` casting without justification — prefer discriminated unions
- barrel exports (`index.ts` re-exporting everything) — causes bundle bloat
- `enum` keyword — use `as const` object + union type (`typeof X[keyof typeof X]`)
- `import type` missing for type-only imports
- `forwardRef` — React 19 passes `ref` directly as a prop

PREFER:

- `interface` for object shapes, `type` for unions/complex types
- `satisfies` for constraint validation preserving literal types
- Exhaustive checks with `never` in switch statements
