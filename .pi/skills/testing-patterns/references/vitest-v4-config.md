# Vitest V4 Config Reference (pin: `vitest@^4.1.11`)

> Detalle completo: skill `vitest`. Aqui solo lo que afecta a la configuracion del runner para los patrones descritos en `SKILL.md`.
> Version estable actual: **4.1.11** (2026-08-18).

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
| Vite 5 support | Dropped — requiere Vite 6+ |

## V4 Mock Behavior Changes (CRITICAL)

| Before (v3) | After (v4) |
|-------------|------------|
| `vi.restoreAllMocks()` restores all mocks | Solo restaura `vi.spyOn()` mocks — NO `vi.fn()` ni automocks |
| `vi.fn().mock.invocationCallOrder` starts at 0 | Starts at **1** (aligned with Jest) |
| Automocked getters call original | Return `undefined` by default |

## V5 Beta (5.0.0-beta.7) — Features tracked but NOT yet in stable

> Estas funciones estan en V5 beta. NO usar en `@4.x` — se incluyen aqui como referencia para cuando V5 sea estable.
> Ver: [v5.0.0-beta.6 — Clear mocks by default](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0-beta.6), [vi.when()](https://github.com/vitest-dev/vitest/pull/10174), [benchmark rewrite](https://github.com/vitest-dev/vitest/pull/10113)

| Feature v5 beta | Descripcion | Impacto |
|-----------------|-------------|---------|
| `vi.when()` | Condicional mock: `vi.when(mock).calledWith(args).mockReturnValue(v)` | Reemplaza cadenas de `mockReturnValue` encadenadas |
| Clear mocks by default | `vi.clearMocks: true` por defecto antes de cada test | Reduce boilerplate; cuidado con tests que reutilizan mocks entre tests |
| `vi.useFakeTimers()` + Temporal | Soporte para `Temporal` (propuesta TC39 Stage 3) | Fake timers pueden mockear `Temporal.now` |
| Benchmark rewrite (API nueva) | `bench()` API completamente reescrita | Breaking — el benchmark v4 no es compatible con v5 |
| `injectCjsGlobals` toggable | Control manual de globals CJS | Mejora compatibilidad con deps que esperan Node globals |
| `fsModuleCache` top-level | Cache de modulos FS configurable | Performance优化 en projects |
| `--repeats` CLI | Repetir tests N veces desde CLI | Debug de tests flaky |
| Non-ASCII en for/each | Placeholder placeholders con caracteres no-ASCII | `test.each([...])('🔥 caso $emoji', ...)` |
| `toHaveTextContent` strict | `toHaveTextContent` strict, `toMatchTextContent` como alternativa | Breaking en Browser Mode — `toContainText` no hace trim |

## Multi-Environment Setup (V4)

```typescript
// vitest.config.ts — Vitest ^4.1.11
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
    // V5 beta: 'isolated' retryStrategy — todos los retries al final,
    // un solo worker, minimiza interferencia entre tests flaky
    // sequence: { order: 'fixed' } // V5 beta: fixed/sequential/deterministic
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

## V4 New Features (stable en V4)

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

## V4.1 Features (4.1.0, 2026-03-12)

| Feature | Descripcion |
|---------|-------------|
| `--detect-async-leaks` | Detecta async operations que escapan del test |
| `mockThrow` / `mockThrowOnce` | `vi.fn().mockThrow(error)` — sugar para throw en mocks |
| `update: "none"` snapshots | Mejor comportamiento de snapshots en CI |
| Coverage ignore comments | Restaurado soporte `/* v8 ignore start/stop */` para v8 e istanbul |

## V4.1.11 Bugfixes (4.1.11, 2026-08-18 — latest stable)

| Fix | Descripcion |
|-----|-------------|
| **global**: Fix concurrency limit setting | Fix de limite global de concurrency (PR #10992) |
| **redirect**: Restrict redirect mocks to fs allowlist | Hardening de seguridad en redirect mocks (PR #10974) |

## Performance Highlights (V4/V5)

- [Warm modules to workers in one round-trip](https://github.com/vitest-dev/vitest/pull/10708) — V5 beta, reduce latency de workers
- [Reuse compiled code across vm pool contexts](https://github.com/vitest-dev/vitest/pull/10744) — V5 beta, prewarm module graph
- [Speed up v8 report generation](https://github.com/vitest-dev/vitest/pull/10506) — bounded-memory merge + precompiled globs

## Resources

- [Vitest Docs](https://vitest.dev) — skill `vitest` para detail completo
- [Projects Guide](https://vitest.dev/guide/projects)
- [Migration v3 to v4](https://vitest.dev/guide/migration.html)
- [Vitest 4.0 Blog](https://vitest.dev/blog/vitest-4)
- [Vitest 4.1 Blog](https://vitest.dev/blog/vitest-4-1)
- [Vitest 5.0 beta beta changelog](https://github.com/vitest-dev/vitest/releases) — features V5 (vi.when, clear mocks, benchmark rewrite)