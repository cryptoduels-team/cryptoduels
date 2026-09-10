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

> Verificado: 2026-09-08 (refresh — Vitest 4.1.11 patch, Biome 2.5.12 latest, fast-check 4.9.0, Stryker 10.0.0, Playwright 1.62.1, jsdom 30)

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

## 12. Mutation Testing & Property-Based Testing

### Mutation Testing (Stryker)

Mide la calidad de tests midiendo si detectan mutaciones del codigo introducidas artificialmente. A diferencia de code coverage (que mide lineas ejecutadas), mutation testing mide si los tests detectan cambios logicos reales.

**Por que importa**: High coverage sin mutation testing genera false confidence. Un test con `expect(value).toBe(42)` no distingue entre `value === 42` y `value >= 42 && value <= 42` — ambos cubren la misma linea pero detectan mutaciones distintas.

**Cuantos test necesitas**: ≥75% mutation score en logica financiera (Vault, GameResolver). ≥60% en logica de worker (matchmaking, saga). Resto del codebase ≥50% es aceptable.

```bash
# Worker — mutation testing sobre logica critica
cd apps/worker
npx stryker run

# Shared — mutation testing sobre validacion de datos
cd packages/shared
npx stryker run
```

**Configuracion tipica** (`stryker.config.ts`):

```jsonc
{
  "mutator": {
    "plugins": ["@stryker-mutator/vitest-runner"],
    "excludedMutations": ["string", "blockExternalCalls"] // ruido bajo
  },
  "testRunner": {
    "name": "vitest-runner",
    "discoverFiles": false,       // no descubrir tests automaticamente (conflicto con vitest projects)
    "configure": {
      "sequenceconcurrent": true, // runner de tests puede correr en paralelo
      "testIgnorePatterns": ["**/*.e2e.test.ts"] // saltar E2E (lentos, flaky)
    }
  },
  "coverageAnalysis": "perTest",  // medir cobertura por test, no global
  "reporters": ["progress", "clear-text"],
  "thresholds": {
    "high": 75,   // Vault/GameResolver — bloquea merge si < 75%
    "low": 50,     // resto del codebase
    "total": 60    // codebase entero minimo
  }
}
```

**ReglasCryptoDuels**:
- Bug fix sin failing test primero → REJECT (regla GGA)
- Mutation score < 75% en Vault/GameResolver → bloquea merge (regla GGA)
- `it.only` / `test.only` en commits → BLOCKER (regla GGA)
- `test.skip` / `describe.skip` → BLOCKER salvo formato permitido (regla GGA)
- Archivo de test ≤ 800 lineas (regla GGA)

> **Caveat**: mutation testing es costoso (3-10x slowdown). Ejecutar en CI solo en paths criticos no full-repo cada PR. Full mutation analysis cada 2-4 sprintes como gate de calidad. **2026**: usar `--git diff` para diff-scoped mutation testing — solo mutar archivos cambiados, reduciendo tiempo de 10-30min a 1-3min. Ver seccion 14d.

### CRITICAL — Stryker 10.0.0 BREAKING (2026-08-14)

Stryker 10.0.0 introduce cambios que impactan a CryptoDuels:

| Cambio (v10) | Impacto CryptoDuels | Action |
|--------|---------------------|--------|
| **[BREAKING] Node.js 20 drop** — requiere Node.js 22+ | CryptoDuels ya usa Node 22+ --> **sin impacto** | Verificar CI: `node --version` >= 22 |
| **[BREAKING] Babel major bump to v8** | Stryker usa Babel internamente --> **sin impacto** para `vitest-runner` | Ningun cambio |
| NEW `empty-expression-mutator` | Nueva mutacion `x;` --> `void 0` | Opcional: agregar a `excludedMutations` |
| NEW `mutant filtering` | Campo `testPatterns` para filtrar mutantes | Opcional: usar en suites grandes |
| NEW TypeScript@7 experimental | No aplica (CryptoDuels usa TS 5.x) | Ignorar |
| NEW `--testFiles` option | Limita a que archivos de test ejecutar mutantes | Util para diff-scoped mutation |
| NEW `--concurrency` percentage | Concurrency basada en % de CPU | Util para CI con recursos limitados |
| vitest-runner: fix ruido warnings (PR #6098) | Mejora DX | Sin accion |

```bash
pnpm up @stryker-mutator/core@^10.0.0 @stryker-mutator/vitest-runner@^10.0.0
node --version  # >= v22.x.x
npx stryker run --testFiles "src/**/*.test.ts"
```

> **Fuentes**: [Stryker 10.0.0](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.0.0) -- Node 20 drop #6002, Babel v8 #6104, empty-expression-mutator #6012, mutant filtering #6010, --testFiles #5713, vitest noise fix #6098.

### Property-Based Testing (fast-check)

Genera automaticamente miles de inputs aleatorios para verificar propiedades invariantes. Revela ~35% mas defects conductuales que code coverage solo (fuente: gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/).

> **Cita verificada**: PBT detecta defects que tests example-based no cubren porque genera inputs en espacios de busqueda que humanos no consideran (boundary cases, edge inputs de BigInt).

**Integracion con Biome (2026-09)**: Biome 2.5.12 corrige `noMisplacedAssertion` para `@fast-check/vitest` — `test.prop(...)(...)` ahora se trata con el mismo layout que `test.each`/`test.for` (PR #11492). Sin esta correccion, Biome marcaba `test.prop()` como misplaced assertion. CryptoDuels usa `^2.5.10` (pin del proyecto), que incluye este fix en versiones >= 2.5.12.

> **Fuente**: [Biome 2.5.12](https://github.com/biomejs/biome/releases/tag/@biomejs/biome@2.5.12)

**Cuando usar PBT**:

| Contexto | Propiedad a verificar | Tool |
|----------|----------------------|------|
| Formatters / transformers | `f(g(x)) === x` (idempotencia) | `fc.property(fc.integer(), fc.property(...))` |
| Bus logic / validation | `isValid(input) → !hasErrors(input)` | `fc.assert(fc.property(...))` |
| USDC / precision math | `parseUnits(formatUnits(x)) === x` (6 decimals) | `fc.bigInt(0n, MAX_UINT256)` |
| Matchmaking / state | `transition(s, event) → invariant holds` | `fc.property(fc.stateful(...))` |
| Fee distribution | `sum(fees) === total - prize` | Generar amounts y verificar exactitud |

**Ejemplo: invariant de precision USDC**:

```typescript
import fc from 'fast-check'
import { parseUnits, formatUnits } from 'viem'

describe('USDC precision roundtrip', () => {
  it('parseUnits(formatUnits(x)) === x for 6 decimals', () => {
    fc.assert(
      fc.property(fc.bigInt(0n, 100_000_000_000_000n), (raw) => {
        const formatted = formatUnits(raw, 6)
        const reparsed = parseUnits(formatted, 6)
        expect(reparsed).toBe(raw)
      })
    )
  })
})
```

## 13. AI-assisted test generation (con caveats)

LLM como **acelerador del primer draft**, NUNCA como autor final. Sirve para boilerplate de factories, enumerar edge cases en pure functions, y convertir tests entre frameworks. NO confiar para: mocks de módulos completos (`vi.mock` inventa shapes), lógica de negocio compleja (invariantes de USDC/VRF/mutex), tests de seguridad, o snapshots auto-generados (captura el bug, no el comportamiento).

> **2026:** estudios reportan 70-95% de fracaso al escalar AI-testing a producción por flakiness y false positives (fuente: Imperialis — [imperialis.tech/post/why-ai-assisted-testing-fails](https://imperialis.tech/)). Trata cada test generado como código de un junior — necesita review.

### AI code mutation gate (obligatorio 2026)

> **2026 rule**: mutation testing threshold para AI-generated code: **>80%** mutation score obligatorio. AI genera código que pasa tests pero carece de alineación con la intención — mutation testing rompe esa ilusión cambiando lógica mientras tests siguen pasando, exponiendo hallucinations que coverage solo no detecta. Fuente: [imperialis.tech](https://imperialis.tech/)

**Procedimiento cuando AI escribe una feature:**
1. AI escribe implementación + tests (draft)
2. Humano ejecuta mutation testing: `npx stryker run`
3. **SI mutation score < 80% → REJECT**, AI code rewrite obligatorio
4. **SI mutation score ≥ 80% → aceptado** (con review humano)

### PBT como verificación de código AI

Si un test example-based no revela bugs en código AI, pero una propiedad lo hace → el AI no entendió el requisito real. La propiedad ES la especificación. Fuente: [youngju.dev/blog/property-based-testing-practical](https://youngju.dev/blog/property-based-testing-practical)

### Test pyramid 2026 — 2 capas nuevas

La pirámide clásica ahora tiene 2 capas adicionales (2026):

| Capa | Qué | Cuándo | Herramienta |
|------|-----|--------|-------------|
| **Contract testing** | Fronteras entre servicios | Pre-deploy | Zod schemas compartidos |
| **Mutation testing** | Calidad de tests | Nightly CI | Stryker 10.0+ |

Esto eleva la pirámide de 3 a 5 capas. Fuente: [fwctecnologia.com/blog/test-driven-development-tdd-guide-2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026)

## 14b. Biome Testing Lint (pin: `@biomejs/biome@^2.5.10`)

Biome es el linter/formatter de uso general para CryptoDuels, pero tiene reglas nursery relevantes para testing.

### Reglas nursery para tests (2026)

| Regla | Detecta | Impacto |
|-------|---------|---------|
| `noTailwindArbitraryValue` | Clases arbitrarias (`bg-[#ff0000]`) en tests | CryptoDuels: CERO hex literals en tests |
| `noUnusedImports` | Imports no usados en tests | Evita ruido en CI |
| `useSortedClasses` | Clases Tailwind desordenadas | Snapshots frágiles |
| `noConsoleLog` | `console.log` residual | Regla GGA: solo structured logging JSON |
| **`useNamedLayer` (NEW v2.5.9)** | Capas CSS anónimas `@layer { }` | Obliga nombrar capas para predictibilidad |
| **`useTailwindShorthandClasses` (NEW v2.5.9)** | `w-4 h-4` → sugiere `size-4` | Concisión en tests de componentes |
| **`noUnsafeTypeAssertion` (NEW v2.5.9)** | Type assertions `as Type` inseguras | Tests con `as unknown as` son anti-pattern |
| **`useExpect` (NEW v2.5.8)** | Reconoce `expect.element()` en Vitest Browser Mode | Mejora detección de assertions |
| **`noMisplacedAssertion` (FIX v2.5.12)** | `test.prop(...)(...)` de `@fast-check/vitest` — trata como `test.each`/`test.for` (PR #11492) | PBT con fast-check: Biome ya no marca `test.prop()` como assertion misplaced |

### Configuracion Biome para tests

```jsonc
{
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "nursery": {
        "noTailwindArbitraryValue": "error",  // CryptoDuels: cero hex en tests
        "noUnusedImports": "error",
        "useSortedClasses": "warn"            // snapshots deterministic
      }
    }
  },
  "files": { "includes": ["**/*.ts", "**/*.tsx", "**/tests/**/*", "{vitest,biome,playwright}.config.*"] }
}
```

### Integracion con CI

```bash
# Lint + format en un solo paso — rápido (< 1s para codebase mediano)
npx @biomejs/biome check --write .

# Solo verificar (CI check-only)
npx @biomejs/biome check . --diagnostic-level=warn
```

**Regla GGA para tests**: Biome `check` pasa OBLIGATORIAMENTE antes de cada commit de tests. Un test que no pasa Biome es un test que no se puede mergeear — sin excepciones. Esto es mas estricto que el codigo de produccion porque los tests son la documentacion ejecutable.

> **2026 trend**: Biome 2.5+ tiene velocidad ~10x superior a ESLint+Prettier combinados, y es un solo binario. Para monorepo CryptoDuels, ejecutar Biome en el workspace root con `files.includes` apropiado es sufficiente — no necesita config por sub-package. **Fuentes**: [Biome 2.5.12](https://github.com/biomejs/biome/releases/tag/@biomejs/biome@2.5.12) — `noMisplacedAssertion` fix para `@fast-check/vitest` `test.prop()` #11492, `noFloatingPromises` cyclic modules fix #11555, formatter `declare` order fix #11518, nursery `useFlatMathMinMax` #11508, nursery `noThisOutsideOfClass` #11585. [Biome 2.5.10](https://github.com/biomejs/biome/releases/tag/%40biomejs%2Fbiome%402.5.10) — test lint perf improvement #11441, LSP memory leak fix #11409 (patch). [Biome 2.5.9](https://github.com/biomejs/biome/releases/tag/@biomejs/biome@2.5.9) — `useNamedLayer` #11377, `useTailwindShorthandClasses` #10312, `noUnsafeTypeAssertion` #11221, `useExpect` Browser Mode #11333, CSS parser recovery #11321, Tailwind container variants #11343, `compilerOptions.paths` resolution #11367.

## 14c. Tailwind 4.3.x — Updates & Deprecations

| Version | Feature/Change | Impacto para tests |
|---------|---------------|-------------------|
| **4.3.0** | `@container-size` utility | Tests de componentes dependientes de size |
| **4.3.0** | `scrollbar-*`, `scrollbar-gutter-*`, `zoom-*`, `tab-*` | Nuevas clases para tests de componentes |
| **4.3.0** | `@variant` stacked/compound (`@variant hover:focus {}`) | Tests de combinaciones de estados |
| **4.3.0** | Deprecacion de `start-*` / `end-*` --> `inset-s-*` / `inset-e-*` | Actualizar tests si usan start/end |
| **4.3.1** | `--silent` CLI, `@apply` con CSS mixins | Mejora DX en CI |
| **4.3.2** | `auto-rows-*`, `auto-cols-*` bare values | Tests de grid layouts |
| **4.3.3** | Hex colors case-insensitive: `bg-[#fff]`/`bg-[#FFF]` --> `bg-white` | Canonical en tests |

> **Fuentes**: [Tailwind 4.3.0](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.0), [4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1), [4.3.2](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.2), [4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).

## 14d. jsdom 30 — Node.js Version Breaking Change

jsdom 30.0.1 (latest) rompe compatibilidad con Node.js < 22.22.2. Esto afecta a todos los tests que usan `jsdom` como environment de Vitest (frontend/components).

**Impacto en CryptoDuels**:

| Escenario | Afectado | Action |
|-----------|----------|--------|
| `apps/web` tests con jsdom env | YES — React Testing Library render | Asegurar Node >= 22.22.2 |
| `apps/worker` tests (Node env) | NO — usa Node, no jsdom | Ningun cambio |
| `packages/shared` tests | NO — sin DOM | Ningun cambio |

**Verificacion rapida**:

```bash
# Check Node version antes de correr tests
node --version  # Debe ser >= v22.22.2 para jsdom 30

# Si el CI usa Node menos reciente, actualizar .nvmrc / engine restrictios
# package.json: "engines": { "node": ">=22.22.2" }

# Alternativa: congelar jsdom en v24 (soporta Node 18+) si no se puede migrar Node
# npm i jsdom@24 — pero se pierden fixes de seguridad y features nuevas
```

**Recomendacion**: migrar el workspace completo a Node 22+ (o el LTS mas reciente que soporte jsdom 30). jsdom 30 tiene mejoras de accuracy en DOM parsing y soporte CSS completo que valen la migracion.

> **Fuente**: [jsdom v30.0.1 release](https://github.com/jsdom/jsdom/releases/tag/v30.0.1) ("Node >= 22.22.2 required").

## 14e. Mutation Testing Trends (2026)

Mutation testing ya no es solo para equipos grandes — 2026 trends relevantes para CryptoDuels:

### Diff-scoped mutation testing (Stryker)

En lugar de mutar TODO el codebase, Stryker 10+ soporta mutar solo los archivos cambiados en un PR. Esto reduce el tiempo de 10-30 min a 1-3 min.

```bash
# Diff-scoped: solo la diff actual — ideal para CI de cada PR
cd apps/worker
npx stryker run --git diff "origin/main"
```

### Mutation score jako feature flag

Estrategia 2026: habilitar mutation testing como feature flag. Se activa progresivamente por modulo, no todo junto:

| Fase | Modulos | Mutation score target |
|------|---------|----------------------|
| 1 (mes 1-2) | Vault, GameResolver, fee calc | ≥ 75% |
| 2 (mes 3-4) | Matchmaking, saga, SIWE auth | ≥ 60% |
| 3 (mes 5-6) | Resto del codebase | ≥ 50% |

### Integration con CI flow

```yaml
# .github/workflows/mutation-testing.yml (pseudocode)
jobs:
  mutation-diff:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0  # necesario para git diff
      - name: Run stryker on changed files only
        working-directory: apps/worker
        run: npx stryker run --git diff "${{ github.base_ref }}"
```

**Fuente**: [Stryker 10.0.0 diff-scoped](https://github.com/stryker-mutator/stryker-js/pull/5713), [fingerprint detection](https://github.com/stryker-mutator/stryker-js/issues/5947).

### CRITICAL — Vitest 5.0 BREAKING CHANGES (RC2, 2026-08-17)

| Breaking | Impacto CryptoDuels | Action |
|----------|---------------------|--------|
| **Async assertions must be awaited** | `expect(promise).resolves.toHaveProperty(...)` sin await --> FAIL | Agregar `await` a assertions async |
| **`clearMocks: true` por defecto** | Suites con mocks acumulados fallan | `clearMocks: false` en vitest.config.ts si se necesita |
| **Inline projects extend root config** | `projects[]` hereda configuracion raiz automaticamente | Verificar proyectos inline no hereden config no deseada |
| **Reporters output to `.vitest` dir** | JSON/JUnit reports van a `.vitest/` | Actualizar paths en CI si se consumen reportes |
| **`toHaveTextContent` strict** | Comportamiento cambia a estricto | Usar `toMatchTextContent` si se necesita flexibilidad |
| **Temporal support** | `vi.useFakeTimers()` mockea `Temporal.now` | Verificar tests que usan Temporal |
| **`--repeats` CLI** | Repetir tests N veces para debug de flaky tests | `vitest run --repeats 3` para debugging |
| **`vi.when()`** | Mock condicional | Reemplaza cadenas de `mockReturnValue` |
| **`@vitest/runner` inlined** | Se elimina paquete separado, se integra en core | Actualizar imports si se usa `@vitest/runner` directamente |
| **`expect.schemaMatching`** | Matching con Zod en assertions | Util para contract testing con Zod |

```bash
pnpm up vitest@^5.0.0-rc.2
# Vitest.config.ts: clearMocks: false si necesitas mocks acumulados
```

> **Fuentes**: [Vitest 5.0-rc.2](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0-rc.2), `vi.when()` PR #10174, Temporal PR #10654, `--repeats` PR #10504, `toHaveTextContent` strict PR #10473, `@vitest/runner` inlined PR #10613, `clearMocks` default PR #10511.

Para patrones especificos del worker (pool:forks, viem mocking, ioredis-mock), ver skill `vitest-worker-testing`. Para tests React, skill `react-component-testing`.

## 15. Resources

- [Vitest Docs](https://vitest.dev) + sec. 14 para breaking changes V5
- [Vitest Test Context / `test.extend`](https://vitest.dev/guide/test-context)
- [Stryker Mutation Testing](https://stryker-mutator.io) — docs para vitest-runner, config, mutation score thresholds, diff-scoped (v10.0.0)
- [fast-check](https://github.com/dubzzz/fast-check) — property-based testing, stateful testing, generators, vitest adapter (v4.9.0)
- [Playwright Docs](https://playwright.dev) — ver skill `e2e-testing-patterns` y `playwright-best-practices` (v1.62.1: component testing stories, AbortSignal, WebP screenshots, isolated retries)
- [Biome Docs](https://biomejs.dev) — linter/formatter, nursery rules, JS/TS speed (~10x ESLint+Prettier) (v2.5.12 latest, project pin ^2.5.10)
- [jsdom](https://github.com/jsdom/jsdom) — DOM environment para Vitest (v30.0.1: Node >= 22.22.2 required)
- [Imperialis — AI testing failures](https://imperialis.tech/) — 2026 studies on AI-assisted testing 70-95% failure rate at scale
- [fwctecnologia — TDD guide 2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026) — 5-layer pyramid (contract + mutation)
- [gabogil — PBT benefits](https://gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/) — PBT detects ~35% more behavioral defects than coverage alone

## Cross-References por capa

| Skill | Capa | Relacion | Cuando leer |
|-------|------|----------|-------------|
| `vitest-worker-testing` | Worker | Real WS instances + ws-test-harness PR-A/B/C, `--pool=forks` | Tests de integración del worker (Q2) |
| `solidity-testing` | Contratos | Hardhat 3 + node:assert/strict, loadFixture, coverage | Tests Solidity (Q2) |
| `contract-invariant-testing` | Contratos | Invariant testing, property-based para el vault | Verificar `sum(balances)+sum(escrows)==USDC.balanceOf` |
| `react-component-testing` | Frontend | RTL React 19, userEvent, render Server Components | Tests de componentes (Q2) |
| `e2e-testing-patterns` | E2E | Flujos completos connect→deposit→duel→withdraw en Saigon | Tests E2E (Q2) |
| `playwright-best-practices` | E2E | Config, fixtures Playwright, parallelism, traces | Setup E2E (Q2) |
| `test-driven-development` | Proceso | Ciclo red-green-refactor, Iron Law, property-based fast-check 4.9.0, mutation testing Stryker 10.0+ | TDD y propiedades (Q3) |
| `verification-before-completion` | Proceso | Tests != runtime. Checklist pre-merge con Saigon | Antes de mergear cualquier cambio |
| `data-validation-patterns` | Shared | Validacion de inputs USDC, BigInt, direcciones Ronin | Tests de validacion de datos |
| `concurrency-patterns` | Worker | Tests de race conditions, mutex, nonce queue | Tests del worker concurrente |
| `dependency-injection-node` | Worker/Web | Container swap en tests de servicios | Inyeccion de dependencias para testeo |
| `tailwind-v4-shadcn` | Frontend | CSS vars, @theme inline, dark mode — afecta tests con snapshots de clases | Tests de componentes con Tailwind (Q2) |
