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

> Verificado: 2026-11-10 (versiones resueltas contra node_modules/pnpm-lock, cada claim con fuente primaria):
> - Vitest **5.0.1** resuelto (`^5.0.1` en pkg.json); upstream latest **5.1.0** — [releases](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0). 5.0.2–5.0.5 patches NO activos; 5.1.0 FEATURES nuevos (`--last-failed`, `vi.waitFor`, fake timers ampliado) NO activos hasta bump.
> > 5.0.2–5.0.5 — mismos patches listados en references/vitest-v5-config.md (se mantiene al dia en el ref).
> - Biome **2.5.14** resuelto; upstream latest **2.6.6** (2026-10-20) — [2.6.2](https://github.com/biomejs/biome/releases), [2.6.3](https://github.com/biomejs/biome/releases) — 59 reglas de nursery a stable incluyendo test rules. Pin de proyecto NO actualizado aún.
> - fast-check **4.10.1** resuelto (`^4.10.1`); upstream latest **4.10.2** — [npm](https://registry.npmjs.org/fast-check). Patch update, sin breaking.
> - Stryker **10.0.0** — [releases](https://github.com/stryker-mutator/stryker-js/releases)
> - Playwright **1.63.0** resuelto; upstream latest **1.65** — [releases](https://github.com/microsoft/playwright/releases) — 7 breaking changes (inert, RFC 6265 cookies, aria snapshots, test.skip/function, failures reporter, -exclusive- lock, y otros). NO activos hasta bump.
> - jsdom **30.1.0** resuelto (`^30.1.0` en pkg.json) — [releases](https://github.com/jsdom/jsdom/releases)

# Testing Patterns

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible* — se sustituye el borde del sistema (socket, HTTP, EIP-1193, `fs`, reloj), nunca un módulo propio ni el storage.

- Un mock es una herramienta de frontera, **no una estrategia de testing**. El tier por defecto no es "unitario con mocks": sale de la tabla §4 de la guía.
- Prohibido: `vi.mock` de nuestro propio código, de Redis/`viem`/`wagmi`, del logger, y `ioredis-mock` (deprecado upstream).
- Prohibido el change detector: una aserción que rompe ante un refactor legal (`expect(spy).toHaveBeenCalled*` como única aserción). Se aserta el efecto observable.
- Un test por clase de equivalencia, cuerpo de 30-45 líneas, DAMP (datos inline) en vez de DRY.
- Gate: `pnpm test:hygiene` (ratchet contra `scripts/test-hygiene-baseline.json`).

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
         Static        Linter + tipos (TS, Biome 2.5+) — fundacion gratis
```

### Pyramid vs Trophy (cuando usar cada modelo)

| Eje | Pyramid | Trophy |
|-----|---------|--------|
| **Foco** | Velocidad/coste de mantenimiento | ROI = confianza / tiempo invertido |
| **Capa dominante** | Unit | Integration |
| **Static (linter, types)** | Implicito | Explicito como base |
| **Mejor para** | Backend stateful, dominios con logica densa | Frontend SPA, BFF/API gateway, codebases JS/TS |
| **Riesgo** | Sobre-testar funciones triviales, holes en colaboracion | Tests integration mas lentos en CI |
| **Diamond** | Balanceado (unit ≈ integration, pocos E2E) — bueno para equipos full-stack. Evita sobre-refactoring de unit tests al hacer cambios de dominio | |

**CryptoDuels** mezcla modelos por dominio (Diamond funciona bien aquí):
- `apps/web/` → Trophy (componentes + hooks + Wagmi son colaboraciones, no logica pura)
- `apps/worker/` → Pyramid hibrido (logica de matchmaking/saga es densa, merece unit puro)
- `contracts/` → Pyramid estricto (Solidity unit + invariant + fuzz, ver `solidity-testing` y `contract-invariant-testing`)

> Ambos modelos son **heuristicas**, no prescripciones. Lo que importa es el equilibrio coste/confianza para TU codebase.

## 2. AAA Pattern

| Step | Purpose |
|------|---------|
| **Arrange** | Set up test data y dependencias |
| **Act** | Ejecutar el código bajo test (exactamente una acción) |
| **Assert** | Verificar el resultado esperado |

**Regla**: cada sección con su comentario explícito. No combinar Act + Assert en una línea.

```typescript
it('resolves a duel and transfers prize to winner', async () => {
  // Arrange
  const duel = createDuelFixture({ state: 'matched', prizePool: 2_000_000n })
  const winner = createPlayerFixture({ address: '0xABCD' })

  // Act
  const result = await resolveDuel(duel, winner)

  // Assert
  expect(result.state).toBe('resolved')
  expect(result.winner).toBe(winner.address)
})
```

> Un test mal estructurado mezcla Act y Assert: `expect(await resolveDuel(...)).toBe(...)`. Correcto pero ilegible. El comentario AAA es documentación para quien lo lea en 6 meses.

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

> Setup/teardown de recursos con ciclo de vida → usar Vitest `test.extend` (sec. 8b) en lugar de `beforeAll`/`afterAll`.

## 6. Mocking Principles

### When to Mock (solo frontera)

Se mockea el **borde del sistema**, nunca el medio. Ver `docs/testing/TESTING-GUIDELINES.md` §5.

| Sí (borde) | No (medio) |
|------|------------|
| APIs externas / HTTP | El código bajo prueba |
| Reloj, aleatoriedad, `randomUUID` | Redis, DB, colas (usar el real) |
| Red (undici `MockAgent`, MSW) | Módulos propios (`@/...`, rutas relativas) |
| Wallet EIP-1193 en el navegador | `viem`, `wagmi`, `ioredis`, el logger |
| Router de framework (`next/navigation`) | Stores en memoria que finge el storage |

Un mock en el medio es una mentira que compila: el test queda verde mientras el producto se rompe.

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

### Table-driven tests (`test.each`)

Para parametrizar un mismo comportamiento con múltiples entradas. Evita `it.only` + copiar fixtures:

```typescript
test.each([
  { state: 'created', canMatch: false },
  { state: 'matched', canMatch: false },
  { state: 'resolved', canMatch: false },
  { state: 'open', canMatch: true },
])('duel en estado "$state" → canMatch=$canMatch', ({ state, canMatch }) => {
  const duel = createDuelFixture({ state })
  expect(isMatchable(duel)).toBe(canMatch)
})
```

## 8. Test Data

### Strategies

| Approach | Use |
|----------|-----|
| **Factory** | Función que genera datos con defaults + override por test. Preferida para unit/integration. |
| **Object Mother** | Factory nombrada con variantes predefinidas: `PlayerMother.banned()`, `DuelMother.resolved()` |
| **Builder fluido** | `new DuelBuilder().withPrize(2_000_000n).matched().build()` — para objetos con muchas transiciones |
| **Vitest fixtures** | `test.extend` con `use()` — setup/teardown por test. Ver sección 8b. |
| **Static fixtures (JSON)** | Solo para E2E o seed de estado de red. Evitar en unit tests — se acoplan al schema. |
| **Unique IDs** | `Date.now()` suffix para E2E paralelo |

### Factory CryptoDuels (override pattern)

```typescript
// tests/factories/duel.factory.ts
export function createDuelFixture(overrides: Partial<Duel> = {}): Duel {
  return {
    id: crypto.randomUUID(),
    state: 'open',
    player1: '0x1111111111111111111111111111111111111111',
    player2: null,
    prizePool: 1_000_000n,   // 1 USDC en unidades mínimas
    createdAt: Date.now(),
    ...overrides,
  }
}

// Uso: solo declarar lo que importa al test
const duel = createDuelFixture({ state: 'matched', prizePool: 2_000_000n })
```

### Builder para estados encadenados

```typescript
// Para duelos con N transiciones de estado:
const resolvedDuel = new DuelBuilder()
  .created()    // state = 'open'
  .matched()    // state = 'matched', player2 asignado
  .resolved()   // state = 'resolved', winner asignado
  .build()
```

### Principios

- Mínimo necesario: solo los campos relevantes al test con override
- Defaults realistas pero sintéticos (sin PII ni datos de producción)
- Una factory por entidad de dominio en `tests/factories/`

## 8b. Vitest Fixtures (`test.extend`)

Alternativa superior a `beforeEach`/`afterEach` para recursos con ciclo de vida (conexiones, servidores, WS). El fixture solo se inicializa si el test lo usa (lazy).

```typescript
// tests/fixtures/duel.fixture.ts
export const test = base.extend<{ wsServer: WsTestServer; duel: Duel }>({
  wsServer: async ({}, use) => {
    const server = await createWsServer()
    await use(server)          // test se ejecuta aquí
    await server.close()       // teardown automático
  },
  duel: async ({ wsServer }, use) => {   // fixtures pueden depender entre sí (lazy)
    await use(await wsServer.createDuel())
  },
})

test('worker envía duel.resolved al cerrar partida', async ({ wsServer, duel }) => {
  expect((await wsServer.nextMessage()).type).toBe('duel.resolved')
})
```

> Para tests del worker ver `vitest-worker-testing` (real WS instances + ws-test-harness PR-A/B/C).

## 8c. Tiempo determinista (`vi.useFakeTimers`)

Esencial para heartbeat (30 s), VRF timeout, y cualquier lógica basada en `Date.now()` o `setTimeout`.

```typescript
describe('heartbeat disconnect', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-01-01T00:00:00Z')) })
  afterEach(() => vi.useRealTimers())

  it('desconecta al cliente si no responde en 30s', async () => {
    // Arrange
    const client = createMockClient()
    startHeartbeat(client)
    // Act — avanzar el reloj sin esperar realmente 30 s
    await vi.advanceTimersByTimeAsync(31_000)
    // Assert
    expect(client.isConnected()).toBe(false)
  })
})
```

**Regla**: `beforeEach → vi.useFakeTimers()` + `afterEach → vi.useRealTimers()`. No mezclar timers reales y falsos en el mismo suite.


### Vitest 5.1.0 — Nuevas features (pin: `^5.0.1` → NO activas aún)

Estas features NO están disponibles en el pin actual (`5.0.1`). Se listan para cuando se haga bump a `^5.1.0`.

| Feature | Uso en CryptoDuels | Fuente |
|---------|-------------------|--------|
| `--last-failed` | `vitest run --last-failed` — re-ejecutar solo tests fallidos del run anterior (debug flaky en CI) | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| `--since-last-run` | `vitest run --since-last-run` — ejecutar solo tests afectados desde última run (vitest-diff-files) | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| `vi.waitFor` con `message` | `vi.waitFor(() => ..., { message: 'custom error' })` — mejores mensajes de failure en assertions asíncronas | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| Fake timers `node:timers`/`node:timers/promise` | Mock de timers nativos de Node, no solo `setTimeout`/`setInterval` del navegador | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |

**Prioridad de bump**: `--last-failed` y `--since-last-run` son útiles para CI de CryptoDuels (worker grande, suites largas). `vi.waitFor(message)` mejora DX en assertions asíncronas del worker. Fake timers ampliado: útil para tests de WS heartbeat con `node:timers`.

### Playwright 1.65 — Breaking changes (pin: `1.63.0` → NO activas aún)

> **CRÍTICO**: Playwright 1.65 tiene 7 breaking changes que afectan tests E2E de CryptoDuels. No hacer bump sin migrar. Fuentes: [v1.65.0](https://github.com/microsoft/playwright/releases).

| Breaking Change | Impacto CryptoDuels | Acción requerida |
|-----------------|-------------------|------------------|
| `inert` attribute → uses `aria-disabled`/`hidden` | `getByRole` matchers con `inert` cambian comportamiento | Verificar tests con `inert` en elementos interactivos |
| RFC 6265 cookie semantics | Cookies `SameSite=None` ya no requieren `Secure`; cookies sin `Secure` no se envían en HTTPS | Verificar tests de autenticación SIWE/sesiones |
| Aria snapshots format change | `toMatchAriaSnapshot()` cambia formato esperado | Actualizar snapshots de componentes con aria tree |
| `test.skip()` / `test.fail()` sin function | `test.skip('reason', () => {...})` ya no compilable | Cambiar a `test.skip('reason')` o `test.skip()` |
| `failures` reporter | Nuevo reporter para resultados fallidos | Opcional: agregar a config de CI |
| `-exclusive-` lock | Playwright bloquea ejecución exclusiva de tests | Verificar workflows con `test.only` |
| Otros (VHS, snapshot, etc.) | Mejoras menores en visual testing | Revisar release notes si se hace bump |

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
| Archivo de test > 400 LoC | Dividir por comportamiento o extraer factories/fixtures compartidas |
| Estado mutable compartido entre tests (variable `let` en `describe` sin reset) | Inicializar en `beforeEach` o usar Vitest fixtures (`test.extend`) que garantizan aislamiento |
| `setTimeout(() => ..., 30_000)` real en tests | `vi.useFakeTimers()` + `vi.advanceTimersByTimeAsync(30_000)` — orden de magnitud más rápido y determinista |
| `vi.mock()` factory con campos inventados | `vi.mock()` bypasses TS: el test pasa pero valida datos falsos. Verificar campos contra la interfaz real antes de mockear |
| Reimplementar lógica de producción en `vi.fn()` | Usar `vi.fn()` simple + assertar argumentos; testear la función real en su propio test unitario |
| `vi.restoreAllMocks()` asume restaura `vi.fn()` | En Vitest v5, `clearMocks` es `true` por defecto. Si necesitas mocks acumulados, usa `clearMocks: false` |
| Then steps de Cucumber que mutan estado | Given/When configuran el estado; Then solo aserta. Un `Then` que hace `s.txConfirmed = true` convierte el test en tautología — pasa porque el propio paso crea el resultado. Si el escenario mezcla ramas excluyentes (reject/allow, fail/confirm), dividir en escenarios separados con Given/When de configuración |

> **Recuerda:** los tests son documentación. Si alguien no entiende qué hace el código leyendo los tests, reescríbelos.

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

**Para CryptoDuels (monorepo + 1 consumer + 1 provider) → schema-first con Zod compartido es suficiente.** Pact sería over-engineering (requiere broker + can-i-deploy, justificado solo en repos separados con múltiples consumers).

> **Cross-references:** `data-validation-patterns` (Zod schemas), `message-protocol-design` (envelope WS), `ws-protocol` (worker), `websocket-client-react` (frontend).

## Material de referencia

> Nuevas secciones en 2.6.6/5.1.0/1.65 update (2026-11-10): 14b. Biome 2.6.x test rules (stable), 14f. Playwright 1.65 breaking changes.

El contenido de profundidad de este documento vive en [`references/12-mutation-testing-property-based-testi.md`](references/12-mutation-testing-property-based-testi.md): 12. Mutation Testing & Property-Based Testing, 13. AI-assisted test generation (con caveats), 14b. Biome Testing Lint (pin: `@biomejs/biome@^2.5.14`), 14c. Tailwind 4.3.x — Updates & Deprecations, 14d. jsdom 30 — Node.js Version Breaking Change, 14e. Mutation Testing Trends (2026), 15. Resources, Cross-References por capa.

Vitest config en [`references/vitest-v5-config.md`](references/vitest-v5-config.md): 12. Breaking Changes v4→v5, 13. Multi-project setup, 14. V5 stable features (vi.when, --repeats, clearMocks default), 15. Resources.
