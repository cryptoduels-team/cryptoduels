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

> Verificado: 2026-03-20. CryptoDuels usa `typescript: "6.0.0-rc"` → actualizar a `"~6.0.2"`. TS 6.0 stable released Mar 17, 2026. Ultimo release basado en JS antes de TS 7.0 (Go nativo, mid-2026).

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
| **6.0.2** | **Stable (Mar 17, 2026)** | New defaults (strict, esModuleInterop always on), ES2025 support, `using` keyword, Temporal API types, `--stableTypeOrdering`, Map upsert methods, `--ignoreConfig`, `#/` subpath imports, `--moduleResolution bundler` + `--module commonjs`. Deprecated: target ES5, moduleResolution node10 (classic eliminado), outFile |
| **5.9.3** | Previous stable | `import defer` (stage-3), `--module node20`, expandable editor hovers, type instantiation caching |
| **5.8** | Stable | `--erasableSyntaxOnly` (Node.js type stripping), `require()` of ESM in nodenext, return type narrowing |
| **7.0** | Preview (Project Corsa) | Native Go compiler (~10x speedup, ~8x editor startup, ~50% menos memoria). `npm i @typescript/native-preview`, CLI: `tsgo`. Type-checking ~99% parity. LSP nativo (reemplaza TSServer). No habra TS 6.1 |

**CryptoDuels**: `"typescript": "6.0.0-rc"` → **actualizar a `"~6.0.2"`**. `moduleResolution: "bundler"`, `strict: true`. Next.js 16 + Turbopack.

## TS 6.0: Breaking Changes & New Defaults

TS 6.0 es el ultimo release basado en JS ("Strada"). Released Mar 17, 2026 como v6.0.2 (final). Prepara la transicion a TS 7.0 ("Corsa", Go nativo). No habra TS 6.1 — solo patches de seguridad/regresiones.

### Nuevos Defaults (ya no necesitan configuracion explicita)
- `strict: true` — siempre activo
- `esModuleInterop: true` — siempre activo
- `allowSyntheticDefaultImports: true` — siempre activo
- `alwaysStrict: true` — todo codigo asume JS strict mode

> **CRITICO para Next.js 16**: Aunque TS 6.0 defaultea `strict: true`, Next.js 16 REESCRIBE `tsconfig.json` durante `next build` y pone `strict: false` si no lo encuentra explicitamente. NUNCA quitar `strict`, `module`, ni `esModuleInterop` del tsconfig.

### Deprecaciones (error en TS 6.0, suprimible con `"ignoreDeprecations": "6.0"`, eliminados en 7.0)
- `target: "ES5"` → minimo `"ES2015"`
- `moduleResolution: "node10"` → usar `"bundler"` o `"nodenext"`
- `moduleResolution: "classic"` → **eliminado en 6.0** (no solo deprecated)
- `--outFile` — usar bundlers externos
- `module: "AMD"`, `"UMD"`, `"SystemJS"` — eliminados en 7.0
- `module` keyword como alias de `namespace`
- Import assertion syntax (`assert {}`) — extendido a `import()` calls en RC/stable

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

## TS 5.8: erasableSyntaxOnly

Para Node.js con type stripping nativo (`--experimental-strip-types`):
```json
{
  "compilerOptions": {
    "erasableSyntaxOnly": true
  }
}
```
Prohíbe features que necesitan transformacion (enums con valores, namespaces, parameter properties). Solo permite syntax que se puede "borrar" dejando JS valido.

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

### Performance
- ~10x mas rapido en full builds (7-10x en repos grandes)
- ~8x mas rapido en startup del language service
- ~50% menos memoria
- Shared-memory parallelism: type checking paralelo + build de multiples projects concurrente

### Estado actual (Mar 2026)
- Type-checking ~99% parity (74 de ~6000 test cases con diferencias menores)
- Incremental compilation, project references, y build mode soportados
- **LSP nativo**: adopta Language Server Protocol estandar (reemplaza TSServer custom). Mejor compatibilidad con editores no-VS Code
- **Limitaciones**: emit pipeline incompleto (solo hasta `es2021` target), no soporta decorators downlevel, no `@enum`/`@constructor` en JSDoc, API de Strada NO compatible (tooling como linters/formatters necesita adaptarse). Workaround: split setup — `typescript` para API tooling, `@typescript/native-preview` para type-checking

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
