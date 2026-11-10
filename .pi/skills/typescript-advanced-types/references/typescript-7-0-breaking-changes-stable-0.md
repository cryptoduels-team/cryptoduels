# typescript-advanced-types — material de referencia

## TypeScript 7.0 — Breaking Changes (stable 08 jul 2026)

⚠️ CryptoDuels es **dual-TS**: root, `apps/worker` y `contracts` compilan con TypeScript 7.0.2 (Go-native), mientras `apps/web` usa el alias `npm:@typescript/typescript6@6.0.2` porque `@wagmi/cli` no soporta TS 7.0 (no expone API programática estable) ni typescript-eslint (necesita `@typescript/typescript6` para side-by-side).

### Breaking changes desde 6.x

| Cambio | Impacto | Accion CryptoDuels |
|--------|---------|-------------------|
| `stableTypeOrdering: true` **default irreversible** — no se puede deshabilitar | Orden de tipos determinista. Build reproducible. | Ignorar — es default, no requiere config |
| Unicode code points en template literal types | `HeadTail<"😀abc">` = `["😀", "abc"]` en vez de `["\ud83d", "\ude00abc"]` | Breaking para utilidades de string que modelan UTF-16 code units (ej. `string Length`) |
| `target: es5` y `downlevelIteration` removidos | Hard error si se usan | CryptoDuels usa `target: esnext` — sin impacto |
| `moduleResolution: classic` y `module: amd, umd, systemjs, none` removidos | Hard error | CryptoDuels usa `bundler` — sin impacto |
| `baseUrl` removido | `paths` debe ser relativo a project root | Verificar tsconfig — si no usa `baseUrl`, sin impacto |
| `/// <reference no-default-lib />` ignorado bajo `skipDefaultLibCheck` | Directiva sin efecto | Sin impacto si no se usa |
| `asserts` en imports → usar `with` keyword | Alineacion con import attributes ECMAScript | Sin impacto si no se usa |
| `eslint`/`--noUncheckedSideEffectImports` default true | Imports sin efectos secundarios tienen `typeof` safety | Verificar imports laterales |

### Config changes por defecto en TS 7.0

```jsonc
{
  "compilerOptions": {
    "strict": true,              // default antes, se mantiene
    "module": "esnext",          // default — se mantiene
    "noUncheckedSideEffectImports": true,  // NUEVO default
    "types": [],                 // NUEVO: listar @types explicitamente — ej: ["node"]
    "libReplacement": false,     // default antes, se mantiene
    "rootDir": "./",             // NUEVO: antes inferido desde include
    "stableTypeOrdering": true   // NUEVO: irreversible, no puede deshabilitarse
  }
}
```

### Parallelization Flags (TS 7.0 — no aplica a TS 6.x)

| Flag | Default | Uso |
|------|---------|-----|
| `--checkers` | `4` | Type-checking workers paralelos (1–N). Mas workers = mas velocidad, mas memoria. |
| `--builders` | implicito | Project reference builders paralelos (monorepos con many projects) |
| `--singleThreaded` | off | Disable todo parallellization — para debugging o CI con recursos limitados |

Config: `"checkers": 4, "builders": 1` en tsconfig. Multiplicative: `--checkers 4 --builders 4` = hasta 16 type-checkers simultaneos.

### JSDoc Changes (TS 7.0 — no breaking para .ts, pero impacta mixed codebases)

- `@enum` no es especial — usar `@typedef` sobre `(typeof Enum)[keyof typeof Enum]`
- Values no useds donde types se esperan — usar `typeof x`
- Postfix `!` no soportado — usar `T` directamente
- JSDoc analysis more consistent con .ts files

### Side-by-side con `@typescript/typescript6` (npm alias)

CryptoDuels pin actual: `npm:@typescript/typescript6@6.0.2` en apps/web/package.json.
TS 7 ships no programmatic API (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) — tooling necesita TS 6.0 API via alias.

```jsonc
// apps/web/package.json — npm alias para tooling
{
  "devDependencies": {
    "typescript": "npm:@typescript/typescript6@6.0.2"
  }
}
```

`@wagmi/cli`, `@types/*`, y herramientas con API programática usan TS 6.0 importada via alias. `tsc` directo apunta a TS 7.0.2 del root (Go-native).

---

## TS 6.0 Performance (2026-03-17, reference — ahora default en TS 7.0)

En TS 7.0, estos cambios de default son permanentes (no flags):

| Default TS 7.0 | Impacto |
|----------------|---------|
| `types: []` | -20–50% build time (no auto-incluye @types/*) |
| `libReplacement` off | Elimina overhead de resolución fallida en cada lib |
| `stableTypeOrdering: true` | Orden determinista irreversible — recompilacion reproducible |
| `--checkers` (default 4) | Type-checking paralelo — 8–12x build speedup en projects grandes |
| `--singleThreaded` | Debugging / debugging comparativo con TS 6.0 |

### Benchmark real (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)

| Codebase | TS 6 | TS 7 (default) | Speedup | Memory delta |
|----------|------|----------------|---------|--------------|
| VS Code | 125.7s | 10.6s | **11.9x** | -18% |
| Sentry | 139.8s | 15.7s | **8.9x** | -6% |
| Playwright | 12.8s | 1.47s | **8.7x** | -11% |
| Slack (CI) | 7.5 min | 1.25 min | **6x** | — |

---

## Anti-Patterns

| Anti-pattern | Problema | Solución |
|-------------|----------|----------|
| `any` en lógica de negocio | Pierde type safety | `unknown` + type guards |
| `as` casting sin runtime check | Oculta bugs — "mentirle a TS" | Discriminated unions, narrowing real |
| Deep conditional types en hot path | Build lento (recursión type-level) | Limitar profundidad con counter param |
| Brand type como `as Address` sin validar | Falsedad de tipos — el brand no protege si no hay smart constructor | Usar Zod smart constructors en frontera |
| ABI sin `as const` | Sin inferencia — args/return son `any` | Siempre `as const` o `@wagmi/cli` |
| `boolean \| true` en conditional | `true` es subtipo — union redundante | `extends boolean` directamente |
| `satisfies z.ZodType<T>` unidireccional | Campo nuevo en schema compila sin error | Assertion bidireccional — ver references/ |
| Barrel exports + types | Tree-shaking imposible | `import type { X } from './x'` siempre |

## Best Practices

1. `unknown` sobre `any` — fuerza narrowing explícito
2. `interface` para object shapes — mejores mensajes de error
3. `type` para unions, branded types, y tipos complejos
4. `<const T>` para preservar literales en funciones genéricas
5. `satisfies` + `as const` para configs (valida Y preserva literales)
6. Brand types en **todas** las entidades del dominio (DuelId, Address, Amount)
7. Smart constructors con Zod en la frontera del sistema — cross-ref `data-validation-patterns`
8. Exhaustive switch con `never` en todas las discriminated unions
9. `type-only imports` siempre (`import type`) — mejora build TS 6.0
10. Testear tipos complejos con `expectTypeOf` (Vitest) — archivos `.test-d.ts`

> Pattern genéricos (Builder, API Client, Event Emitter) en `references/advanced-patterns.md`.
> Zod 4.4.3: `z.codec()` para transforms bidireccionales encode/decode — cross-ref `data-validation-patterns`.

## TypeScript 7.1 beta (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/)

Beta publicado 2026-10-20. **No estable** — no migrar hasta stable.

| Feature | Impacto CryptoDuels |
|---|---|
| Source Phase Imports (`import source`) | Sin impacto — no se usa |
| `Promise.allKeyed()` (Map<string, T>) | Potencial para parallel on-chain reads con keying — aún no implementado |
| `Iterator.zip()` | Nueva lib method — sin impacto actual |
| `--target es2026` | Sin impacto — repo en ES2022/ESNext |
| Import Attributes in Ambient Modules | Sin impacto — no tiene ambient modules con attributes |
| Biome 2.6.6 compat | No hay statement published — ver https://registry.npmjs.org/@biomejs/biome |

Si TS 7.1 estabiliza antes de TS 8, evaluar migración nuevamente con @wagmi/cli + Volar.
