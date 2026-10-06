# Vitest V5 Config Reference (pin: `vitest@^5.0.1` → resuelto 5.0.2)

> Detalle completo: skill `vitest`. Aqui solo lo que afecta a la configuracion del runner para los patrones descritos en `SKILL.md`.
> Versión instalada: **5.0.2** (`^5.0.1` en package.json, resuelto en pnpm-lock.yaml).

## V5 Breaking Changes (stable)

| Removed / Changed | Replacement |
|--------------------|-------------|
| `vitest@^4.x` | `vitest@^5.x` — migration guide below (CryptoDuels pin `^5.0.1`) |
| `vi.restoreAllMocks()` no restaura `vi.fn()` | Solo restaura `vi.spyOn()` — usar `clearMocks: true` (default v5) |
| `vi.fn().mock.invocationCallOrder` starts at 0 | Starts at **1** (aligned with Jest) — breaking fix from v4 |
| `clearMocks: false` (default) | `clearMocks: true` (default v5) — reduce boilerplate |
| `benchmark` (v4 API) | Rewritten API — v4 benchmarks incompatible with v5 |
| `injectCjsGlobals` default | Now toggable with `injectCjsGlobals: false` |
| `fsModuleCache` default | Now configurable top-level |

## Migration v4 → v5 (CryptoDuels)

```typescript
// vitest.workspace.ts — la config del repo (no cambia estructuralmente)
import { defineProject, defineWorkspace } from 'vitest/config'

export default defineWorkspace([
  defineProject({
    test: {
      name: 'worker',
      include: ['**/apps/worker/**/*.test.ts'],
      environment: 'node',
    },
  }),
  defineProject({
    test: {
      name: 'web',
      include: ['**/apps/web/**/*.test.ts'],
      environment: 'jsdom',
    },
  }),
  defineProject({
    test: {
      name: 'shared',
      include: ['**/packages/shared/**/*.test.ts'],
      environment: 'node',
    },
  }),
])
```

### Breaking Changes que Afectan CryptoDuels

| Cambio v4 → v5 | Impacto |accion necesaria |
|---------------|---------|----------------|
| `clearMocks: true` por defecto | Los mocks se limpian entre tests automaticamente | Revisar tests que reutilizan mocks acumulados — usar `clearMocks: false` si es necesario |
| `mock.invocationCallOrder` empieza en 1 | Tests que verifican `invocationCallOrder[0]` fallan | Cambiar a [1] |
| Benchmark API rewrite | `bench()` de v4 no funciona en v5 | Actualizar calls de benchmark si los hay |
| `injectCjsGlobals` default | Mods CJS pueden comportarse diferente | Agregar `injectCjsGlobals: true` si hay problemas |

## V4 Features (ahora stable en V5)

| Feature | Descripcion |
|---------|-------------|
| Browser Mode (stable) | Test UI en browser real. Providers: `@vitest/browser-playwright` |
| Visual Regression | `toMatchScreenshot()` en Browser Mode (pixelmatch comparator) |
| Playwright Traces | Trace files para debugging en Playwright Trace Viewer |
| `expect.schemaMatching` | Asymmetric matcher con Zod/Valibot/ArkType |
| `mockThrow` / `mockThrowOnce` | `vi.fn().mockThrow(error)` — sugar para throw en mocks |
| `--detect-async-leaks` | Detecta async operations que escapan del test |
| Coverage ignore comments | Soporte `/* v8 ignore start/stop */` para v8 e istanbul |
| `update: "none"` | Mejor comportamiento de snapshots en CI |

## V5 Stable Features (nuevas en 5.0.0)

| Feature | Descripcion |
|---------|-------------|
| `vi.when()` | Condicional mock: `vi.when(mock).calledWith(args).mockReturnValue(v)` — reemplaza cadenas de `mockReturnValue` encadenadas |
| Clear mocks by default | `clearMocks: true` por defecto — reduce boilerplate, cuidado con tests que reutilizan mocks entre tests |
| `--repeats` CLI | Repetir tests N veces desde CLI — debug de tests flaky |
| Non-ASCII en test.each | Placeholder con caracteres no-ASCII — `test.each([...])('🔥 caso $emoji', ...)` |
| `toHaveTextContent` strict | `toHaveTextContent` strict, `toMatchTextContent` como alternativa — breaking en Browser Mode |
| `@vitest/runner` inlined | Runner integrado — menos deps, mejor performance |
| Benchmark rewrite | `bench()` API completamente reescrita — compatible con v5, no v4 |

### Patch 5.0.2 (2026-09-25) — [RELEASE](https://github.com/vitest-dev/vitest/releases/tag/v5.0.2)

Aplicativos a CryptoDuels:

| Fix | Issue | Impacto en CryptoDuels |
|-----|-------|------------------------|
| `detect-async-leaks` ignora handles de `process.stdio` | [#11333](https://github.com/vitest-dev/vitest/issues/11333) | Falsos positivos eliminados en worker tests (pool:forks usa stdio) |
| `expect.toMatchObject` con asymmetric matchers | [#11100](https://github.com/vitest-dev/vitest/issues/11100) | `expect.any()`, `expect.objectContaining()` funcionan en nested objects — ya no se rompen |
| Spy stack overflow con `Set.prototype.add` | [#11299](https://github.com/vitest-dev/vitest/issues/11299) | Si se spyear Set methods con `vi.spyOn` recursivamente, ya no crashea |
| jsdom `Request` con Blob body | [#11295](https://github.com/vitest-dev/vitest/issues/11295) | Peticiones con Blob body fallaban en jsdom 30.1.0 — actualizado a 30.1.1 (resuelto) |

## Multi-Project Setup

```typescript
// vitest.workspace.ts — CryptoDuels monorepo
import { defineWorkspace } from 'vitest/config'

export default defineWorkspace([
  {
    test: {
      name: 'worker',
      include: ['apps/worker/**/*.test.ts'],
      environment: 'node',
      globals: true,
    },
  },
  {
    test: {
      name: 'web',
      include: ['apps/web/**/*.test.ts'],
      environment: 'jsdom',
      globals: true,
    },
  },
  {
    test: {
      name: 'shared',
      include: ['packages/shared/**/*.test.ts'],
      environment: 'node',
      globals: true,
    },
  },
])
```

## Per-File Environment Override

```typescript
/**
 * @vitest-environment jsdom
 */
test('creates DOM element', () => {
  const div = document.createElement('div')
  expect(div).not.toBeNull()
})
```

## Environment Types

| Environment | Use Case |
|-------------|----------|
| `node` | API routes, services, DB (default) |
| `jsdom` | React components, DOM manipulation |
| `happy-dom` | Faster jsdom alternative |
| `edge-runtime` | Vercel Edge Functions |

## Performance Highlights

- [Warm modules to workers in one round-trip](https://github.com/vitest-dev/vitest/pull/10708) — reduce latency de workers
- [Reuse compiled code across vm pool contexts](https://github.com/vitest-dev/vitest/pull/10744) — prewarm module graph
- [Speed up v8 report generation](https://github.com/vitest-dev/vitest/pull/10506) — bounded-memory merge + precompiled globs

## Resources

- [Vitest Docs](https://vitest.dev) — skill `vitest` para detail completo
- [Projects Guide](https://vitest.dev/guide/projects)
- [Migration v4 to v5](https://vitest.dev/guide/migration.html)
- [Vitest 5.0 Blog](https://vitest.dev/blog/vitest-5)
- [Vitest 5.0 Release](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0)