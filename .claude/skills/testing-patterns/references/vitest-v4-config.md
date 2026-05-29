# Vitest V4 Config Reference (pin: `vitest@^4.1.0`)

> Detalle completo: skill `vitest`. Aqui solo lo que afecta a la configuracion del runner para los patrones descritos en `SKILL.md`.
> Version minima recomendada: **4.1.0** (2026-03-12).

## V4 Breaking Changes

| Removed / Changed | Replacement |
|--------------------|-------------|
| `environmentMatchGlobs` | `projects[]` con per-project `environment` |
| `poolMatchGlobs` | `projects[]` con per-project config |
| Single global config | Multi-project architecture |
| `poolOptions` nested | Pool options top-level |
| `defineWorkspace` / `workspace` option | `defineConfig` con `test.projects` |
| `maxThreads` / `maxForks` | `maxWorkers` (unified) |
| `singleThread` / `singleFork` | `maxWorkers: 1, isolate: false` |
| `coverage.all` | Removed — define `coverage.include` explicitly |
| `coverage.ignoreEmptyLines` | Removed |
| `basic` reporter | Use default reporter con `summary: false` |
| `@vitest/browser` (monolith) | Providers separados: `@vitest/browser-playwright`, etc. |
| Tinypool | Removed — pool system reescrito sin deps externas |
| vite-node wrapper | Module Runner directo |
| `VITE_NODE_DEPS_MODULE_DIRECTORIES` | `VITEST_MODULE_DIRECTORIES` |
| `VITEST_MAX_THREADS` / `VITEST_MAX_FORKS` | `VITEST_MAX_WORKERS` |
| Vite 5 support | Dropped — requires Vite 6+ |

## V4 Mock Behavior Changes (CRITICAL)

| Before (v3) | After (v4) |
|-------------|------------|
| `vi.restoreAllMocks()` restores all mocks | Only restores `vi.spyOn()` mocks — NOT `vi.fn()` or automocks |
| `vi.fn().mock.invocationCallOrder` starts at 0 | Starts at **1** (aligned with Jest) |
| Automocked getters call original | Return `undefined` by default |

## Multi-Environment Setup (V4)

```typescript
// vitest.config.ts — Vitest ^4.1.0
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['**/tests/unit/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'node',
          include: ['**/tests/integration/**/*.test.ts'],
        },
      },
    ],
  },
})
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

## V4 New Features

| Feature | Descripcion |
|---------|-------------|
| Browser Mode (stable) | Test UI en browser real. Providers: `@vitest/browser-playwright` |
| Visual Regression | `toMatchScreenshot()` en Browser Mode (pixelmatch comparator) |
| Playwright Traces | Trace files para debugging en Playwright Trace Viewer |
| `expect.schemaMatching` | Asymmetric matcher con Zod/Valibot/ArkType |

## V4.1 New Features (4.1.0 → 4.1.7, 2026-03-12 / último patch 4.1.7)

| Feature | Descripcion |
|---------|-------------|
| `aroundEach` / `aroundAll` | Nuevos hooks que envuelven cada test / toda la suite en un contexto (transacción DB, tracing span, AsyncLocalStorage). Ver patrones en `vitest-4-advanced-mocks.md`. |
| `--detect-async-leaks` | Detecta async operations que escapan del test (`detectAsyncLeaks: true` en config) |
| `mockThrow` / `mockThrowOnce` | `vi.fn().mockThrow(error)` — sugar para throw en mocks |
| `update: "none"` snapshots | Mejor comportamiento de snapshots en CI |
| Coverage ignore comments | Restaurado soporte `/* v8 ignore start/stop */` para v8 e istanbul |
| `matchesTags` (experimental) | Utilidad para verificar si el filtro activo coincide con tags específicos. Útil en helpers de CI. |
| AI Agent Reporter | `reporter: 'agent'` — reduce tokens suprimiendo output de tests que pasan. Ideal cuando Vitest corre dentro de Claude Code u otro agente. |
| GitHub Actions Job Summary | El reporter `github-actions` genera ahora un Job Summary con estadísticas y highlights de flaky tests. |

## Resources

- [Vitest Docs](https://vitest.dev) — skill `vitest` para detalle completo
- [Projects Guide](https://vitest.dev/guide/projects)
- [Migration v3 to v4](https://vitest.dev/guide/migration.html)
- [Vitest 4.0 Blog](https://vitest.dev/blog/vitest-4)
- [Vitest 4.1 Blog](https://vitest.dev/blog/vitest-4-1)
