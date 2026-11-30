# Vitest V5 Config Reference (pin: `vitest@^5.1.0` → resuelto 5.1.0 en lockfile)

> Detalle completo: skill `vitest`. Aqui solo lo que afecta a la configuracion del runner para los patrones descritos en `SKILL.md`.
> Versión instalada: **5.1.0** (`^5.1.0` en `apps/web/package.json` y `apps/worker/package.json`, resuelto a 5.1.0 en pnpm-lock.yaml). Upstream latest: **5.1.1** (2026-11-17, [npm](https://registry.npmjs.org/vitest/latest)) — patch sin breaking; el rango `^5.1.0` del repo lo cubre y los patches 5.0.2–5.0.5 y las features de 5.1.0 **están incluidos** en la versión que corre CI.

## V5 Breaking Changes (stable)

| Removed / Changed | Replacement |
|--------------------|-------------|
| `vitest@^4.x` | `vitest@^5.x` — migration guide below |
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

### 14b. Features de 5.1.0 — activas en el repo

`^5.1.0` resuelto a 5.1.0: corren en CI hoy. Fuente: [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0).

| Feature | Uso en CryptoDuels |
|---|---|
| `--last-failed` | Reejecutar solo lo que falló en el run anterior: debug barato de flaky en `apps/worker` |
| `--since-last-run` | Solo tests afectados desde el último run: loop corto local |
| Fake timers para `node:timers` y `node:timers/promise` | Heartbeat del WS y timeouts de VRF (timers nativos de Node) ya son mockeables |
| Resultado por intento de retry/repeat | Inspeccionar qué intento falló con `--repeats` |
| `vi.setSystemTime()` con `Temporal.Instant`/`Temporal.ZonedDateTime` | Fechas de dominio sin reinstanciar relojes |
| Revisión interactiva de snapshots fallidos | DX local de snapshots |
| `fsModuleCache` para coverage providers | Menos I/O en suites largas |

### Patches upstream 5.0.2–5.0.5 — ya incluidos

> El lockfile resuelve `vitest@5.1.0`, que incluye estos fixes: no hacen falta para explicar el comportamiento
> actual, se listan como historial de regresiones que ya no pueden reaparecer en este repo.
> Fuentes: [v5.0.2](https://github.com/vitest-dev/vitest/releases/tag/v5.0.2) · [v5.0.3](https://github.com/vitest-dev/vitest/releases/tag/v5.0.3) · [v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4)
> Los fixes y sus issues están verificados en los enlaces de cada fila; la columna de relevancia para CryptoDuels es análisis propio de esta skill (inferencia del contexto del repo), no una afirmación de las fuentes.

| Patch | Fix (upstream) | Issue | Por qué importa en este repo |
|-------|----------------|-------|--------------------------------------------|
| 5.0.2 | `detect-async-leaks` ignora handles de `process.stdio` | [#11333](https://github.com/vitest-dev/vitest/issues/11333) | Worker tests con pool:forks usan stdio — elimina falsos positivos de async leaks |
| 5.0.2 | `expect.toMatchObject` con asymmetric matchers | [#11100](https://github.com/vitest-dev/vitest/issues/11100) | `expect.any()` / `expect.objectContaining()` anidados dejan de romperse |
| 5.0.2 | Spy stack overflow con `Set.prototype.add` | [#11299](https://github.com/vitest-dev/vitest/issues/11299) | `vi.spyOn` sobre métodos de Set deja de crashear |
| 5.0.2 | jsdom `Request` con Blob body (fix válido con jsdom 28–29) | [#11295](https://github.com/vitest-dev/vitest/issues/11295) | Con el jsdom 30.1.0 que resuelve este repo, la cobertura completa del fix llega en 5.0.3, no en 5.0.2 |
| 5.0.3 | jsdom: soporte Blob body para jsdom 30.x | [#11379](https://github.com/vitest-dev/vitest/issues/11379) | Es la combinación vitest 5.0.3 + jsdom 30.1.0 que tendría este repo tras el bump de vitest |
| 5.0.3 | Isolate `result.status` entre runs de `--repeats` | [#11218](https://github.com/vitest-dev/vitest/issues/11218) | Debug de tests flaky con `--repeats` sin contaminación de estado |
| 5.0.4 | `fsModuleCache` default-on (caché de módulos FS activado por defecto) | [v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) | Mejora performance de suite grande; si hay tests que leen archivos de forma concurrente, verificar |
| 5.0.4 | Fail rápido en errores de `git diff` / `location` filter | [v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) | `--changed` / `--location` fallan con mensaje claro en lugar de silencio o crash |
| 5.0.4 | `--changed` counters (experimental) | [v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) | Para CI: ver si compensa el overhead de contar en repos grande |
| 5.0.4 | `cache-deps` (experimental) | [v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) | Deps pre-cachées entre runs; interesante si hay many small test projects |
| 5.0.4 | `test.ui.theme` (experimental) | [v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) | No afecta a CI ni tests, solo al dev UI |
| 5.0.4 | Trace viewer fit/zoom | [v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4) | UX improvement para Playwright traces, no funcional |
| 5.0.5 | Hook cleanup fixes | [v5.0.5](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) | Fix de leaks en mocks y hooks — relevant para tests con `test.extend` y fixtures del worker |
| 5.0.5 | Mock release fixes | [v5.0.5](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) | Mejora release de mocks entre suites — reduce memory leaks en CI largo |
| 5.0.5 | Async leak detector improvements | [v5.0.5](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5) | Más detecciones fiables de async leaks — útil para tests de WS y saga |


### Patches 5.0.2 y 5.0.3 (previos)

Ya listados arriba. Resaltados específicos:

- **5.0.2** — `detect-async-leaks` ignora `process.stdio` (#11333): importa en `apps/worker`, que usa `pool: forks`.
- **5.0.3** — `result.status` aislado entre `--repeats` (#11218): debug de flaky con `--repeats`.
- **5.0.4** — `fsModuleCache` default-on: performance sin breaking para este repo.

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