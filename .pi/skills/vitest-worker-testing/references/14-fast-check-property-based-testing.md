# vitest-worker-testing — material de referencia

## 14. fast-check Property-Based Testing

fast-check **^4.10.2** (repo pin, activo en `apps/worker/package.json:60`; último stable 4.10.2) para property-based testing en el worker. **No requiere adapter package** — usa `fc.assert` + `fc.property`/`fc.asyncProperty` de `fast-check` directamente con Vitest.

**4.10.1 es el release que arregla fake timers**, no 4.10.2 ([CHANGELOG](https://github.com/dubzzz/fast-check/blob/main/packages/fast-check/CHANGELOG.md)): "Capture timer globals for `timeout` plugin" (#7292) y "Capture timers for `interruptAfterTimeLimit` plugin" (#7293). Crítico para tests del worker que usan `vi.useFakeTimers()` con `fc.assert` + `fc.asyncProperty` (heartbeat, reconnect): sin el fix, los plugins de fast-check capturaban los timers reales y los tests de timing daban falsos positivos. **4.10.2** arregla otra cosa: el plugin `interruptAfterTimeLimit` que lanzaba (#7333).

### 14.1 fast-check 4.10.0 — Plugin API y deprecaciones (camino a v5)

[Release 4.10.0](https://github.com/dubzzz/fast-check/releases/tag/v4.10.0) — "New plugin API and deprecations ahead of v5":

| Cambio | Qué hacer |
|---|---|
| Plugin API (`beforeEach`, `afterEach`, `timeout`, `interruptAfterTimeLimit`, `unbiased`, drop-runs, `onAllRunsComplete`) | configurar el ciclo de vida con plugins, no con callbacks en las opciones |
| `reporter` / `asyncReporter` deprecados (#7240) | usar el plugin de reporting |
| `timeout` en parámetros deprecado (#7237) | usar el plugin `timeout` |
| `onFinished` / `beforeRun`, `onPropertyFailure` / `afterFailure` deprecados (#7232) | `beforeEach` / `afterEach` |
| parámetros sustituidos por plugins deprecados (#7260), removals de v5 anunciados (#7261) | no escribir API nueva sobre las opciones viejas |

Ninguno de esos parámetros aparece hoy en el worker (`fc.assert(..., { numRuns, verbose })` y poco más), así que no hay migración pendiente: la regla es **no introducirlos** en tests nuevos. El adaptador `@fast-check/vitest` no es necesario y `@fast-check/vitest-v4` no existe como paquete.

### Setup

```bash
# En worker
pnpm add -D fast-check
```

### `fc.assert` + `fc.property` — Integration with Vitest

fast-check se integra con Vitest usando `fc.assert` + `fc.property` / `fc.asyncProperty` — no necesita paquete adapter. Este es el patrón que usa el propio worker (ver `apps/worker/src/auth/nonce.property.test.ts`).

```typescript
import { fc } from 'fast-check';

// Property: entry fee is always deducted exactly once from the balance
it('preserves entry fee across resolution', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.bigInt({ min: 1n, max: 1000000n }),
      fc.bigInt({ min: 1n, max: 1000000n }),
      async (balance, entryFee) => {
        fc.pre(entryFee <= balance);
        const expected = balance - entryFee;
        const actual = await resolveAndReadBalance(balance, entryFee); // helper del test
        expect(actual).toBe(expected);
      }
    ),
    { numRuns: 200, verbose: true }
  );
});
```

> Nota: `fc.assertProperty` NO existe en fast-check 4.10.x (verificado contra `node_modules/fast-check`); versiones anteriores de esta referencia lo documentaban por error. Usar siempre `fc.assert` + `fc.property`/`fc.asyncProperty`.

### Parametrizacion (`test.each`)

Para casos parametrizados combinados con propiedades, usar `test.each` de Vitest para fijar escenarios y `fc.assert` dentro de cada caso para las partes generativas.

### Performance (4.10.x)

fast-check 4.10.x incluye mejoras de performance en `fc.integer`, `fc.record`, y generadores sobre 4.9.x (claim cualitativa sin benchmark propio del repo; para numeros concretos medir contra `apps/worker` antes de asumir ganancias).

### `entityGraph` shrinkable (4.9.0+)

Los objetos grafos generados por `entityGraph` ahora son shrinkable via `chainUntil`, lo que significa que fast-check produce contraejemplos minimos cuando falla.

```typescript
import { entityGraph, chainUntil } from 'fast-check';

const graph = entityGraph({
  nodes: { id: fc.integer(), name: fc.string() },
  edges: { from: fc.integer(), to: fc.integer() },
});

await fc.assert(
  fc.property(entityGraph({
    nodes: { id: fc.integer(), name: fc.string() },
    edges: { from: fc.integer(), to: fc.integer() },
  }), (g) => {
    // Propiedad: todo edge from/to refiere a un nodo existente
    const nodeIds = new Set(g.nodes?.map(n => n.id) ?? []);
    g.edges?.forEach(e => {
      expect(nodeIds.has(e.from)).toBe(true);
      expect(nodeIds.has(e.to)).toBe(true);
    });
  }),
  { numRuns: 100 }
);
```

## 15. Biome — Lint & Rule Enforcement en Tests

Biome **2.6.6** (raíz `package.json:9`; último stable 2.6.8, patch) integrado para verificación estática de tests del worker. Ejecutar antes de commit y en CI.

### 15.1 Setup

Ya instalado en la raíz del monorepo — `pnpm lint` / `pnpm lint:fix` lo invocan; no agregues una segunda copia en el worker.

Script en `package.json`:
```json
{
  "scripts": {
    "lint:tests": "biome check --files-ignore-unknown=true 'apps/worker/**/*.test.ts' 'apps/worker/**/*.spec.ts'",
    "check:tests": "biome check --no-errors-on-unmatched 'apps/worker/**/*.test.ts' 'apps/worker/**/*.spec.ts'"
  }
}
```

### 15.2 Reglas relevantes para CryptoDuels

| Regla | Qué hace | Por qué importa |
|---|---|---|
| `noConsole` | Error si hay `console.log` en código (tests incluidos) | GGA regla: tests no deben usar `console.log` — usar structured logging o eliminar |
| `useConsoleLog` / `noUndeclaredVariables` | Variables no declaradas en tests | Previene tests que pasan por efecto colateral |
| `noUnusedImports` / `noUnusedVariables` | Imports no usados | Tests limpios, sin ruido |
| **`noTailwindArbitraryValue`** (nursery) | Reporta valores arbitrarios de Tailwind (`h-[123px]`, `w-[300px]`) | CryptoDuels usa tokens CSS (cero hex literals en UI) — este rule es nursery, habilitar con `allow: []` |
| `noDoubleEquals` | `==` en vez de `===` | Consistencia de código en tests |

### 15.3 Config Biome para tests

`.biomerc` (o `biome.json` root):
```json
{
  "formatter": {
    "enabled": true,
    "lineWidth": 100
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "complexity": {
        "noForEach": "error",
        "noExcessiveCognitiveComplexity": {
          "level": "error",
          "options": { "maxAllowedComplexity": 10 }
        }
      },
      "correctness": {
        "noUnusedVariables": "error",
        "noUnusedImports": "error"
      },
      "suspicious": {
        "noExplicitAny": "warn"
      },
      "style": {
        "noUselessElse": "error",
        "noNonNullAssertion": "warn"
      }
    }
  },
  "files": {
    "ignoreUnknown": true
  }
}
```

> **Nota**: Para activar reglas nursery como `noTailwindArbitraryValue`, agregar bajo `rules` → `nursery`:
> ```json
> "nursery": {
>   "rules": {
>     "noTailwindArbitraryValue": "warn"
>   }
> }
> ```

### 15.4 Integración con CI / pre-commit

```bash
# Pre-commit (si Biome está configurado como linter pre-commit)
pnpm lint:tests --fix  # auto-fix donde sea posible
```

En CI (GitHub Actions):
```yaml
- name: Check worker tests with Biome
  run: pnpm lint:tests
```

El goal es **cero `console.log` y cero valores arbitrarios de Tailwind en tests** que rendericen UI — Biome detecta ambos de forma automática.

**See `references/redis-testing.md` for Redis-specific examples.**

## 16. Vitest 5 — Migración completada

Migración completada en commit db098455; el repo está hoy en **vitest `^5.1.0`** y `@vitest/coverage-v8@^5.1.0` (`apps/worker/package.json:65` y `:59`). [5.0.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0), [5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0).

### Breaking changes aplicados (todos resueltos en migration commit)

| Cambio | Resolución aplicada |
|---|---|
| `clearMocks: true` default (PR [#10613](https://github.com/vitest-dev/vitest/pull/10613)) | **El worker lo desactiva** (`clearMocks: false` en las cuatro configs): los guards de production-leak afirman llamadas hechas en module-load y el default las borraba. No revertir. |
| Async assertions deben esperarse (PR [#10868](https://github.com/vitest-dev/vitest/pull/10868)) | Revisar `expect().resolves` / `expect().rejects` — deben ir en chain awaitable. `await expect(promise).resolves.toBe(...)` |
| `[reporters]` output → `.vitest/` dir (PR [#10621](https://github.com/vitest-dev/vitest/pull/10621)) | Output de reportes ahora en `.vitest/` — stdout solo para CI reporters explícitos |
| `detectAsyncLeaks` con `setImmediate` (PR [#10608](https://github.com/vitest-dev/vitest/pull/10608)) | Validar que no haya falsos positivos post-migración. Leak detection mejorado. |
| `@vitest/runner` inlined (PR [#10511](https://github.com/vitest-dev/vitest/pull/10511)) | Eliminar cualquier import directo de `@vitest/runner`. No se usaban.
| `Mocked class instances preservan prototype methods` (PR [#10910](https://github.com/vitest-dev/vitest/pull/10910)) | Comportamiento más predecible para herencia de clases mockeadas. |
| `parseSpecifications` out of experimental (PR #11087) | Specs de test parseados estáticamente. ✅ Aplicado. |
| `clearCache` out of experimental (PR #11086) | Cache de test management. ✅ Aplicado. |
| @sinonjs/fake-timers con Temporal mocking (PR #10654) | Soporte para Temporal API en fake timers. ✅ Aplicado. |
| Playwright-trace UI (PR #11059) | Link a trace viewer en el UI. ✅ Aplicado. |
| `vi.when()` (promoted from beta) | Mock resolution condicional diferida. ✅ Aplicado. |
| `--allow-threads` CLI flag (5.0.1 feature) | Web Workers en tests. Feature de 5.0.1. |
| htmlescape() removed | Breaking removal. ✅ Breaking aplicado. |
| Strict importers (PR #10460, #10462) | `vi.mock()`/`vi.spyOn()`/`vi.doMock()` strict importers. ✅ Breaking aplicado. |

### `vi.when()` — Mock resolution condicional

Mock resolution condicional diferida — disponible desde Vitest 4.1+, stabilizado en 5.x:

```typescript
import { vi } from 'vitest';

const fn = vi.fn();
fn.mockImplementation((arg) => `default-${arg}`);

// Resuelve solo cuando arg === 'special'
fn.mockImplementation(vi.when((arg) => arg === 'special', {
  implementation: () => 'special-result',
}));

fn('normal');    // → 'default-normal'
fn('special');   // → 'special-result'
fn('normal');    // → 'default-normal'
```

Uso en worker: mockear `simulateContract` que responda diferente segun el `contractAddress`.

### `webdriverio` removido en v5 (PR [#10675](https://github.com/vitest-dev/vitest/pull/10675))

Sin impacto — el worker no usa browser testing.

---

## 17. Reference Map

| Topic | Reference |
|---|---|
| **Shared WS test harness (canónico)** | `apps/worker/src/__tests__/factories/ws-test-harness.ts` |
| Full examples (mock factories, WS setup, fixtures, templates) | `references/vitest-examples.md` |
| Redis testing completo (dobles en `test-support/`, tier wire Memurai/CI, queues, nonces, rate limit) | `references/redis-testing.md` |
| Stryker: config real (11 archivos mutados), opciones del runner y thresholds | §13 |
| General test best practices | `.pi/skills/testing-patterns` |
| Hardhat + Chai (contracts) | `.pi/skills/solidity-testing` |
| WebSocket protocol spec | `.pi/skills/ws-protocol` |
| Redis patterns and data structures | `.pi/skills/redis-patterns` |
| Matchmaking engine design | `.pi/skills/matchmaking-engine` |
| Operator nonce management | `.pi/skills/operator-wallet-management` |
| Vitest config docs | https://vitest.dev/config/ |
| viem test utilities | https://viem.sh/docs/utilities/getContract |
| ws library API | https://github.com/websockets/ws |
| Redis real local (Memurai) | `pnpm wire:redis start` · `docs/testing/TESTING-GUIDELINES.md` §5.1 |
| Stryker docs | https://stryker-mutator.io/docs/stryker-js/vitest-runner/ |
| fast-check docs | https://fast-check.dev/ |
| fast-check `fc.assert` / `fc.property` | https://fast-check.dev/latest/api/classes/fast_check.Assert.html |
| Biome docs | https://biomejs.dev/ |
| noTailwindArbitraryValue | https://github.com/biomejs/biome/pull/10094 |

## 12. Anti-Pattern: Dynamic Imports Inside Tests (added 2026-08-29)

wait import('./heavy-module.js') INSIDE a test body consumes the test's 5s timeout budget. For modules with heavy dependency trees (viem, ioredis chains), the cold import can exceed the default timeout when the full suite (269 files) loads them concurrently in shared forks. It passes isolated but times out in suite — a misleading flake.

**Rule**: when the module exists, use a static import at file top. Reserve dynamic import() only for tests whose SUBJECT is module resolution itself (e.g., RED-phase guards), and hoist them to top-level wait import() if the module is heavy. Source: PR #1112 R1 — D3.1a timed out in full suite but passed isolated (Engram review/fix-tech-debts-ask/75be3cff/R1).
