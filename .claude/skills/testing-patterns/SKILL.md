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

> Verificado: 2026-05-01 (refresh mensual — Pyramid/Trophy/Contract testing son patrones evergreen, sin shifts disruptivos en 2026)

# Testing Patterns

## 1. Testing Pyramid (clasico) y Testing Trophy (alternativa frontend)

### Pyramid (Cohn, 2009)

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

### Trophy (Kent C. Dodds, 2018) — heuristica para apps JS/TS

```
        /----\        E2E (Few)
       /      \       Critical user flows
      /--------\
     /          \     Integration (Most) ⭐
    /------------\    Components + API + state
   /              \
  /----------------\  Unit (Some)
 /                  \ Pure functions, transformers
/--------------------\
        Static        Linter + tipos (TS, Biome) — fundacion gratis
```

### Pyramid vs Trophy (cuando usar cada modelo)

| Eje | Pyramid | Trophy |
|-----|---------|--------|
| **Foco** | Velocidad/coste de mantenimiento | ROI = confianza / tiempo invertido |
| **Capa dominante** | Unit | Integration |
| **Static (linter, types)** | Implicito | Explicito como base |
| **Mejor para** | Backend stateful, dominios con logica densa | Frontend SPA, BFF/API gateway, codebases JS/TS |
| **Riesgo** | Sobre-testar funciones triviales, holes en colaboracion | Tests integration mas lentos en CI |

**CryptoDuels** mezcla ambos por dominio:
- `apps/web/` → Trophy (componentes + hooks + Wagmi son colaboraciones, no logica pura)
- `apps/worker/` → Pyramid hibrido (logica de matchmaking/saga es densa, merece unit puro)
- `contracts/` → Pyramid estricto (Solidity unit + invariant + fuzz, ver `solidity-testing` y `contract-invariant-testing`)

> Ambos modelos son **heuristicas**, no prescripciones. Lo que importa es el equilibrio coste/confianza para TU codebase.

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

## 11. Contract Testing (CDC — Consumer-Driven Contracts)

Patron para validar fronteras entre servicios sin ejecutar end-to-end. El **consumer** (frontend) define las interacciones esperadas; el **provider** (worker) verifica que las cumple. Mucho mas barato y estable que E2E para detectar breaking changes en APIs.

### Cuando usar contract testing en CryptoDuels

| Frontera | Consumer | Provider | Tooling sugerido |
|----------|----------|----------|------------------|
| **Frontend ↔ Worker (WebSocket)** | `apps/web` (`useWebSocket` hook) | `apps/worker` (`ws-protocol`) | Pact JS o schema-first con Zod compartido en `packages/shared` |
| **Worker ↔ Smart contracts (eventos)** | `apps/worker` (event listener) | `contracts/` (eventos emitidos) | Snapshot de ABI + tests de viem `decodeEventLog` con fixtures |
| **Frontend ↔ Smart contracts (reads)** | `apps/web` (Wagmi hooks) | `contracts/` (vistas publicas) | TypeChain types + tests con `viem` mock contra Saigon fork |

### Patron schema-first con Zod (preferido para CryptoDuels)

```typescript
// packages/shared/src/ws/schemas.ts — fuente unica de verdad
import { z } from 'zod'

export const DuelResolvedMessage = z.object({
  type: z.literal('duel.resolved'),
  duelId: z.string(),
  winner: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  prizePool: z.string(), // BigInt serializado
  timestamp: z.number(),
})

export type DuelResolvedMessage = z.infer<typeof DuelResolvedMessage>
```

```typescript
// apps/worker/tests/ws/duel-resolved.contract.test.ts
import { DuelResolvedMessage } from '@shared/ws/schemas'

it('worker emits messages matching the shared contract', () => {
  const msg = buildResolvedMessage(duel)
  // El test FALLA si el worker emite algo que el consumer no puede parsear
  expect(() => DuelResolvedMessage.parse(msg)).not.toThrow()
})
```

```typescript
// apps/web/tests/ws/handler.contract.test.ts
import { DuelResolvedMessage } from '@shared/ws/schemas'

it('client handler accepts every shape allowed by the contract', () => {
  const fixture: DuelResolvedMessage = {
    type: 'duel.resolved',
    duelId: 'abc',
    winner: '0x1234...',
    prizePool: '1000000',
    timestamp: Date.now(),
  }
  expect(() => handleMessage(fixture)).not.toThrow()
})
```

### Patron Pact (cuando justificarlo)

Pact tiene mas overhead (broker, can-i-deploy en CI). Solo justifica si:
- Worker y frontend evolucionan en repos separados (NO es nuestro caso — monorepo)
- Hay multiples consumers del mismo provider
- Necesitas verificacion bidireccional con un OAS

**Para CryptoDuels (monorepo + 1 consumer + 1 provider) → schema-first con Zod compartido es suficiente.** Pact seria over-engineering.

### Best practices

| Do | Don't |
|----|-------|
| Schemas compartidos en `packages/shared` | Duplicar tipos en frontend y worker |
| Matchers tolerantes (no over-asserting) | Asertar campos que el consumer no usa |
| Testear ambos lados con la MISMA fuente | Mockear el contract — pierde sentido |
| Versionar el schema (semver minor para nuevos campos opcionales) | Romper consumers con breaking changes silenciosos |

> **Cross-references:** `data-validation-patterns` (Zod schemas), `message-protocol-design` (envelope WS), `ws-protocol` (worker side), `websocket-client-react` (frontend side).

## 12. AI-assisted test generation (con caveats)

Herramientas LLM (Copilot, Cursor, Claude Code) pueden generar tests boilerplate rapido. **Sirven**, pero con limites claros:

### Cuando ayuda

| Caso | Por que |
|------|---------|
| Boilerplate de fixtures/factories | Repetitivo, patron conocido, baja entropia |
| Edge cases en pure functions | El LLM enumera variantes que se nos escapan |
| Conversion de un test existente a otro framework | Traduccion mecanica |

### Cuando NO confiar

| Caso | Riesgo |
|------|--------|
| Mocks de modulos completos (vi.mock factory) | LLM inventa shapes que no coinciden con el tipo real — test pasa, pero valida datos falsos (ver Anti-patron #1, sec. 15) |
| Tests de logica de negocio compleja | LLM no entiende invariantes del dominio (USDC accounting, VRF callback, mutex). Tests "verdes" que no protegen nada |
| Tests de seguridad / contratos | Falsos positivos disfrazados de cobertura |
| Snapshot tests "auto-generados" | Snapshot del bug, no del comportamiento esperado |

### Regla de oro

LLM como **acelerador del primer draft**, NUNCA como autor final. El test debe ser revisado linea por linea por un humano que entienda el dominio. Si el dev no sabe que esta testando, el LLM tampoco — solo automatiza la ignorancia.

> **Investigacion 2026:** estudios reportan 70-95% de proyectos AI-testing fracasan al pasar de pilot a produccion por flakiness y false positives. La promesa de "AI escribe tests" sigue siendo PARCIAL en 2026. Trata cada test generado como codigo de un junior — necesita review.

## 13. Vitest V4 Config (pin: `vitest@^4.1.0`)

Vitest v4 introduce cambios disruptivos: multi-project architecture (`projects[]` reemplaza `defineWorkspace`), `maxWorkers` unificado, mock behavior changes en `vi.restoreAllMocks()`, Browser Mode estable y `expect.schemaMatching` para matching con Zod.

**Cuando importa la version del runner**: configurando un proyecto nuevo, migrando v3 → v4, debugging mocks que "ya no se restauran", o usando Browser Mode.

→ Detalle completo en [`references/vitest-v4-config.md`](references/vitest-v4-config.md): breaking changes, mock behavior changes, multi-environment setup, V4/V4.1 features.

→ Para patrones especificos del worker (pool:forks, viem mocking, ioredis-mock), ver skill `vitest-worker-testing`. Para tests React, skill `react-component-testing`.

## 14. Resources

- [Vitest Docs](https://vitest.dev) — skill `vitest` para detalle completo
- [Playwright Docs](https://playwright.dev) — skill `e2e-testing-patterns` para E2E
- [Projects Guide](https://vitest.dev/guide/projects)
- [Migration v3 to v4](https://vitest.dev/guide/migration.html)
- [Vitest 4.0 Blog](https://vitest.dev/blog/vitest-4)
- [Vitest 4.1 Blog](https://vitest.dev/blog/vitest-4-1)

## 15. Anti-patrones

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
