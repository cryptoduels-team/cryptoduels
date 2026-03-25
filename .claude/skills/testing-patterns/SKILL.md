---
name: testing-patterns
description: Testing patterns and principles. Unit, integration, mocking strategies.
trigger: "cuando escribas tests unitarios, de integracion, o estrategias de mocking"
scope: shared
auto_invoke:
  - "escribir tests unitarios/integracion"
  - "implementar estrategias de mocking"
  - "disenar test pyramid"
  - "configurar test infrastructure"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-03-18

# Testing Patterns

## 1. Testing Pyramid

```
        /\          E2E (Few)
       /  \         Critical flows
      /----\
     /      \       Integration (Some)
    /--------\      API, DB queries
   /          \
  /------------\    Unit (Many)
                    Functions, classes
```

## 2. AAA Pattern

| Step | Purpose |
|------|---------|
| **Arrange** | Set up test data |
| **Act** | Execute code under test |
| **Assert** | Verify outcome |

## 3. Test Type Selection

| Type | Best For | Speed | Location |
|------|----------|-------|----------|
| **Unit** | Pure functions, validations, transformers | Fast (<50ms) | `tests/unit/` |
| **Integration** | API routes, services, DB queries | Medium | `tests/integration/` |
| **E2E** | Critical user flows, RBAC | Slow | `tests/e2e/` |

## 4. Unit Test Principles

### FIRST

| Principle | Meaning |
|-----------|---------|
| Fast | < 100ms each |
| Isolated | No external deps |
| Repeatable | Same result always |
| Self-checking | No manual verification |
| Timely | Written with code |

### What to Unit Test

| Test | Don't Test |
|------|------------|
| Business logic | Framework code |
| Edge cases | Third-party libs |
| Error handling | Simple getters |
| Transformers | DB queries (integration) |

## 5. Integration Test Principles

### What to Test

| Area | Focus |
|------|-------|
| API endpoints | Request/response envelope |
| Database | Queries, transactions |
| Services | Business logic with deps |
| Auth | Session, RBAC policies |

### Setup/Teardown

| Phase | Action |
|-------|--------|
| Before All | Connect resources |
| Before Each | Reset state, clear mocks |
| After Each | Clean up |
| After All | Disconnect |

## 6. Mocking Principles

### When to Mock

| Mock | Don't Mock |
|------|------------|
| External APIs | The code under test |
| Database (unit tests) | Simple dependencies |
| Time/random | Pure functions |
| Network | In-memory stores |
| Auth session | DB in integration |

### Mock Types

| Type | Use |
|------|-----|
| Stub | Return fixed values |
| Spy | Track calls |
| Mock | Set expectations |
| Fake | Simplified implementation |

## 6b. Container DI Testing

### When to Use Each Approach

| Approach | Use When | Pros | Cons |
|----------|----------|------|------|
| `vi.mock()` | Module-level mocking, quick isolation | Simple, well-known | Hoisted, fragile paths |
| `vi.spyOn()` | Spy on specific methods | Non-invasive | Can't replace entire deps |
| Container DI | Service with multiple deps, ports/adapters | Type-safe, explicit | Requires container setup |
| Constructor injection | Class with 1-2 deps | Simple, no framework | Verbose for many deps |

### Container Swap Pattern

Replace real bindings with test doubles per test, restore in teardown.

```typescript
// test-utils/container.ts
import { container } from '@/lib/container'

const originalBindings = new Map()

export function replaceInContainer<T>(token: string, impl: T): void {
  originalBindings.set(token, container.get(token))
  container.bind(token, impl)
}

export function restoreContainer(): void {
  for (const [token, impl] of originalBindings) {
    container.bind(token, impl)
  }
  originalBindings.clear()
}
```

### Usage in Tests

```typescript
import { replaceInContainer, restoreContainer } from '@/test-utils/container'

describe('EstudioService', () => {
  afterEach(() => restoreContainer())

  it('should calculate savings', async () => {
    // Arrange — swap port with test double
    replaceInContainer('PricingPort', {
      getPrice: vi.fn().mockResolvedValue(0.15),
    })

    // Act
    const result = await estudioService.calculate(input)

    // Assert
    expect(result.savings).toBeGreaterThan(0)
  })
})
```

### Anti-Patterns

| Don't | Why | Do |
|-------|-----|----|
| Mix `vi.mock()` + container DI | Double-mock, inconsistent state | Pick one approach per test file |
| Forget `afterEach(restoreContainer)` | State leaks between tests | Always restore in teardown |
| Mock ports you don't own | Fragile, couples to implementation | Use fakes for external APIs |

> **Cross-references:** `clean-architecture` (ports/adapters), `vitest` (mock API), `testing-patterns` sec. 8 (test data factories for building test doubles).

## 7. Test Organization

### Naming

| Pattern | Example |
|---------|---------|
| Should behavior | "should return error when invalid input" |
| When condition | "when user not found, returns 404" |

### Grouping

| Level | Use |
|-------|-----|
| `describe` | Group by feature/function |
| `it`/`test` | Individual case |
| `beforeEach` | Common setup |
| `test.step` | Multi-step flows (E2E) |

## 8. Test Data

### Strategies

| Approach | Use |
|----------|-----|
| Factories | Generate test data with defaults |
| Fixtures | Predefined datasets |
| Builders | Fluent object creation |
| Unique IDs | `Date.now()` suffix for E2E |

### Principles

- Use realistic data
- Randomize non-essential values
- Share common fixtures via setup files
- Keep data minimal — solo lo necesario para el test

## 9. Best Practices

| Practice | Why |
|----------|-----|
| One assert per test | Clear failure reason |
| Independent tests | No order dependency |
| Fast tests | Run frequently |
| Descriptive names | Self-documenting |
| Clean up after each | Avoid side effects |
| Test behavior, not impl | Survives refactors |

## 10. Anti-Patterns

| Don't | Do |
|-------|-----|
| Test implementation | Test behavior |
| Duplicate test code | Use factories/fixtures |
| Complex test setup | Simplify or split |
| Ignore flaky tests | Fix root cause |
| Skip cleanup | Reset state each test |
| `waitForTimeout` | Web-first assertions |
| CSS selectors in E2E | `getByRole`/`getByLabel` |
| Mock everything | Mock at boundaries only |
| `screen.getByText('X').toBeDefined()` | `screen.getByText('X').toBeInTheDocument()` — `getByText` throws if missing, so `toBeDefined()` is a tautology that always passes. Use `toBeInTheDocument()` from jest-dom |
| `await GET(req)` without capturing response | `const res = await GET(req); expect(res.status).toBe(200)` — discarding the response means a 500 error passes silently |
| `{ user } as unknown as Session` | Use session factories from `tests/mocks/sessions` — type-safe, DRY, self-documenting |
| `mockValue as never` on mock returns | Use domain entity factories: `buildDuel()`, `buildPlayer()`, etc. from `tests/factories` — proper types, sensible defaults, overrideable |

## 11. Vitest V4 Config (pin: `vitest@^4.1.0`)

> Detalle completo: skill `vitest`. Versión mínima recomendada: **4.1.0** (2026-03-12).

### V4 Breaking Changes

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

### V4 Mock Behavior Changes (CRITICAL)

| Before (v3) | After (v4) |
|-------------|------------|
| `vi.restoreAllMocks()` restores all mocks | Only restores `vi.spyOn()` mocks — NOT `vi.fn()` or automocks |
| `vi.fn().mock.invocationCallOrder` starts at 0 | Starts at **1** (aligned with Jest) |
| Automocked getters call original | Return `undefined` by default |

### Multi-Environment Setup (V4)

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

### Per-File Environment Override

```typescript
/**
 * @vitest-environment jsdom
 */
test('creates DOM element', () => {
  const div = document.createElement('div')
  expect(div).not.toBeNull()
})
```

### Environment Types

| Environment | Use Case |
|-------------|----------|
| `node` | API routes, services, DB (default) |
| `jsdom` | React components, DOM manipulation |
| `happy-dom` | Faster jsdom alternative |
| `edge-runtime` | Vercel Edge Functions |

### V4 New Features

| Feature | Descripcion |
|---------|-------------|
| Browser Mode (stable) | Test UI en browser real. Providers: `@vitest/browser-playwright` |
| Visual Regression | `toMatchScreenshot()` en Browser Mode (pixelmatch comparator) |
| Playwright Traces | Trace files para debugging en Playwright Trace Viewer |
| `expect.schemaMatching` | Asymmetric matcher con Zod/Valibot/ArkType |

### V4.1 New Features (4.1.0, 2026-03-12)

| Feature | Descripcion |
|---------|-------------|
| `--detect-async-leaks` | Detecta async operations que escapan del test |
| `mockThrow` / `mockThrowOnce` | `vi.fn().mockThrow(error)` — sugar para throw en mocks |
| `update: "none"` snapshots | Mejor comportamiento de snapshots en CI |
| Coverage ignore comments | Restaurado soporte `/* v8 ignore start/stop */` para v8 e istanbul |

## 12. Resources

- [Vitest Docs](https://vitest.dev) — skill `vitest` para detalle completo
- [Playwright Docs](https://playwright.dev) — skill `e2e-testing-patterns` para E2E
- [Projects Guide](https://vitest.dev/guide/projects)
- [Migration v3 to v4](https://vitest.dev/guide/migration.html)
- [Vitest 4.0 Blog](https://vitest.dev/blog/vitest-4)
- [Vitest 4.1 Blog](https://vitest.dev/blog/vitest-4-1)

## 13. Anti-patrones

- **NO usar vi.mock() factory con campos inventados** — `vi.mock()` bypasses TypeScript, permitiendo retornar shapes que no coinciden con el tipo real. El test pasa pero valida datos falsos. Fix: verificar los campos contra la interfaz/tipo del port antes de mockear.
- **NO reimplementar lógica de producción en mocks** — Copiar la implementación de una función en un `vi.fn()` acopla el test a la implementación. Si la producción cambia, el mock diverge silenciosamente. Fix: usar `vi.fn()` simple y assertar argumentos de llamada; testear la función real en su propio test unitario.

> **Remember:** Tests are documentation. If someone can't understand what the code does from the tests, rewrite them.

## Cross-References

| Skill | Relacion | Cuando leer |
|-------|----------|-------------|
| `solidity-testing` | Hardhat + Chai/Mocha, loadFixture, coverage para contratos | Tests de contratos Solidity |
| `contract-invariant-testing` | Invariant testing, property-based testing para contratos | Verificar invariantes del vault |
| `e2e-testing-patterns` | Playwright, flujos completos connect→deposit→duel | Tests E2E de la plataforma |
| `test-driven-development` | Ciclo red-green-refactor, Iron Law TDD | Proceso de escritura de tests |
| `data-validation-patterns` | Validacion de inputs USDC, BigInt, direcciones | Tests de validacion de datos |
| `concurrency-patterns` | Tests de race conditions, mutex, nonce queue | Tests del worker concurrente |
| `dependency-injection-node` | Inyeccion de dependencias para facilitar testeo con DI | Container swap en tests de servicios |
