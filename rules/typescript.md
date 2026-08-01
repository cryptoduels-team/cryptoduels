# TypeScript / JavaScript

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- `strict: true` not enabled
- Implicit `any` — use `unknown` + type guards
- Barrel exports (`index.ts` re-exporting everything)
- `as` casting without justification — prefer discriminated unions
- `enum` keyword — use `as const` object + union type (`typeof X[keyof typeof X]`)
- Type-only imports without `import type`
- `forwardRef` usage — React 19 passes `ref` directly as a prop (BLOCKER)

REQUIRE:
- `interface` for object shapes, `type` for unions/complex types
- `satisfies` for constraint validation preserving literal types
- Exhaustive checks with `never` in switch statements