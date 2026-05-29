---
name: typescript-expert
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

> Verificado: 2026-05-29. CryptoDuels usa `typescript: "~6.0.3"` (latest patch, abr 2026). TS 6.0 stable released **Mar 23, 2026**. TS 7.0 Beta lanzado **21 abr 2026** — stable esperado **jun/jul 2026** (API programática estable en **7.1**, meses después).

## Critical Rules

- TypeScript `~6.0.3` (Apr 2026 patch). NEVER drop `strict`, `module`, or `esModuleInterop` from `tsconfig.json` — Next.js 16 rewrites the file during `next build` and will reset `strict: false` if the field is missing.
- TS 6.0 defaults (no longer need explicit config, **9 changed**): `strict: true`, `esModuleInterop: true`, `allowSyntheticDefaultImports: true`, `alwaysStrict: true`, `types: []` (empty — was auto-include all `@types/*`, 20-50% build speedup), `target: ES2025` (floating "latest", actualmente ES2025), `module: ESNext`, `moduleResolution: bundler`, `noUncheckedSideEffectImports: true`, `rootDir: <tsconfig dir>`, `libReplacement: false`.
- TS 7.0 Beta (Apr 2026): Go-native compiler, ~10x speedup (VS Code 77.8s → 7.5s), **sin garantía de mejora de memoria** (benchmarks oficiales no muestran reducción; `--checkers`/`--builders` paralelos pueden incrementarla). >95% parity. Install: `pnpm add -D @typescript/native-preview@beta`; CLI: `tsgo`. **No TS 6.1 — only patches.** Stable jun/jul 2026. **API programática estable: TS 7.1** (meses después del stable).
- Deprecations (warnings now, REMOVED in 7.0; silenceable with `"ignoreDeprecations": "6.0"`): `target: ES5` (min ES2015), `moduleResolution: node10/classic/node` (use `bundler` or `nodenext`), `module: AMD/UMD/SystemJS`, `--outFile` (use bundler), import assertion `assert {}` (use `with {}`), `--downlevelIteration` (era no-op para targets ≥ ES2015 — eliminar del tsconfig), `--baseUrl` (reemplazar con `paths` + `moduleResolution: bundler`), `--esModuleInterop false` / `--allowSyntheticDefaultImports false` / `--alwaysStrict false` (desactivar defaults ahora es deprecado).
- `using` / `await using` (Explicit Resource Management, Stage 4): REQUIRED for `apps/worker/` resources — WebSocket connections, player mutexes, nonce queue locks, DB connections. Replaces manual `try/finally/emit('close')`. `DisposableStack` / `AsyncDisposableStack` group resources; dispose order is LIFO.
- New ES2025 features available via `target: es2025` or `lib: ["es2025"]`: `RegExp.escape`, `Promise.try`, Iterator/Set methods, `Map.getOrInsert()` / `Map.getOrInsertComputed()`. Temporal API types built-in via `lib: ["esnext"]`.
- `#/` subpath imports work with `moduleResolution: node20|nodenext|bundler` — use for monorepo internal modules over relative paths (`#/shared/foo` not `../../../shared/foo`).
- Migration tool: `ts5to6` (experimental, Microsoft official) auto-adjusts `baseUrl` / `rootDir`. Run on a clean branch; review diff before commit.
- `--stableTypeOrdering` flag aligns type-check order with TS 7.0 (parallelized) — **up to 25% slower**. Use ONLY for migration testing, never in development or CI.
- Prefer `import type` for type-only imports (compile-time erasure), `as const` objects + union types over `enum` (tree-shakeable, zero runtime cost), `satisfies` for constraint validation that preserves literal types, discriminated unions over `as` casts.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/tsconfig-strict.json` — load only when configuring or auditing `tsconfig.json` strict settings
> - `references/typescript-cheatsheet.md` — load only when looking up a specific TypeScript pattern or syntax
> - `references/utility-types.ts` — load only when working with advanced utility types or type-level programming
> - `references/isolated-declarations.md` — load only when setting up `isolatedDeclarations` or parallel declaration emit in monorepo
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# TypeScript Expert

## Version Landscape (Mar 2026)

| Version | Status | Key Features |
|---------|--------|-------------|
| **6.0.3** | **Latest stable (Apr 2026 patch)** | Patch sobre 6.0 GA con bugfixes y ajustes de DOM types Temporal |
| **6.0** | **GA Mar 23, 2026** | 9 nuevos defaults (strict, esModuleInterop, target=ES2025 floating, moduleResolution=bundler, noUncheckedSideEffectImports=true…), ES2025 support, `using` keyword, Temporal API types, `--stableTypeOrdering`, Map upsert methods, `--ignoreConfig`, `#/` subpath imports, `--moduleResolution bundler` + `--module commonjs`. Deprecated: target ES5, moduleResolution node/classic, outFile, AMD/UMD/SystemJS, downlevelIteration, baseUrl, esModuleInterop false. Removed en 7.0 |
| **5.9.3** | Previous stable | `import defer` (stage-3), `--module node20`, type instantiation caching |
| **5.8** | Stable | `--erasableSyntaxOnly`, `require()` of ESM in nodenext, return type narrowing |
| **7.0** | **Beta (21 abr 2026)** | Native Go compiler, ~10x speedup (VS Code 77.8s→7.5s), sin mejora de memoria garantizada (puede aumentar con paralelismo), >95% parity. Stable esperado **jun/jul 2026**. API programática: **TS 7.1**. `pnpm add -D @typescript/native-preview@beta`, CLI: `tsgo`. No habra TS 6.1 |

**CryptoDuels**: `"typescript": "~6.0.3"` (latest patch). `moduleResolution: "bundler"`, `strict: true`. Next.js 16.2.4 + Turbopack. Monorepo Turborepo + pnpm 9.15.

## TS 6.0: Breaking Changes & New Defaults

TS 6.0 es el ultimo release basado en JS ("Strada"). GA **Mar 23, 2026** (v6.0.0). Patch actual: **6.0.3** (abr 2026). Prepara la transicion a TS 7.0 ("Corsa", Go nativo). No habra TS 6.1 — solo patches de seguridad/regresiones.

### Nuevos Defaults (ya no necesitan configuracion explicita)
- `strict: true` — siempre activo
- `esModuleInterop: true` — siempre activo
- `allowSyntheticDefaultImports: true` — siempre activo
- `alwaysStrict: true` — todo codigo asume JS strict mode
- **`types: []`** — ahora array vacío por defecto (antes: auto-include todos los `@types/*`). Mejora build time **20-50%** en proyectos que no declaran el array. CryptoDuels ya tiene `types` explícito — sin impacto.
- `target: ES2025` — nuevo default floating (siempre apunta al spec más reciente soportado; ahora ES2025). `module: ESNext` — nuevo default. `moduleResolution: bundler` — nuevo default. `noUncheckedSideEffectImports: true` — nuevo default. `rootDir: <tsconfig dir>` — nuevo default. `libReplacement: false` — nuevo default.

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
- `--downlevelIteration` → deprecado, era no-op para targets ≥ ES2015. **Eliminar del tsconfig** (TS5101). Si se hereda de una base config sin control: `"downlevelIteration": null` para neutralizar
- `--baseUrl` → deprecado. Reemplazar con `paths` relativo al tsconfig + `moduleResolution: bundler`
- `--esModuleInterop false`, `--allowSyntheticDefaultImports false`, `--alwaysStrict false` → deprecado desactivar defaults. Simplemente omitir (los nuevos defaults son los correctos)

**Migration tool**: `ts5to6` (experimental, oficial de Microsoft) — ajusta `baseUrl` y `rootDir` automaticamente en codebase.

### Nuevas Features
- **`using` / `await using`** (Explicit Resource Management, TC39 Stage 4, TS 5.2+): auto-dispose al salir del scope via `[Symbol.dispose]` / `[Symbol.asyncDispose]`. Eliminan `try/finally` para sockets, mutexes, conexiones DB.
```typescript
// Sync — [Symbol.dispose] se llama al salir del bloque
function withMutex() {
  using lock = acquireLock()  // lock.dispose() garantizado
  return doWork()
}

// Async — [Symbol.asyncDispose] se awaita automáticamente
async function withConnection() {
  await using conn = await getDbConnection()  // conn.asyncDispose() al salir
  return conn.execute('SELECT ...')
}

// DisposableStack — agrupa varios recursos, dispose en orden LIFO
async function processUpload(path: string) {
  await using stack = new AsyncDisposableStack()
  const file = stack.use(await openFile(path))
  const lock = stack.use(await acquireFileLock(path))
  return process(file)
}  // lock.dispose() → file.dispose()
```
> **CryptoDuels**: `apps/worker/` — usar `await using` para WebSocket connections, mutexes de jugador y nonce queue. Reemplaza el patrón manual `try/finally/emit('close')`.
- **ES2025 target/lib**: `RegExp.escape`, `Promise.try`, Iterator/Set methods. Nuevo `--target es2025` y `--lib es2025`
- **Temporal API types**: soporte built-in via `--target esnext` o `"lib": ["esnext"]` (granular: `temporal.esnext`)
- **Map upsert methods**: `Map.getOrInsert()` y `Map.getOrInsertComputed()` (Stage 4, en `esnext` lib)
- **`#/` subpath imports**: soporte para `#/` como prefijo en imports (Node.js PR #60864). Funciona con `node20`, `nodenext`, `bundler`
- **`--moduleResolution bundler` + `--module commonjs`**: antes solo con `esnext`/`preserve`, ahora tambien con `commonjs` (upgrade path desde `node10`)
- **`--ignoreConfig`**: compila archivos con defaults de TS ignorando `tsconfig.json`
- **`--stableTypeOrdering`**: flag que alinea el orden de tipos con TS 7.0 (parallelized type checking). Solo para migracion — **hasta 25% mas lento**. No usar en desarrollo diario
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
# Diagnostico
npx tsc --extendedDiagnostics --incremental false | grep -E "Check time|Files:|Lines:|Nodes:"

# Trace de performance (TS 5.9: mejorado con type instantiation caching)
npx tsc --generateTrace trace --incremental false
npx @typescript/analyze-trace trace
```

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

### `isolatedDeclarations` (TS 5.5+): Paralelismo de declaraciones

Permite generar `.d.ts` sin type-checker completo si todos los exports tienen tipos explícitos. Desbloquea **declaración paralela** de archivos y elimina la dependencia topológica entre packages para emit.

```typescript
// Con isolatedDeclarations: true — export debe tener tipo explícito
export function createDuel(params: CreateDuelParams): DuelId {  // retorno explícito = obligatorio
  return params.id as DuelId
}
// Sin anotación → error TS9007: "Return type must be specified..."
```

**Flujo optimizado con `--noCheck` (TS 5.6+)**:
1. `tsgo --noCheck --isolatedDeclarations` → genera `.d.ts` en paralelo, sin type-checking
2. `tsgo --noEmit` → type-check completo en paralelo (TS 7.0 usa goroutines cross-package)

**Cuándo adoptarlo en CryptoDuels**: `packages/shared` es el candidato principal — su API pública (tipos de duelos, mensajes WS, utilidades) se beneficia directo. `apps/web` y `apps/worker` no lo necesitan (no exponen API pública). Ver `references/isolated-declarations.md` para setup completo.

### Monorepo: Turborepo + TS Project References (CryptoDuels)

CryptoDuels usa Turborepo + pnpm workspaces. Performance baseline:
- Turborepo 2.0+ reduce **68-74%** incremental build times en monorepos >500 packages compartidos
- Cache key incluye **TS compiler flags de tsconfig.json** — cambiar `exactOptionalPropertyTypes` invalida cache de todos los packages afectados
- `tsBuildInfoFile` por package + `composite: true` en `packages/shared/tsconfig.json` para project references

Setup minimo `turbo.json` para typecheck:
```json
{
  "tasks": {
    "typecheck": {
      "dependsOn": ["^typecheck"],
      "outputs": ["**/*.tsbuildinfo"],
      "inputs": ["src/**/*.ts", "src/**/*.tsx", "tsconfig*.json"]
    }
  }
}
```
- `dependsOn: ["^typecheck"]` — typecheck deps primero (packages/shared antes que apps/web)
- `outputs: ["**/*.tsbuildinfo"]` — cachea el incremental info entre runs
- Filtros: `pnpm turbo typecheck --filter=@cryptoduels/web` para typecheck aislado

> **Gotcha CryptoDuels**: `packages/shared` debe declarar `composite: true`, `declaration: true`, `declarationMap: true` (para "Go to definition" funcione en apps) y `noEmitOnError: true` para que apps/web y apps/worker lo consuman como project reference. Sin esto, cada app re-typechecka shared en cada build. La raiz `tsconfig.json` solo debe listar `references` — sin `compilerOptions` para evitar referencias circulares.
>
> **2026 path**: `tsgo -b --noEmit` como type-check gate en CI (>98% parity, production-ready), `tsc -b` para emit — `tsgo` emit limitado a `es2021` max hasta 7.0 stable. API programática estable hasta **TS 7.1**. Cross-ref: `clean-architecture` (enforcement de boundaries via project references).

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

Type stripping nativo ya **Stability: 2 (Stable)** desde Node.js 24.12.0:
- **Node 22.6+**: `--experimental-strip-types` (flag inicial)
- **Node 23.6+**: enabled by default (unflagged)
- **Node 24.3+**: experimental warnings removed
- **Node 24.12.0**: **fully stable** (`Stability: 2`). Flag `--no-strip-types` para desactivar.

**Para CryptoDuels** (`apps/worker/`): Node.js 24.x (active LTS). Type stripping viable para scripts/tooling pero NO para producción — sigue compilando con `tsc`/Vitest para garantía de type safety.

**Flags tsconfig para Node native TS**: `"noEmit": true`, `"target": "esnext"`, `"module": "nodenext"`, `"erasableSyntaxOnly": true`, `"verbatimModuleSyntax": true`, `"rewriteRelativeImportExtensions": true`.

**Gotchas**:
- `verbatimModuleSyntax: true` es **obligatorio** — sin él, type imports se tratan como value imports → runtime error
- Path aliases (`@/*`) y project references **NO funcionan** con Node native TS
- `--experimental-transform-types` aún inestable (decorators, enums con valores)

### `erasableSyntaxOnly` (TS 5.8+)

Bloquea features que requieren transformacion:
```json
{ "compilerOptions": { "erasableSyntaxOnly": true } }
```
Prohibe: enums con valores, namespaces con runtime, parameter properties (`constructor(public x: number)`). Migrar enums a `as const` objects (vease seccion Const-Derived Types) y namespaces a ES modules **antes** de adoptar este flag.

## TS 5.9: import defer

Lazy module loading via Stage-3 proposal: `import defer * as utils from './heavy-utils'` — el módulo no se ejecuta hasta primer acceso al export. Mejora startup time en worker. Funciona con `--module node20` o `bundler`. Ver snippet en `references/typescript-cheatsheet.md`.

## Modern Config (CryptoDuels — tsconfig.json real)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "incremental": true,
    "noUncheckedSideEffectImports": false,
    "types": ["node", "react", "react-dom", "ws", "pg", "file-saver", "qrcode"],
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  }
}
```

> **Nota TS 6.0/7.0**: `strict`, `module`, `esModuleInterop` son redundantes con los nuevos defaults pero DEBEN quedarse por el bug de Next.js 16 que reescribe tsconfig. `noUncheckedSideEffectImports: false` desactiva la verificacion de side-effect imports. Cuando TS 7.0 salga stable, `baseUrl` y `node10` moduleResolution seran eliminados — verificar que no los usamos.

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

**CryptoDuels**: ESLint activo (ecosistema Next.js). Biome v2 GA con type-aware linting — **candidato para evaluación** al migrar a Biome si el overhead de `parserOptions.project` se convierte en problema. Biome no necesita lanzar el compilador de TS para type-aware rules — ventaja real en repos grandes.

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

TS 7.0 Beta lanzado **21 abr 2026**. Stable esperado **jun/jul 2026**. No habra TS 6.1.

### Nombres clave
- **Strada** = compilador JS actual (hasta 6.x)
- **Corsa** = compilador Go nuevo (7.0+)
- **tsgo** = CLI que reemplaza `tsc`

### Performance (benchmarks oficiales)
- ~10x mas rapido en full builds (VS Code: 77.8s → 7.5s; Playwright: 11.1s → 1.1s)
- ~8x mas rapido en startup del language service
- **Memoria: sin mejora garantizada.** El anuncio oficial de beta no cita reducción; en benchmarks de las native previews el uso de memoria fue *mayor* que con `tsc` JS en algunas codebases. Las opciones `--checkers`/`--builders` para paralelismo aumentan memoria. No asumir ahorro.
- Shared-memory parallelism via goroutines: type checking paralelo cross-package real

### Estado actual (Beta, May 2026)
- Type-checking **>98% parity** (benchmarks de mayo: solo 74 edge cases vs TS 6.0, muchos cambios intencionales)
- CLI parity: `--incremental`, project references, `--build` mode todos portados
- **LSP nativo**: adopta Language Server Protocol estandar (reemplaza TSServer custom). Mejor compatibilidad con editores no-VS Code
- Adopcion: equipos en Bloomberg, Canva, Figma, Google, Slack, Vercel ya lo usan sin blockers para type-checking
- **Limitaciones**: emit pipeline incompleto (solo hasta `es2021` target), no soporta decorators downlevel. API de Strada NO compatible (linters/formatters deben adaptarse)
- **API programática estable: TypeScript 7.1** — meses después del stable 7.0. Tooling (linters, formatters, plugins) NO puede adoptar Corsa API hasta entonces
- **Coexistencia**: `@typescript/typescript6` expone `tsc6` para evitar conflictos de nombre. Split setup: `typescript` para API tooling, `@typescript/native-preview@beta` para type-checking
- Long-term: `tsgo` se renombrara a `tsc` y se mergeara en `typescript`. Repo `typescript-go` cerrara tras merge. El repo `microsoft/TypeScript` (JS) ya esta en **maintenance mode** — solo fixes de crashers/security/regressions

### Probar ahora
```bash
pnpm add -D @typescript/native-preview@beta  # instala tsgo CLI
npx tsgo --noEmit                            # type-check sin emit
npx tsgo -b --noEmit                         # mode build (project references)
```
Extension VS Code: "TypeScript (Native Preview)". Usar junto a TS 6.0 — Corsa para type-checking, Strada para emit (hasta que `tsgo` soporte es2022+ targets en stable).

### Preparacion para migracion 6.0 → 7.0
1. Eliminar deprecaciones de TS 6.0 (no depender de `"ignoreDeprecations": "6.0"`)
2. Eliminar `downlevelIteration` del tsconfig (era no-op; TS5101 en 6.0)
3. Eliminar `baseUrl` — reemplazar con paths relativo + `moduleResolution: bundler`
4. Probar con `--stableTypeOrdering` para detectar diferencias de inferencia
5. Verificar que `target` >= `"ES2015"` (idealmente `"ES2022"`)
6. Usar `moduleResolution: "bundler"` o `"nodenext"` (no `"node10"`)

## Resources

- [TS Wiki Performance](https://github.com/microsoft/TypeScript/wiki/Performance)
- [Type Challenges](https://github.com/type-challenges/type-challenges)
- [Vitest Type Testing](https://vitest.dev/guide/testing-types)
- [TS 6.0 Announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/)
- [TS 7.0 Beta Announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0-beta/)
- [TS Native Preview](https://devblogs.microsoft.com/typescript/announcing-typescript-native-previews/)
- [TS 5.x → 6.0 Migration Guide](https://gist.github.com/privatenumber/3d2e80da28f84ee30b77d53e1693378f)
- [isolatedDeclarations TSConfig reference](https://www.typescriptlang.org/tsconfig/isolatedDeclarations.html)
- [TS 5.5 — isolatedDeclarations announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-5-5/)
- [Node.js TypeScript docs (stable)](https://nodejs.org/api/typescript.html)
- [Biome v2 Biotype](https://biomejs.dev/blog/biome-v2/)
- [TC39 Decorators Proposal](https://github.com/tc39/proposal-decorators)
