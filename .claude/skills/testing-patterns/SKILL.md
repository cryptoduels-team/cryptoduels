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

> Verificado: 2026-05-30 (DEEP patch — aroundEach/aroundAll v4.1, co-location + test tags org 2026, coverage V8 vs Istanbul, AI agent reporter)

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
   /----\     E2E (Few)
  /------\    Integration (Most) ⭐  Components + API + state
 /--------\   Unit (Some)           Pure functions, transformers
/----------\  Static                Linter + tipos (TS, Biome)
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

> **Alias BDD — Given / When / Then**: misma estructura, vocabulario orientado a comportamiento. `Given` = precondición, `When` = acción, `Then` = expectativa. Útil para nombrar `describe`/`test` en estilo BDD: `describe('Given the duel is open') > test('When player2 joins, Then state becomes matched')`. Intercambiable con AAA; elige uno por codebase.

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
| `vi.hoisted` | Variables hoistadas para compartir estado con `vi.mock` factory — ver [`references/vitest-4-advanced-mocks.md`](references/vitest-4-advanced-mocks.md) |

## 6b. Container DI Testing

Patrón para servicios con múltiples dependencias (ports/adapters): reemplazar bindings reales con test doubles por test y restaurar en teardown.

→ Patrón completo (Container Swap, anti-patterns, ejemplos) en [`references/container-di-testing.md`](references/container-di-testing.md).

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

### Co-location vs centralizado (2026)

| Estilo | Cuándo | Pros |
|--------|--------|------|
| Co-located (`Button.test.tsx` junto a `Button.tsx`) | Componentes, módulos con dueño claro | Descubrimiento inmediato, imports más cortos |
| Centralizado (`tests/`) | Worker, contratos, suites E2E | Separación clara, CI paths simples |

**CryptoDuels**: co-location en `apps/web/` (componentes + hooks), centralizado en `apps/worker/` y `contracts/`.

### Metadata de tests (tags)

Taggear cada test con `{ tags: [...] }` permite filtrar en CI y quarantine selectivo:

```typescript
test('balance no cambia si tx falla', { tags: ['wallet', 'integration'] }, async () => { ... })
// Filtrar: vitest --reporter=verbose --tags-filter="wallet"
// Quarantine flaky en CI: --tags-filter="!flaky"
```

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

## 8b. Vitest Fixtures (`test.extend`) y `aroundEach`/`aroundAll`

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

**`aroundEach`/`aroundAll` (v4.1)**: hooks que envuelven la ejecución en un contexto (DB transaction, tracing span, AsyncLocalStorage). Más robusto que `beforeEach`+`afterEach` porque el rollback está garantizado aunque el test lance. Ver patrones completos en [`references/vitest-4-advanced-mocks.md`](references/vitest-4-advanced-mocks.md) sec. 5.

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

## 8d. Flakiness controlada

| Técnica | Cuándo usar | Cómo |
|---------|-------------|------|
| `test.retry` (v4.1) | Tests con I/O externo, timing no determinista | `test('...', { retry: { count: 2, condition: e => e.message.includes('timeout') } }, fn)` — bandaje temporal, no política permanente |
| Tags + retry CI | Tests marcados explícitamente como frágiles | `{ tags: ['flaky'] }` en config con `retry: process.env.CI ? 3 : 0` — permite filtrarlos con `--tags-filter="!flaky"` |
| Seeds deterministas | Fallos aleatorios de fast-check difíciles de reproducir | Nota el seed del output → `test.prop([...], { seed: 4242 })(...)`; o `fc.configureGlobal({ seed })` global |
| `detectAsyncLeaks` (v4.1) | Timers/handles que escapan del test → flakiness intermitente | `test: { detectAsyncLeaks: true }` en config — activa `node:async_hooks` con source locations |

> **Regla**: `retry` es un parche mientras corriges la causa raíz. Un test consistentemente flaky es evidencia de un bug o de aislamiento deficiente.

## 9. Best Practices

| Practice | Why |
|----------|-----|
| One assert per test | Clear failure reason |
| Independent tests | No order dependency |
| Fast tests | Run frequently |
| Descriptive names | Self-documenting |
| Clean up after each | Avoid side effects |
| Test behavior, not impl | Survives refactors |

### Coverage: V8 vs Istanbul

| Provider | Velocidad | Precisión TS | Cuándo usar |
|----------|-----------|--------------|-------------|
| `v8` | Más rápido (built-in Node) | Engine-level, menos preciso en sourcemaps TS | CI rápido, proyectos JS puro |
| `istanbul` | Más lento | Instrumenta el source, más preciso con TS | Proyectos TS donde importa la exactitud |

**CryptoDuels**: `istanbul` en `apps/web/` y `apps/worker/` (TypeScript). `v8` en scripts utilitarios JS puros.

> Cobertura sin mutation testing es una métrica de vanidad. Ver `test-driven-development` para mutation testing con Stryker/fast-check.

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

## 12. AI-assisted test generation (con caveats)

LLM como **acelerador del primer draft**, NUNCA como autor final. Sirve para boilerplate de factories, enumerar edge cases en pure functions, y convertir tests entre frameworks. NO confiar para: mocks de módulos completos (`vi.mock` inventa shapes), lógica de negocio compleja (invariantes de USDC/VRF/mutex), tests de seguridad, o snapshots auto-generados (captura el bug, no el comportamiento).

> **2026:** estudios reportan 70-95% de fracaso al escalar AI-testing a producción por flakiness y false positives. Trata cada test generado como código de un junior — necesita review.

## 13. Vitest V4 Config (pin: `vitest@^4.1.0`)

Vitest v4 introduce cambios disruptivos: multi-project architecture (`projects[]` reemplaza `defineWorkspace`), `maxWorkers` unificado, mock behavior changes en `vi.restoreAllMocks()`, Browser Mode estable y `expect.schemaMatching` para matching con Zod.

**Cuando importa la version del runner**: configurando un proyecto nuevo, migrando v3 → v4, debugging mocks que "ya no se restauran", o usando Browser Mode.

→ Detalle completo en [`references/vitest-v4-config.md`](references/vitest-v4-config.md): breaking changes, mock behavior changes, multi-environment setup, V4/V4.1 features.

→ Mocks avanzados (vi.hoisted, vi.mock factory, test.concurrent, **aroundEach/aroundAll**): [`references/vitest-4-advanced-mocks.md`](references/vitest-4-advanced-mocks.md).

→ Container DI swap pattern (vi.mock vs DI, anti-patterns): [`references/container-di-testing.md`](references/container-di-testing.md).

→ Para patrones especificos del worker (pool:forks, viem mocking, ioredis-mock), ver skill `vitest-worker-testing`. Para tests React, skill `react-component-testing`.

## 14. Resources

- [Vitest Docs](https://vitest.dev) + [`references/vitest-v4-config.md`](references/vitest-v4-config.md) para breaking changes V4/V4.1
- [Vitest Test Context / `test.extend`](https://vitest.dev/guide/test-context)
- [Vitest Mocking Modules](https://vitest.dev/guide/mocking/modules) — `vi.hoisted`, `importOriginal`
- [Vitest Parallelism](https://vitest.dev/guide/parallelism) — `test.concurrent` constraints
- [Playwright Docs](https://playwright.dev) — ver skill `e2e-testing-patterns` y `playwright-best-practices`

## Cross-References por capa

| Skill | Capa | Relacion | Cuando leer |
|-------|------|----------|-------------|
| `vitest-worker-testing` | Worker | Real WS instances + ws-test-harness PR-A/B/C, `--pool=forks` | Tests de integración del worker (Q2) |
| `solidity-testing` | Contratos | Hardhat 3 + node:assert/strict, loadFixture, coverage | Tests Solidity (Q2) |
| `contract-invariant-testing` | Contratos | Invariant testing, property-based para el vault | Verificar `sum(balances)+sum(escrows)==USDC.balanceOf` |
| `react-component-testing` | Frontend | RTL React 19, userEvent, render Server Components | Tests de componentes (Q2) |
| `e2e-testing-patterns` | E2E | Flujos completos connect→deposit→duel→withdraw en Saigon | Tests E2E (Q2) |
| `playwright-best-practices` | E2E | Config, fixtures Playwright, parallelism, traces | Setup E2E (Q2) |
| `test-driven-development` | Proceso | Ciclo red-green-refactor, Iron Law, property-based fast-check 4.7.0, mutation testing | TDD y propiedades (Q2) |
| `verification-before-completion` | Proceso | Tests != runtime. Checklist pre-merge con Saigon | Antes de mergear cualquier cambio |
| `data-validation-patterns` | Shared | Validacion de inputs USDC, BigInt, direcciones Ronin | Tests de validacion de datos |
| `concurrency-patterns` | Worker | Tests de race conditions, mutex, nonce queue | Tests del worker concurrente |
| `dependency-injection-node` | Worker/Web | Container swap en tests de servicios | Inyeccion de dependencias para testeo |
