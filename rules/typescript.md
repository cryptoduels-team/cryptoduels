# TypeScript / JavaScript

> Part of CryptoDuels GGA rules — see GGA-rules.md
>
> **Automatizado, no se repite aquí** (ver `docs/product/CONVENTIONS.md` §«Capa 1»):
> `strict` e `noImplicitAny` (tsconfig) · `noEnum` · `useImportType` · `noBarrelFile` (biome.json).

REJECT if:
- `as` casting without justification — prefer discriminated unions
- `forwardRef` usage — React 19 passes `ref` directly as a prop (BLOCKER)

REQUIRE:
- `interface` for object shapes, `type` for unions/complex types
- `satisfies` for constraint validation preserving literal types
- Exhaustive checks with `never` in switch statements
