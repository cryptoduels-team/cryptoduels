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

> Verificado: 2026-05-01. CryptoDuels usa `typescript: "~6.0"` → mantener al **`~6.0.3`** (latest patch, abr 2026). TS 6.0 stable released **Mar 23, 2026** (correccion: NO Mar 17). Ultimo release basado en JS antes de TS 7.0 (Project Corsa, Go nativo, **mid-to-late 2026** — Summer/Fall 2026 esperado).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/tsconfig-strict.json` — load only when configuring or auditing `tsconfig.json` strict settings
> - `references/typescript-cheatsheet.md` — load only when looking up a specific TypeScript pattern or syntax
> - `references/utility-types.ts` — load only when working with advanced utility types or type-level programming
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# TypeScript Expert

## Version Landscape (Mar 2026)

| Version | Status | Key Features |
|---------|--------|-------------|
| **6.0.3** | **Latest stable (Apr 2026 patch)** | Patch sobre 6.0 GA con bugfixes y ajustes de DOM types Temporal |
| **6.0** | **GA Mar 23, 2026** | Nuevos defaults (strict, esModuleInterop always on), ES2025 support, `using` keyword, Temporal API types, `--stableTypeOrdering`, Map upsert methods, `--ignoreConfig`, `#/` subpath imports, `--moduleResolution bundler` + `--module commonjs`. Deprecated (NO eliminados): target ES5, moduleResolution `node10`/`classic`/`node`, `outFile`, `module` AMD/UMD/SystemJS — todos siguen funcionando con `"ignoreDeprecations": "6.0"`, removed en 7.0 |
| **5.9.3** | Previous stable | `import defer` (stage-3), `--module node20`, expandable editor hovers, type instantiation caching |
| **5.8** | Stable | `--erasableSyntaxOnly` (Node.js type stripping), `require()` of ESM in nodenext, return type narrowing |
| **7.0** | Preview (Project Corsa) | Native Go compiler (~10x speedup en VS Code: 77.8s→7.5s; Playwright 11.1s→1.1s). ~3x menos memoria, ~8x mas rapido en editor startup. `npm i @typescript/native-preview`, CLI: `tsgo`. **>95% parity** con test suite (Apr 2026). LSP nativo (reemplaza TSServer). True parallelism con goroutines. No habra TS 6.1 — solo patches |

**CryptoDuels**: `"typescript": "~6.0.3"` (latest patch). `moduleResolution: "bundler"`, `strict: true`. Next.js 16.2.4 + Turbopack. Monorepo Turborepo + pnpm 9.15.

## TS 6.0: Breaking Changes & New Defaults

TS 6.0 es el ultimo release basado en JS ("Strada"). GA **Mar 23, 2026** (v6.0.0). Patch actual: **6.0.3** (abr 2026). Prepara la transicion a TS 7.0 ("Corsa", Go nativo). No habra TS 6.1 — solo patches de seguridad/regresiones.

### Nuevos Defaults (ya no necesitan configuracion explicita)
- `strict: true` — siempre activo
- `esModuleInterop: true` — siempre activo
- `allowSyntheticDefaultImports: true` — siempre activo
- `alwaysStrict: true` — todo codigo asume JS strict mode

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
- **`--ignoreConfig`**: compila archivos con defaults de TS ignorando `tsconfig.json`
- **`--stableTypeOrdering`**: flag que alinea el orden de tipos con TS 7.0 (parallelized type checking). Solo para migracion — **hasta 25% mas lento**. No usar en desarrollo diario
- **Generic call type checking**: ajuste en inferencia de function expressions en generic calls/JSX — puede requerir type arguments explicitos en algunos casos
- **Improved method inference**: arrow → method syntax ya no rompe type safety
- **`"use strict"` incondicional**: ahora incluido en todo output no-ESM

## Workflow

1. Analizar setup: leer `tsconfig.json`, `package.json` (usar Read/Grep, no shell)
2. Identificar categoria del problema y complejidad
3. Aplicar solucion del expertise apropiado
4. Validar:
   ```bash
   npm run -s typecheck || npx tsc --noEmit
   npm test -s || npx vitest run --reporter=basic --no-watch
   ```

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
```typescript
// Recursivo con limite
type DeepReadonly<T> = T extends (...args: any[]) => any
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T

// Template literal types
type PropEventSource<Type> = {
  on<Key extends string & keyof Type>
    (eventName: `${Key}Changed`, callback: (newValue: Type[Key]) => void): void
}
```
- Limitar recursion a ~10 niveles para evitar "Type instantiation is excessively deep"

### `satisfies` + const assertions
```typescript
// satisfies (TS 5.0+): constraint validation preservando literal types
const config = {
  api: "https://api.example.com",
  timeout: 5000
} satisfies Record<string, string | number>

// const assertions para inference maxima
const routes = ['/home', '/about', '/contact'] as const
type Route = typeof routes[number] // '/home' | '/about' | '/contact'
```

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

> **Gotcha CryptoDuels**: `packages/shared` debe declarar `composite: true` y `declaration: true` para que apps/web y apps/worker lo consuman como project reference. Sin esto, cada app re-typechecka shared en cada build.

## Error Patterns

### "The inferred type of X cannot be named"
1. Exportar el tipo explicitamente
2. Usar `ReturnType<typeof function>`
3. Romper dependencias circulares con type-only imports: `import type { X } from './module'`

### "Excessive stack depth comparing types"
1. Limitar profundidad de recursion con conditional types
2. Usar `interface extends` en vez de type intersection
3. Simplificar generic constraints
```typescript
// Mal: recursion infinita
type InfiniteArray<T> = T | InfiniteArray<T>[]

// Bien: recursion limitada
type NestedArray<T, D extends number = 5> =
  D extends 0 ? T : T | NestedArray<T, [-1, 0, 1, 2, 3, 4][D]>[]
```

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

**Para CryptoDuels** (`apps/worker/`): Node.js 22.x LTS o 24.x. Type stripping es viable para scripts/tooling pero NO para produccion del worker — sigue compilando con `tsc`/Vitest para garantia de type safety en runtime.

### `tsconfig.json` recomendado para Node native TS

```json
{
  "compilerOptions": {
    "noEmit": true,
    "target": "esnext",
    "module": "nodenext",
    "rewriteRelativeImportExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true
  }
}
```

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

```typescript
// Stage-3 proposal — lazy module loading
import defer * as utils from './heavy-utils'
// El modulo no se ejecuta hasta que accedes a un export
console.log(utils.calculate(42))  // Aqui se ejecuta
```
Util para optimizar startup time. Funciona con `--module node20` o `bundler`.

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

1. Habilitar `allowJs: true` + `checkJs: true` en tsconfig
2. Renombrar archivos gradualmente (.js → .ts)
3. Agregar tipos file by file
4. Habilitar features strict una por una

## Biome vs ESLint

| Biome | ESLint |
|-------|--------|
| Rapido (Rust) | Mas reglas/plugins |
| Lint + format en uno | Type-aware linting |
| TS-first | Vue/Angular support |
| ~64 TS rules | 100+ con typescript-eslint |

CryptoDuels usa ESLint (Next.js ecosystem).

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

TS 7.0 es el rewrite completo del compilador en Go. Previsto mid-2026 (Q2/Q3). No habra TS 6.1.

### Nombres clave
- **Strada** = compilador JS actual (hasta 6.x)
- **Corsa** = compilador Go nuevo (7.0+)
- **tsgo** = CLI que reemplaza `tsc`

### Performance (benchmarks oficiales)
- ~10x mas rapido en full builds (VS Code: 77.8s → 7.5s; Playwright: 11.1s → 1.1s)
- ~8x mas rapido en startup del language service
- **~3x menos memoria** (correccion: el "50%" era estimado inicial; benchmarks recientes muestran 3x reduction)
- Shared-memory parallelism via goroutines: type checking paralelo cross-package real

### Estado actual (May 2026)
- Type-checking **>95% parity** con test suite de TypeScript (gaps: legacy emit modes, decorator metadata)
- CLI parity: `--incremental`, project references, `--build` mode todos portados
- **LSP nativo**: adopta Language Server Protocol estandar (reemplaza TSServer custom). Mejor compatibilidad con editores no-VS Code
- Adopcion: equipos dentro y fuera de Microsoft ya lo usan diariamente sin blockers
- **Limitaciones**: emit pipeline incompleto (solo hasta `es2021` target), no soporta decorators downlevel, API de Strada NO compatible (linters/formatters de Strada necesitan adaptarse). Workaround: **split setup** — `typescript` package para API tooling, `@typescript/native-preview` para type-checking
- Long-term: `tsgo` se renombrara a `tsc` y se mergeara en el package `typescript`. El repo `typescript-go` cerrara despues

### Probar ahora
```bash
npm i -D @typescript/native-preview  # instala tsgo CLI
npx tsgo --noEmit                    # type-check sin emit
```
Extension VS Code: "TypeScript (Native Preview)". Usar junto a TS 6.0 — Corsa para type-checking, Strada para emit.

### Preparacion para migracion 6.0 → 7.0
1. Eliminar deprecaciones de TS 6.0 (no depender de `"ignoreDeprecations": "6.0"`)
2. Probar con `--stableTypeOrdering` para detectar diferencias de inferencia
3. Verificar que `target` >= `"ES2015"` (idealmente `"ES2022"`)
4. No depender de `baseUrl` (sera eliminado)
5. Usar `moduleResolution: "bundler"` o `"nodenext"` (no `"node10"`)

## Resources

- [TS Wiki Performance](https://github.com/microsoft/TypeScript/wiki/Performance)
- [Type Challenges](https://github.com/type-challenges/type-challenges)
- [Vitest Type Testing](https://vitest.dev/guide/testing-types)
- [TS 6.0 RC Announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0-rc/)
- [TS 6.0 Iteration Plan](https://github.com/microsoft/TypeScript/issues/63085)
- [TS 7.0 Progress (Dec 2025)](https://devblogs.microsoft.com/typescript/progress-on-typescript-7-december-2025/)
- [TS Native Preview](https://devblogs.microsoft.com/typescript/announcing-typescript-native-previews/)
- [TS 5.x → 6.0 Migration Guide](https://gist.github.com/privatenumber/3d2e80da28f84ee30b77d53e1693378f)
