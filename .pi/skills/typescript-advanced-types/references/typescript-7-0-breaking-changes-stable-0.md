# typescript-advanced-types — material de referencia

## TypeScript 7.0 — Breaking Changes (anuncio 08 jul 2026)

⚠️ CryptoDuels es **dual-TS**: root, `apps/worker`, `packages/shared` y `contracts` compilan con TypeScript 7.0.2 (Go-native); `apps/web` pin-ea `typescript: npm:@typescript/typescript6@6.0.2` para el tooling que necesita la API programática del compilador clásico (TS 7 no la expone; TS 7.1 la publica). El paquete `@typescript/typescript6` también instala el binario `tsc6`, así ninguno de los dos `tsc` choca. Fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

Biome 2.6.6 es el linter del repo (no hay typescript-eslint), así que la convivencia 6/7 no depende del linter.

### Breaking changes desde 6.x

| Cambio | Impacto | Accion CryptoDuels |
|--------|---------|-------------------|
| `stableTypeOrdering: true` **default irreversible** — no se puede deshabilitar | Orden de tipos determinista. Build reproducible. | Ignorar — es default, no requiere config |
| Unicode code points en template literal types | `HeadTail<"😀abc">` = `["😀", "abc"]` en vez de `["\ud83d", "\ude00abc"]` | Breaking para utilidades de string que modelan UTF-16 code units (ej. `string Length`) |
| `target: es5` y `downlevelIteration` removidos | Hard error si se usan | CryptoDuels usa `target: es2022` — sin impacto |
| `moduleResolution: classic` / `node` / `node10` y `module: amd, umd, systemjs, none` removidos | Hard error; recomendados `bundler`/`nodenext` y `esnext`/`preserve` | CryptoDuels usa `bundler`/`nodenext` — sin impacto |
| `baseUrl` removido | `paths` debe ser relativo a project root | Root tsconfig ya usa `paths` relativos, sin `baseUrl` — sin impacto |
| `esModuleInterop` y `allowSyntheticDefaultImports` **no pueden ser `false`** | Hard error | root declara `esModuleInterop: true` ✅; no añadir `allowSyntheticDefaultImports: false` |
| `alwaysStrict` asumido `true` — no se puede poner a `false` | Hard error | No declararlo |
| `module` keyword prohibido en `namespace` declarations | Hard error en código legacy de namespaces | Sin impacto — código ESM |
| `/// <reference no-default-lib />` ignorado bajo `skipDefaultLibCheck` | Directiva sin efecto | Sin impacto si no se usa |
| `asserts` en imports → usar `with` keyword | Alineacion con import attributes ECMAScript | Sin impacto si no se usa |
| `noUncheckedSideEffectImports: true` por default | Imports sin efectos secundarios tienen `typeof` safety | Hay que importar el `.css`/asset real o declararlo (`declare module`) |

### `--watch` y paralelización

`--watch` fue **reconstruido** sobre el file-watcher del bundler Parcel portado a Go (la stdlib de Go no trae watching de archivos). Consecuencia práctica: mejor latencia de re-check tras editar en `apps/worker` (`tsc --watch`) y menos falsos disparos de reload — no requiere config. `--checkers` (default 4), `--builders` y `--singleThreaded` son **experimentales** en 7.0. Misma fuente.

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
| `--checkers` | `4` | Type-checking workers paralelos, **experimental** (1–N). Mas workers = mas velocidad, mas memoria. |
| `--builders` | implicito | Project reference builders paralelos, **experimental** (monorepos con many projects) |
| `--singleThreaded` | off | Disable todo parallellization — para debugging o CI con recursos limitados |

Config: `"checkers": 4, "builders": 1` en tsconfig. Multiplicative: `--checkers 4 --builders 4` = hasta 16 type-checkers simultaneos.

### JSDoc Changes (TS 7.0 — no breaking para .ts, pero impacta mixed codebases)

- `@enum` no es especial — usar `@typedef` sobre `(typeof Enum)[keyof typeof Enum]`
- Values no useds donde types se esperan — usar `typeof x`
- Postfix `!` no soportado — usar `T` directamente
- JSDoc analysis more consistent con .ts files

### Side-by-side con `@typescript/typescript6` (npm alias)

CryptoDuels pin actual: `npm:@typescript/typescript6@6.0.2` en `apps/web/package.json`; el root tiene además `@typescript/typescript6: 6.0.2` y `typescript: 7.0.2`. La línea JS upstream está en 6.0.3 (https://github.com/microsoft/TypeScript/releases) — el pin 6.0.2 se mantiene como project pin hasta que typescript-eslint soporte TS 7; no bumpar a 6.0.3 como parte de otra tarea.
TS 7 no incluye API programática (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/); el paquete de compatibilidad la re-exporta y añade el binario `tsc6`.

```jsonc
// apps/web/package.json — npm alias para tooling que usa el compilador clásico
{
  "devDependencies": {
    "typescript": "npm:@typescript/typescript6@6.0.2"
  }
}
```

Ese `typescript` resuelve a la API 6.0 para el tooling de `apps/web` (Next.js). Los paquetes que importan `typescript` desde el root (`apps/worker`, `packages/shared`, `contracts`) obtienen TS 7.0.2 y su `tsc` nativo.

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

Beta publicado 2026-10-20. **No estable** — no migrar hasta stable. Lo relevante para el dual-TS: 7.1 trae **API nueva** (entry points `typescript/sync`, etc.), que es el disparador para retirar el alias de `apps/web` si su tooling la usa.

| Feature | Impacto CryptoDuels |
|---|---|
| Nueva API (entry points `typescript/sync`/`async`/`fs`/`ast`, APIs disposable con `using`, snapshots incrementales, filesystems virtuales) | Disparador de migración para `apps/web` cuando haya stable — la API clásica monolítica que justifica el alias desaparece |
| Source Phase Imports (`import source`) | Sin impacto — no se usa |
| `Promise.allKeyed()` / `allSettledKeyed()` | Potencial para parallel on-chain reads con keying — aún no implementado |
| `Iterator.zip()` / `zipKeyed()`, `chunks`, `join`, `includes` en `--lib esnext` | Nueva lib method — sin impacto actual |
| `--target es2026` (estable) + `--lib es2026` | Sin impacto — repo en ES2022/ESNext |
| Import Attributes in Ambient Modules | Sin impacto — no tiene ambient modules con attributes |
| Content mappers (nuevo plugin point) | Sin impacto hoy — interesante si se escribe tooling propio |

Si TS 7.1 estabiliza antes de TS 8, evaluar migración de `apps/web` con el tooling de Next.js.
