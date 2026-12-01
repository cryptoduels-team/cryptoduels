---
name: typescript-expert
version: "7.0.2 (root/worker/contracts/shared) + @typescript/typescript6@6.0.2 (apps/web; patch 6.0.3 disponible)"
verified: 2026-12-01
description: TypeScript expert - type-level programming, performance optimization, migration strategies, modern tooling, debugging. Use for complex TS issues, type gymnastics, build performance, and architectural decisions.
trigger: "cuando trabajes con TypeScript avanzado, migracion TS, build performance, o type gymnastics"
scope: shared
auto_invoke:
  - "resolver issues complejos de TypeScript"
  - "optimizar build performance TS"
  - "migrar entre versiones TypeScript"
  - "decisiones arquitecturales TS"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-12-01. CryptoDuels **ya type-checkea con TS 7.0.2** (Go-native) en root, `apps/worker`, `contracts` y `packages/shared`. `apps/web` es la única excepción y lleva `"typescript": "npm:@typescript/typescript6@6.0.2"` **a propósito**: `eslint-config-next` arrastra `typescript-eslint`, que importa la API del compilador JS y no soporta TS 7 (`typescript-eslint does not support TS 7.0`). Condición de salida verificada 2026-11-06: issue https://github.com/typescript-eslint/typescript-eslint/issues/10940 (abierto). TS 7.0.2 = latest stable (7.0 GA 08 jul 2026) (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/). TS 7.1 beta 2026-10-20 (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/). `tsc` ya **no** emite en nuestro pipeline: worker emite con `tsup`, web con Next/Turbopack; TS 7 se usa para `--noEmit` y tipos.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/tsconfig-strict.json` — load only when configuring or auditing `tsconfig.json` strict settings
> - `references/typescript-cheatsheet.md` — load only when looking up a specific TypeScript pattern or syntax
> - `references/utility-types.ts` — load only when working with advanced utility types or type-level programming
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# TypeScript Expert

## Version Landscape (Nov 2026)

| Version | Status | Key Features |
|---------|--------|-------------|
| **6.0.3** | **Latest 6.x stable (2026-04-16)** | Patch sobre 6.0 GA con bugfixes y ajustes de DOM types Temporal. **apps/web declara 6.0.2 — 6.0.3 disponible sin breaking** (fuente: https://github.com/microsoft/TypeScript/releases) |
| **6.0** | **GA Mar 23, 2026** | Nuevos defaults (strict, esModuleInterop always on), ES2025 support, `using` keyword, Temporal API types, `--stableTypeOrdering`, Map upsert methods, `--ignoreConfig`, `#/` subpath imports, `--moduleResolution bundler` + `--module commonjs`. Deprecated: target ES5, moduleResolution `node10`/`classic`/`node`, `outFile`, `module` AMD/UMD/SystemJS — removed en 7.0 |
| **5.9.3** | Previous stable | `import defer` (stage-3), `--module node20`, type instantiation caching |
| **7.1.0-beta** | **Beta (2026-10-20)** | Import Attributes in Ambient Modules, Source Phase Imports, `--target es2026`, `Promise.allKeyed`, `Iterator.zip`, nueva API Go. `typescript-eslint` ya tiene branch con soporte TS 7.1. Fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/ |
| **5.8** | Stable | `--erasableSyntaxOnly`, `require()` of ESM in nodenext, return type narrowing |
| **7.0.2** | **Latest stable (ago 2026)** | Go-native, ~10x faster, 3x less memory. CLI `tsc`. `--stableTypeOrdering: true` IRREVERSIBLE default. `--checkers` (default 4), `--builders` parallelization. `--watch` re-implementado con Parcel watcher ported to Go. LSP nativo. Breaking: deprecaciones de TS 6.0 = hard errors. Breaking: template literal types now preserve Unicode code points. **Sin API del compilador JS** → `typescript-eslint` no soporta 7.0 (issue #10940); `tsc6` binario via `@typescript/typescript6`. Adoptado por Bloomberg, Canva, Figma, Google, Vercel, Linear, Notion, Slack. (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) |
| **7.0** | Stable (08 jul 2026) | Go-native, ~10x faster, 3x less memory. CLI `tsgo`. Stable programmatic API en 7.1. `--stableTypeOrdering: true` by default. Breaking: deprecaciones de TS 6.0 ahora son **hard errors** (no suprimibles). Adoptado por Bloomberg, Canva, Figma, Google, Vercel, Linear, Notion. |
| **7.1.0-beta** | Beta (2026-10-20) | Import Attributes in Ambient Modules, Source Phase Imports, `--target es2026`, `Promise.allKeyed`, `Iterator.zip`, nueva API Go. `typescript-eslint` ya tiene branch con soporte TS 7.1. Fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/ |

**CryptoDuels** (Nov 2026, leído de `package.json`): Root `"typescript": "7.0.2"` + `"@typescript/typescript6": "6.0.2"` (dual-TS coexistencia). `apps/web`: `"typescript": "npm:@typescript/typescript6@6.0.2"` — alias por `eslint-config-next` → `typescript-eslint`, **no** por `@wagmi/cli` (no está en el repo). `apps/worker`, `contracts`, `packages/shared`: `7.0.2`. `moduleResolution: "bundler"` (web), `"nodenext"` (worker). Root `tsconfig.json`: `strict: true`, `target: ES2022`, `rootDir: "."`, `stableTypeOrdering: true`, `types: ["react", "node", "trusted-types"]`, sin `baseUrl`. Next.js 16.4.5 + Turbopack. Biome 2.6.6 (lint root). Turborepo 2.11. pnpm 12.5.1.

## TS 6.0: Breaking Changes & New Defaults

TS 6.0 es el ultimo release basado en JS ("Strada"). GA **Mar 23, 2026** (v6.0.0). Patch actual: **6.0.3** (abr 2026). TS 7.0 stable **08 jul 2026** es el primer release Go-native ("Corsa"). **NO habra TS 6.1** — solo patches de seguridad/regresiones en 6.x. TS 7.0.2 es latest stable (ago 2026).

### Nuevos Defaults (ya no necesitan configuracion explicita)
- `strict: true` — siempre activo
- `esModuleInterop: true` — siempre activo
- `allowSyntheticDefaultImports: true` — siempre activo
- `alwaysStrict: true` — todo codigo asume JS strict mode
- **`types: []`** — ahora array vacío por defecto (antes: auto-include todos los `@types/*`). Mejora build time **20-50%** en proyectos que no declaran el array. CryptoDuels ya tiene `types` explícito — sin impacto.
- `target: ES2023` — nuevo default (antes: ES3). `module: ESNext` — nuevo default.

> **CRITICO para Next.js 16**: Aunque TS 6.0 defaultea `strict: true`, Next.js 16 REESCRIBE `tsconfig.json` durante `next build` y pone `strict: false` si no lo encuentra explicitamente. NUNCA quitar `strict`, `module`, ni `esModuleInterop` del tsconfig.

### Deprecaciones (warnings en TS 6.0, suprimible con `"ignoreDeprecations": "6.0"`, **eliminados en 7.0**)

**CORRECCION**: Nada se elimino en TS 6.0 — todo sigue funcionando con la flag de silencio. Los errores TS5101 (option deprecated) y TS5107 (option=value deprecated) son los que veras:

- `target: "ES5"` → minimo `"ES2015"` (TS5107)
- `moduleResolution: "node10"` / `"node"` → usar `"bundler"` o `"nodenext"` (TS5107)
- `moduleResolution: "classic"` → deprecated, NO eliminado todavia (TS5107)
- `--outFile` — usar bundlers externos (TS5101)
- `module: "AMD"`, `"UMD"`, `"SystemJS"` — deprecated, removed en 7.0 (TS5107)
- `module` keyword como alias de `namespace`
- Import assertion syntax (`assert {}`) — extendido a `import()` calls en stable (usar `with {}`)

**Migration tool**: `ts5to6` (experimental, oficial de Microsoft) — ajusta `baseUrl` y `rootDir` automaticamente en codebase.

### TS 7.0 Breaking Changes (DEPRECACIONES → HARD ERRORS)

En TS 7.0, las flags deprecadas en TS 6.0 se vuelven **errores duros** (no suprimibles ni con `"ignoreDeprecations"`):
- `target: es5` — ya no soportado (minimo `"ES2015"`, crypto: `"ES2022"`)
- `downlevelIteration` — eliminado (no necesario con `es2015+`)
- `moduleResolution: "node"` / `"node10"` — usar `"bundler"` o `"nodenext"`
- `module: "amd"`, `"umd"`, `"systemjs"`, `"none"` — usar `"esnext"` o `"preserve"`
- `baseUrl` — eliminado, usar `paths` relativo al project root
- `moduleResolution: "classic"` — usar `"bundler"` o `"nodenext"`
- `esModuleInterop: false` / `allowSyntheticDefaultImports: false` — ya no permitidos
- `alwaysStrict: false` — ya no permitidos
- `module` keyword como alias de `namespace` — ya no permitido
- `asserts` en imports → usar `with` keyword (import attributes)
- `/// <reference no-default-lib />` — ya no respetado con `skipDefaultLibCheck`
- `--stableTypeOrdering` — IRREVERSIBLE: true by default, no se puede desactivar. Alinea inferencia de tipos con TS 7.0.
- `noUncheckedSideEffectImports` — ahora active por defecto: `import './side-effect'` donde el módulo solo aporta tipos es hard error. Revisar imports de solo-effectos al migrar (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/).

### TS 7.0: Breaking — Template Literal Unicode

Template literal types ahora tratan Unicode code points como unidades semanticas (no UTF-16 code units):
```typescript
type HeadTail<S> = S extends `${infer Head}${infer Tail}` ? [Head, Tail] : never;
type Result = HeadTail<"😀abc">;
// En 7.0: ["😀", "abc"]     (code point unitario)
// Pre-7.0: ["\ud83d", "\ude00abc"]  (UTF-16 surrogate split)
```
Impacto: breaka utilities de type-level string manipulation que modelaban UTF-16 code units (ej. `Length` de strings con emojis).

### TS 7.1 Beta (2026-10-20) — Preview

**Import Attributes in Ambient Modules**: usar `with` en ambient context (`declare module`): fuente https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/.

**Source Phase Imports**: `import source` para acceder al módulo fuente como objeto — util para SSR/hydration.

**`--target es2026`** + nuevas lib: `Promise.allKeyed` (resuelve mapa de Promises manteniendo keys), `Iterator.zip` (combina múltiples iterables).

**Nueva API Go** en TS 7.1: programmatic API estable que reemplaza la inexistente en 7.0 — entry points `typescript/sync`, `typescript/async`, `typescript/fs`, `typescript/ast` (objects desposables con `using`/`Symbol.dispose`), con snapshots incrementales para tooling que construye sobre la API. `typescript-eslint` ya tiene branch con soporte 7.1. Fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/.

CryptoDuels: estas features son **preview-only** — NO usar en producción. Evaluar al llegar a stable; el alias de `apps/web` se retira cuando `typescript-eslint` publique soporte 7.x estable (issue #10940).

### New TS 7.0 Flags

- **`--checkers`** (default: 4) — controla cantidad de type-checker workers paralelos. Range: 1..N. Más workers = más rápido pero más memoria.
- **`--builders`** — controla project reference builders paralelos. Multiplicativo con `--checkers`.
- **`--singleThreaded`** — deshabilita toda paralelizacion (debugging, debugging comparativo, recursos limitados).

### Nuevas Features
- **`using` keyword** (Resource Management): auto-dispose via `[Symbol.dispose]`
```typescript
async function query() {
  using connection = await getConnection() // auto-dispose al salir del scope
  return connection.execute('SELECT ...')
}
```
- **ES2025 target/lib**: `RegExp.escape`, `Promise.try`, Iterator/Set methods. Nuevo `--target es2025` y `--lib es2025`
- **Temporal API types**: soporte built-in via `--target esnext` o `"lib": ["esnext"]` (granular: `temporal.esnext`)
- **Map upsert methods**: `Map.getOrInsert()` y `Map.getOrInsertComputed()` (Stage 4, en `esnext` lib)
- **`#/` subpath imports**: soporte para `#/` como prefijo en imports (Node.js PR #60864). Funciona con `node20`, `nodenext`, `bundler`
- **`--moduleResolution bundler` + `--module commonjs`**: antes solo con `esnext`/`preserve`, ahora tambien con `commonjs` (upgrade path desde `node10`)
- **`--ignoreConfig`** (TS 7.0): compila archivos con defaults de TS ignorando `tsconfig.json` — necesario para builds CLI cuando `tsconfig.json` existe en cwd
- **`--stableTypeOrdering`** (TS 6.x: flag opcional; **TS 7.x: true IRREVERSIBLE default**) — flag que alinea el orden de tipos con TS 7.0 (parallelized type checking). En TS 7.0 no se puede desactivar. Solo para preparacion migracion en TS 6.x — **hasta 25% mas lento**. No usar en desarrollo diario
- **Generic call type checking**: ajuste en inferencia de function expressions en generic calls/JSX — puede requerir type arguments explicitos en algunos casos
- **Improved method inference**: arrow → method syntax ya no rompe type safety
- **`"use strict"` incondicional**: ahora incluido en todo output no-ESM

## Workflow

1. Leer `tsconfig.json`, `package.json` (Read/Grep, no shell)
2. Identificar categoria y complejidad
3. Aplicar solución — validar con `pnpm typecheck` / `pnpm vitest run`

## Type-Level Programming

### Branded Types
```typescript
type Brand<K, T> = K & { __brand: T }
type UserId = Brand<string, 'UserId'>
type OrderId = Brand<string, 'OrderId'>

// Previene mezclar primitivos de dominio
function processOrder(orderId: OrderId, userId: UserId) { }
```

### Conditional Types

`T extends Cond ? A : B` — distribuye sobre union types por defecto. Usar `[T] extends [Cond]` para no-distributivo. `infer R` para extraer tipos internos (`Promise<infer R>`). Ver cheatsheet para ejemplos de `DeepReadonly`, `UnwrapPromise`, template literal types.

- **Limite de recursion**: ~10 niveles; más provoca "Type instantiation is excessively deep". Usar `interface extends` en vez de `type &` para tipos de objetos.

### `satisfies` + const assertions

`satisfies` valida constraint en build time pero preserva literal types (a diferencia de type annotation que widea). `as const` para inference máxima — ver cheatsheet para ejemplos.

### Const-Derived Types (Single Source of Truth)
Define the `const` object first, derive the type via `typeof`. Never maintain a type and a const separately:
```typescript
// GOOD — single source of truth
const GAME_TYPES = { COIN_FLIP: 0, DICE: 1, HIGHER_LOWER: 2 } as const;
type GameType = typeof GAME_TYPES[keyof typeof GAME_TYPES]; // 0 | 1 | 2

// BAD — two sources that can drift
type GameType = 0 | 1 | 2;
const GAME_TYPES = { COIN_FLIP: 0, DICE: 1, HIGHER_LOWER: 2 };
```

## Performance Optimization

### Type Checking
```bash
# Diagnostico (pnpm, nunca npx en este repo)
pnpm exec tsc --extendedDiagnostics --incremental false | grep -E "Check time|Files:|Lines:|Nodes:"

# Trace de performance (TS 5.9: mejorado con type instantiation caching)
pnpm exec tsc --generateTrace trace --incremental false
pnpm dlx @typescript/analyze-trace trace
```

> En `apps/web` ese `tsc` es 6.0.2 (alias); en root/worker es 7.0.2. Para medir el salto real, `pnpm --filter worker exec tsc --extendedDiagnostics`.

**Fixes comunes para compilacion lenta:**
1. Reemplazar type intersections con interfaces (`interface` > `type &`)
2. Splitear union types grandes (>100 miembros)
3. Evitar circular generic constraints
4. `skipLibCheck: true` — mejora significativa en proyectos grandes
5. `incremental: true` con `.tsbuildinfo`
6. Configurar `include`/`exclude` precisamente

**TS 6.0 Incremental rebuild**: 40-60% mas rapido con el nuevo caching agresivo de resolución de tipos. El modo watch se beneficia mas que el full build.

### TS 5.9: Type Instantiation Caching
TS 5.9 cachea instanciaciones de tipos genericos — mejora automatica para proyectos con muchos genericos (como TanStack Query v5 hooks).

### Quick win: `types` array bien acotado (20-50% mejora documentada por MS)

El field `types: ["node", "react", ...]` controla que `@types/*` packages se incluyen automaticamente. Codebase con `types` array explicito (no auto-include) reduce build time **20-50%** segun benchmarks de Microsoft TS team. CryptoDuels ya lo aplica:
```json
"types": ["node", "react", "react-dom", "ws", "pg", "file-saver", "qrcode"]
```
**Auditar trimestralmente**: tipos no usados en runtime importan menos pero tipos referenciados en build sí. Eliminar lo que no aplica.

### Monorepo: Turborepo + TS Project References (CryptoDuels)

CryptoDuels usa Turborepo + pnpm workspaces. Performance baseline:
- Turborepo 2.0+ reduce **68-74%** incremental build times en monorepos >500 packages compartidos
- Cache key incluye **TS compiler flags de tsconfig.json** — cambiar `exactOptionalPropertyTypes` invalida cache de todos los packages afectados
- `tsBuildInfoFile` por package + `composite: true` en `packages/shared/tsconfig.json` para project references

Setup real de `turbo.json` para type-check en el repo:
```json
{
  "tasks": {
    "type-check": {
      "dependsOn": ["^build"],
      "inputs": ["**/*.ts", "tsconfig.json", ".tsbuildinfo"],
      "outputs": [".tsbuildinfo"]
    }
  }
}
```
- `dependsOn: ["^build"]` — primero se construye `packages/shared` y **después** se type-checkea quien lo consume (el type-check de las apps resuelve `dist/*.d.ts`, no `src/`)
- `outputs: [".tsbuildinfo"]` — cachea el incremental info entre runs
- Filtros: `pnpm turbo type-check --filter=web` para type-check aislado

> **Gotcha CryptoDuels**: `packages/shared` declara `composite: true`, `declaration: true`, `declarationMap: true`, `outDir: ./dist` — apps/web y apps/worker lo consumen como project reference (`references: [{ "path": "../../packages/shared" }]`). Sin esto, cada app re-typechecka shared en cada build. La raiz `tsconfig.json` **sí** tiene `compilerOptions` (es la base que todos los paquetes `extends`) y excluye `apps/worker`, `contracts` y `apps/web/.next`; `apps/worker` y `contracts` corren su propio `tsc` con su propio tsconfig. `contracts` usa `module`/`moduleResolution: "node16"` — válido en TS 7, a diferencia de `node10`/`classic` (hard error).
>
> **2026 path**: `tsc --noEmit` como type-check gate en CI (`tsc` = Go native en TS 7.0). **Ningún paquete emite con `tsc`**: worker emite con `tsup`, web con Next/Turbopack, así que la limitación de emit de TS 7 (hasta `es2021`) no aplica aunque `target` sea `ES2022`. Root `pnpm type-check` = `turbo run type-check && tsc --noEmit -p specs/tsconfig.json`. Cross-ref: `clean-architecture` (enforcement de boundaries via project references).

## Error Patterns

### "The inferred type of X cannot be named"
1. Exportar el tipo explicitamente
2. Usar `ReturnType<typeof function>`
3. Romper dependencias circulares con type-only imports: `import type { X } from './module'`

### "Excessive stack depth comparing types"
1. Limitar profundidad de recursion con conditional types (ver cheatsheet: `NestedArray<T, D>`)
2. Usar `interface extends` en vez de type intersection
3. Simplificar generic constraints

### Module Resolution
- "Cannot find module" con archivo existente:
  1. Verificar `moduleResolution` (`bundler` para Next.js 16/Turbopack)
  2. Verificar `baseUrl` + `paths`
  3. Limpiar cache: `rm -rf node_modules/.cache .tsbuildinfo`

### Missing Type Declarations
```typescript
// types/ambient.d.ts
declare module 'some-untyped-package' {
  const value: unknown
  export default value
}
```

## Node.js Native TS Stripping (estado May 2026)

Type stripping nativo de Node.js evoluciono rapido — ya **stable**, no experimental:
- **Node 22.6+**: `--experimental-strip-types` (flag inicial)
- **Node 22.7+**: `--experimental-transform-types` (acepta enums/namespaces/parameter properties via transformacion)
- **Node 22.18+ y 24.3+**: warnings removed, type stripping enabled by default
- **Node 25.2+**: feature **stabilized** (sin flag)

**Para CryptoDuels** (`apps/worker/`): Node 24 (pin del repo). Type stripping es viable para scripts/tooling pero NO para produccion del worker — el worker tipa con `tsc --noEmit` y emite con `tsup`.

### `tsconfig.json` recomendado para Node native TS

Flags clave: `"noEmit": true`, `"target": "esnext"`, `"module": "nodenext"`, `"rewriteRelativeImportExtensions": true`, `"erasableSyntaxOnly": true`, `"verbatimModuleSyntax": true`.

**Gotchas criticos**:
- `verbatimModuleSyntax: true` es **obligatorio** — sin el, Node no strippea correctamente type imports y los trata como value imports → runtime error
- `rewriteRelativeImportExtensions: true` reescribe `.ts` → `.js` en imports relativos
- `--experimental-transform-types` sigue inestable (decorators, enums-with-values) — produccion = `tsc` + bundler (esbuild/tsup)
- Path aliases (`@/*`) y project references **NO funcionan** con Node native TS

### `erasableSyntaxOnly` (TS 5.8+)

Bloquea features que requieren transformacion:
```json
{ "compilerOptions": { "erasableSyntaxOnly": true } }
```
Prohibe: enums con valores, namespaces con runtime, parameter properties (`constructor(public x: number)`). Migrar enums a `as const` objects (vease seccion Const-Derived Types) y namespaces a ES modules **antes** de adoptar este flag.

## TS 5.9: import defer

Lazy module loading via Stage-3 proposal: `import defer * as utils from './heavy-utils'` — el módulo no se ejecuta hasta primer acceso al export. Mejora startup time en worker. Funciona con `--module node20` o `bundler`. Ver snippet en `references/typescript-cheatsheet.md`.

## Modern Config (CryptoDuels — `tsconfig.json` real, leído 2026-11-17)

```json
{
  "compilerOptions": {
    "noEmit": true,
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable", "ESNext.Disposable"],
    "jsx": "react-jsx",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "rootDir": ".",
    "paths": {
      "@/*": ["./apps/web/src/*"],
      "@cryptoduels/shared/*": ["./packages/shared/*"]
    },
    "stableTypeOrdering": true,
    "types": ["react", "node", "trusted-types"]
  },
  "include": ["apps/web/src/**/*.ts", "apps/web/src/**/*.tsx", "packages/shared/**/*.ts", "apps/web/next-env.d.ts"],
  "exclude": ["node_modules", "apps/worker", "apps/web/.next", "contracts"]
}
```

Lo que este fichero enseña sobre TS 6/7 en la práctica:
- **Sin `baseUrl`**: eliminado en 7.0. `paths` es relativo al root del proyecto — ya migrado.
- **`stableTypeOrdering: true`** explícito: es el default de 7.0 e irreversible, pero en TS 6 (apps/web) hay que declararlo para que la inferencia coincida entre las dos versiones del monorepo.
- **`types` explícito**: con `types: []` por defecto (TS 6.0) el type-check pierde `node`/`react` y todo falla a la vez. Aquí se declara.
- `apps/web/tsconfig.json` **extiende** este y sobreescribe `moduleResolution: "bundler"`, `types: ["trusted-types", "react", "node"]` y `paths` a `packages/shared/dist/*` (consume el `dist`, no el `src`).
- `apps/worker/tsconfig.json` extiende y pone `module`/`moduleResolution: "nodenext"`, `composite: true`, `noEmit: false` (aunque el build real es `tsup`) y `references: [{ "path": "../../packages/shared" }]`.

> **Nota TS 6.0/7.0**: `strict`, `module`, `esModuleInterop` son redundantes con los nuevos defaults pero DEBEN quedarse por el bug de Next.js 16 que reescribe tsconfig (escribe `strict: false` si no lo encuentra). `include`/`exclude` importan: root excluye `apps/worker` y `contracts` — cada uno type-checkea con su propio `tsc`, no con el del root.

### ESM-First
- `"type": "module"` en package.json
- `moduleResolution: "bundler"` para Next.js/Turbopack
- Dynamic imports para CJS: `const pkg = await import('cjs-package')`

## Vitest Type Testing

```typescript
// avatar.test-d.ts
import { expectTypeOf } from 'vitest'
import type { Avatar } from './avatar'

test('Avatar props are correctly typed', () => {
  expectTypeOf<Avatar>().toHaveProperty('size')
  expectTypeOf<Avatar['size']>().toEqualTypeOf<'sm' | 'md' | 'lg'>()
})
```

Cuando testear tipos: librarias publicadas, generics complejos, type utilities, API contracts.

## Migration: JS → TS

`allowJs: true` + `checkJs: true` → renombrar gradual → tipos file by file → strict incremental. CryptoDuels ya es full TS.

## Decoradores TC39 Stage 3

Standard decorators alcanzaron Stage 3 en 2022 y son **estables desde TS 5.0** — sin flags. Stage 4 (native JS) esperado **mid-2026**.

```typescript
// Standard decorator — sin experimentalDecorators
function log(target: Function, ctx: ClassMethodDecoratorContext) {
  return function(this: unknown, ...args: unknown[]) {
    console.log(`Calling ${String(ctx.name)}`)
    return (target as Function).apply(this, args)
  }
}
```

**Configuracion correcta en 2026**: NO poner `experimentalDecorators: true` — eso activa el modo legacy incompatible con el estandar. Simplemente omitir o poner `false`.

**`Symbol.metadata`** (metadata reflection): propuesta **separada**, aun sin Stage 3 a May 2026. `reflect-metadata` sigue siendo propietario/no estandar.

**CryptoDuels**: NO usa DI con decoradores — composition root manual (ver skill `dependency-injection-node`). `experimentalDecorators` no presente en nuestro tsconfig. No necesitamos `reflect-metadata`.

**Gotcha**: NestJS ≥11 y Angular ≥18 usan standard decorators; NestJS <11 requiere `experimentalDecorators: true` + `emitDecoratorMetadata: true` (modo legacy). Los dos modos son incompatibles — no mezclar en un mismo proyecto.

## Biome vs ESLint

| | Biome v2 "Biotype" | ESLint + typescript-eslint |
|---|---|---|
| Velocidad | Rust, muy rapido | Lento con `parserOptions.project` (30s+) |
| Type-aware | Sí desde v2 (sin tsc, via .d.ts scan) | Sí, completo via tsc |
| Cobertura | ~423 reglas, `noFloatingPromises` ~75% | Cobertura total |
| Format | Lint + format unificado | Necesita Prettier aparte |
| Monorepo | Nested `biome.json` desde v2 | Bien soportado |

**CryptoDuels**: dos herramientas, a propósito (no es deuda). `biome check` en root, `packages/`, `apps/worker`, `contracts`, `specs/` (pin root **2.6.6**; latest publicada **2.6.8** — fuente: https://registry.npmjs.org/@biomejs/biome); `eslint .` solo en `apps/web` vía `eslint-config-next/core-web-vitals` (eslint 9.39.5), porque las reglas de Next/React Hooks/Server Components no están en Biome. No hay `typescript-eslint` configurado a mano: entra como dependencia transitiva de `eslint-config-next`, y **esa** es la razón del alias TS 6 en `apps/web` (ver arriba). Consecuencia práctica: cuando edites `apps/web/src/**/*.tsx`, el lint que te aplica no es el de root — usa `pnpm --filter web lint`.

## Code Review Checklist

### Type Safety
- [ ] No implicit `any` — usar `unknown` o tipos propios
- [ ] Null checks habilitados y manejados
- [ ] Type assertions (`as`) justificadas y minimas
- [ ] Discriminated unions para error handling
- [ ] Return types explicitos para APIs publicas

### Performance
- [ ] Complejidad de tipos no causa compilacion lenta
- [ ] No excessive type instantiation depth
- [ ] `skipLibCheck: true` en tsconfig

### Module System
- [ ] Import/export patterns consistentes
- [ ] No dependencias circulares
- [ ] Barrel exports no causan over-bundling
- [ ] Dynamic imports para code splitting

## TS 7.0: Project Corsa (Go nativo)

TS 7.0 stable lanzado **08 jul 2026** (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/).

### Nombres clave
- **Strada** = compilador JS anterior (hasta 6.x) — **ultimo release basado en JS**
- **Corsa** = compilador Go nuevo (7.0+) — **estable desde jul 2026**
- **tsgo** = CLI Go-native en beta (reemplazado por `tsc` en stable TS 7.0)

### Performance (benchmarks oficiales)
- ~10x mas rapido en full builds (VS Code: 77.8s → 7.5s; Playwright: 11.1s → 1.1s)
- ~8x mas rapido en startup del language service
- **~3x menos memoria**
- Shared-memory parallelism via goroutines: type-checking paralelo cross-package real

### Estado estable (jul 2026)
- Type-checking **>95% parity** — ~20.000 test cases, solo 74 fallan vs TS 6.0
- CLI parity completa: `--incremental`, project references, `--build` mode portados
- **LSP nativo**: Language Server Protocol estandar. Mejor compatibilidad con editores no-VS Code
- Adoptado por: Bloomberg, Canva, Figma, Google, Vercel, Linear, Notion, Slack, Vanta, VoidZero
- **Limitaciones actuales**: 
  - Emit pipeline incompleto (solo hasta `es2021` target)
  - No soporta decorators downlevel
  - Sin API programatica estable (llega en 7.1)
  - Vue, MDX, Astro, Svelte, Angular templates: necesitan TS 6.x (no stable API para embeddings)
  - Webpack loaders necesitan TS 6.x API (ver comment de Joe Edwards: webpack espera 7.1)
- **Compatibilidad TS 6/7**: `@typescript/typescript6` expone `tsc6` para coexistencia (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
- Long-term: `tsgo` renombrado a `tsc`, mergeado en `typescript`. Repo `typescript-go` cerrado tras merge
- **JS support changes**: JSDoc analysis reworked para ser mas consistente con .ts analysis. `@enum` ya no reconocido (usar `@typedef`), `@class` ya no hace constructor, postfix `!` ya no soportado. Breaking para projects que usan JS + JSDoc.

### Novedades TS 7.0 RC→Stable (jun→jul 2026)
- `--watch` re-implementado mas eficiente ([blog post jul 8, 2026](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)) — Parcel watcher ported to Go
- Stable programmatic API aplazada a 7.1 — usar `tsc` CLI por ahora
- Editor: completado `auto-imports`, `expandable hovers`, `inlay hints`, `code lenses`, `go-to-source-definition`, `JSX linked editing`, semantic highlighting, `sort imports`, `remove unused imports`
- `@typescript/native-preview` → nightlies ahora en `typescript@next`

### Probar ahora
```bash
# TypeScript 7 stable — `tsc` binario (antes `tsgo`, ahora `tsc` por defecto)
pnpm exec tsc --noEmit                     # type-check sin emit (root/worker = 7.0.2)
pnpm exec tsc -b --noEmit                  # mode build (project references)
pnpm dlx typescript@next --version         # nightlies (reemplaza @typescript/native-preview)
```

**CryptoDuels dual-TS actual** (Nov 2026, leído de `package.json`):
- Root: `"typescript": "7.0.2"` + `"@typescript/typescript6": "6.0.2"` (coexistencia)
- `apps/web`: `"typescript": "npm:@typescript/typescript6@6.0.2"` — el alias es para `typescript-eslint` (via `eslint-config-next`), no para `@wagmi/cli`
- `apps/worker`, `contracts`, `packages/shared`: `7.0.2` — type-check con Go-native
- `tsc6` binario mantiene compatibilidad con tooling que usa la API JS de TS 6; `@typescript/typescript6` reexporta la API de 6.0

Extension VS Code: "TypeScript (Native Preview)". Usa LSP nativo — funciona en editores no-VS Code (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/).

**Instalacion side-by-side (patron real del repo)** (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/):
```json
// package.json raiz
{
  "devDependencies": {
    "typescript": "7.0.2",                              // tsc → Go native, type-check de todo el monorepo
    "@typescript/typescript6": "6.0.2"                   // tsc6 → API JS de 6.0, para tooling que la importa
  }
}
// apps/web/package.json  — paquete que si necesita la API JS
{ "devDependencies": { "typescript": "npm:@typescript/typescript6@6.0.2" } }
```
Condición para poder borrar el alias: que `typescript-eslint` acepte TS 7. `7.1.0-beta` ya expone API en subpaths nuevos (`typescript/sync`, `typescript/ast/is`) pero `require('typescript')` sigue devolviendo el shim y `typescript-eslint` declara peer `>=4.8.4 <6.1.0`. Issue abierto: https://github.com/typescript-eslint/typescript-eslint/issues/10940.

### Alias TS 6 en `apps/web`: cuando se retira
- **No es un bloqueo de migración global**: root, worker, contracts y shared ya corren 7.0.2.
- **La única razón** es `eslint-config-next` → `typescript-eslint` → `require('typescript')` devuelve el shim de versión en 7.0 → aborta antes de lintar (`typescript-eslint does not support TS 7.0`).
- **Emit no participa**: worker emite con `tsup`, web con Next/Turbopack. TS 7 solo hace `--noEmit`. La limitación de emit de TS 7 (hasta `es2021`) no aplica a nuestro pipeline aunque `target` sea `ES2022`.
- **Regla**: no cambies `apps/web` a `7.0.2` "para unificar". Rompes `pnpm --filter web lint`, que es el único lint del frontend.
- **Señal para revisar**: issue #10940 cerrado + release de `typescript-eslint` con peer que acepte 7.x. Hasta entonces, sin trabajo pendiente.
- **TS 7.1 beta** (2026-10-20): API Go estable, import attributes en ambient modules, source phase imports, `--target es2026`, `Promise.allKeyed`, `Iterator.zip` — preview, no usar. Fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/

### Preparacion para migracion 6.0 → 7.0
1. Eliminar deprecaciones de TS 6.0 (no depender de `"ignoreDeprecations": "6.0"`)
2. Probar con `--stableTypeOrdering` para detectar diferencias de inferencia (en TS 6.x; IRREVERSIBLE en 7.x)
3. Verificar que `target` >= `"ES2015"` (idealmente `"ES2022"`)
4. No depender de `baseUrl` (eliminado en 7.0)
5. Usar `moduleResolution: "bundler"` o `"nodenext"` (no `"node10"`)
6. Declarar `types: ["node", "react", ...]` explicitamente (default `[]` en 7.0)
7. Verificar `rootDir` si `tsconfig.json` no esta en `src/` (default `./` en 7.0)
8. No depender de `downlevelIteration` (eliminado en 7.0)
9. Verificar template literal types con emojis — ahora preservan code points (breaks UTF-16 string utils)
10. **TS 7.1 beta**: Import Attributes in Ambient Modules, Source Phase Imports, `Promise.allKeyed`, `Iterator.zip` — feature preview, no usar en produccion. Fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/
11. **Alias de `apps/web`**: se retira cuando `typescript-eslint` acepte TS 7 (issue https://github.com/typescript-eslint/typescript-eslint/issues/10940). Los demás paquetes ya estan en 7.0.2.

## Resources

- [TS Wiki Performance](https://github.com/microsoft/TypeScript/wiki/Performance)
- [Type Challenges](https://github.com/type-challenges/type-challenges)
- [Vitest Type Testing](https://vitest.dev/guide/testing-types)
- [TS 6.0 Announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/)
- [TS 7.0 Beta Announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0-beta/)
- [TS 7.0 Stable (08 jul 2026)](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
- [TS 7.1 Beta (2026-10-20)](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/)
- [TS Native Preview](https://devblogs.microsoft.com/typescript/announcing-typescript-native-previews/) (→ `typescript@next` para nightlies)
- [TS 5.x → 6.0 Migration Guide](https://gist.github.com/privatenumber/3d2e80da28f84ee30b77d53e1693378f)
- [Biome v2 Biotype](https://biomejs.dev/blog/biome-v2/)
- [Biome Latest (2.6.6)](https://registry.npmjs.org/@biomejs/biome)
- [TC39 Decorators Proposal](https://github.com/tc39/proposal-decorators)
