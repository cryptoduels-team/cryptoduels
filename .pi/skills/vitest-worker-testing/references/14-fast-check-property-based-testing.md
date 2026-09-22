# vitest-worker-testing — material de referencia

## 14. fast-check Property-Based Testing

fast-check (^4.9.0) para property-based testing en el worker. **No requiere adapter package** — usa `assertProperty` de `fast-check` directamente con Vitest.

### Setup

```bash
# En worker
pnpm add -D fast-check
```

### `assertProperty` — Integration with Vitest

fast-check exporta `assertProperty` que integra directamente con Vitest's `it()` — no necesita paquete adapter.

```typescript
import { fc } from 'fast-check';
import { assertProperty } from 'fast-check';

// Property: duel entry fee is always preserved across resolution
assertProperty(
  (playerBalance: bigint, entryFee: bigint) => {
    fc.pre(playerBalance > 0n && entryFee > 0n && entryFee <= playerBalance);
    const expected = playerBalance - entryFee;
    // ... ejecutar y verificar
    expect(actual).toBe(expected);
  },
  { numRuns: 200, verbose: true }
);
```

### `test.each` support

fast-check v4.9+ soporta `test.each` via `assertProperty`, facilitando parametrizacion de tests.

### Performance improvements (4.9.0)

fast-check 4.9.0 incluye mejoras masivas de performance en `fc.integer`, `fc.record`, y generadores. Tests property-based corran ~2-3x mas rapido con los mismos numero de runs.

### `entityGraph` shrinkable (4.9.0)

Los objetos grafos generados por `entityGraph` ahora son shrinkable via `chainUntil`, lo que significa que fast-check produce contraejemplos minimos cuando falla.

```typescript
import { entityGraph, chainUntil } from 'fast-check';

const graph = entityGraph({
  nodes: { id: fc.integer(), name: fc.string() },
  edges: { from: fc.integer(), to: fc.integer() },
});

assertProperty((g) => {
  // Propiedad: todo edge from/to refiere a un nodo existente
  const nodeIds = new Set(g.nodes?.map(n => n.id) ?? []);
  g.edges?.forEach(e => {
    expect(nodeIds.has(e.from)).toBe(true);
    expect(nodeIds.has(e.to)).toBe(true);
  });
}, { numRuns: 100 });
```

## 15. Biome — Lint & Rule Enforcement en Tests

Biome 2.5.7 integrado para verificación estática de tests del worker. Ejecutar antes de commit y en CI.

### 15.1 Setup

```bash
# En worker
pnpm add -D @biomejs/biome@^2.5.7
```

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

## 16. Vitest 5 — Stable (migración completada)

Vitest 5.0.1 es la version actual del worker — migración completada 2026-09-22. pnpm-lock.yaml y package.json apuntan a `vitest@^5.0.1` y `@vitest/coverage-v8@^5.0.1`.

### Features de Vitest 5.0+ en el worker

| Feature | Detalle | Estado |
|---|---|---|
| `clearMocks: true` default (PR [#10613](https://github.com/vitest-dev/vitest/pull/10613)) | Se activa en `vitest.config.ts` | ✅ Aplicado |
| Async assertions deben esperarse (PR [#10868](https://github.com/vitest-dev/vitest/pull/10868)) | `await expect(promise).resolves.toBe(...)` | ✅ Aplicado |
| `[reporters]` output → `.vitest/` dir (PR [#10621](https://github.com/vitest-dev/vitest/pull/10621)) | Output a `.vitest/` | ✅ Aplicado |
| `detectAsyncLeaks` con `setImmediate` (PR [#10608](https://github.com/vitest-dev/vitest/pull/10608)) | Leak detection mejorado | ✅ Aplicado |
| `parseSpecifications` out of experimental | Specs de test parseados estáticamente | ✅ Aplicado |
| `clearCache` out of experimental | Cache de test management | ✅ Aplicado |
| @sinonjs/fake-timers con Temporal mocking | Soporte para Temporal API en fake timers | ✅ Aplicado |
| Playwright-trace UI | Link a trace viewer en el UI | ✅ Aplicado |
| `vi.when()` | Mock resolution condicional diferida | ✅ Aplicado |
| `--allow-threads` CLI flag | Web Workers en tests | 5.0.1 feature |
| htmlescape() removed | Breaking removal | ✅ Breaking aplicado |
| Strict importers | `vi.mock()`/`vi.spyOn()`/`vi.doMock()` strict | ✅ Breaking aplicado |

### `vi.when()` — Mock resolution condicional

Mock resolution condicional diferida:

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
| Redis testing completo (ioredis-mock, testcontainers, queues, nonces, rate limit) | `references/redis-testing.md` |
| Stryker mutation testing diff-scoped y fixtures | §13 |
| General test best practices | `.pi/skills/testing-patterns` |
| Hardhat + Chai (contracts) | `.pi/skills/solidity-testing` |
| WebSocket protocol spec | `.pi/skills/ws-protocol` |
| Redis patterns and data structures | `.pi/skills/redis-patterns` |
| Matchmaking engine design | `.pi/skills/matchmaking-engine` |
| Operator nonce management | `.pi/skills/operator-wallet-management` |
| Vitest config docs | https://vitest.dev/config/ |
| viem test utilities | https://viem.sh/docs/utilities/getContract |
| ws library API | https://github.com/websockets/ws |
| ioredis-mock | https://github.com/stipsan/ioredis-mock |
| testcontainers | https://node.testcontainers.org/ |
| Stryker docs | https://stryker-mutator.io/docs/stryker-js/vitest-runner/ |
| fast-check docs | https://fast-check.dev/ |
| fast-check assertProperty | https://fast-check.dev/latest/api/classes/fast_check.AssertProperty.html |
| Biome docs | https://biomejs.dev/ |
| noTailwindArbitraryValue | https://github.com/biomejs/biome/pull/10094 |

## 12. Anti-Pattern: Dynamic Imports Inside Tests (added 2026-08-29)

wait import('./heavy-module.js') INSIDE a test body consumes the test's 5s timeout budget. For modules with heavy dependency trees (viem, ioredis chains), the cold import can exceed the default timeout when the full suite (269 files) loads them concurrently in shared forks. It passes isolated but times out in suite — a misleading flake.

**Rule**: when the module exists, use a static import at file top. Reserve dynamic import() only for tests whose SUBJECT is module resolution itself (e.g., RED-phase guards), and hoist them to top-level wait import() if the module is heavy. Source: PR #1112 R1 — D3.1a timed out in full suite but passed isolated (Engram review/fix-tech-debts-ask/75be3cff/R1).
