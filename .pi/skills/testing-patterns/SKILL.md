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
verified: 2026-11-24
---

> Verificado: 2026-11-24 contra `package.json` de raíz, `apps/web`, `apps/worker` y `pnpm-lock.yaml`
> (cada claim con fuente primaria; lo no confirmado se omitió, no se adivinó).
>
> | Dependencia | Pin en repo | Resuelto (lock) | Upstream latest | Fuente |
> |---|---|---|---|---|
> | `vitest` | `^5.1.0` (web, worker) | **5.1.0** | 5.1.1 | [npm](https://registry.npmjs.org/vitest/latest) |
> | `@vitest/coverage-v8` | `^5.1.0` | 5.1.0 | 5.1.0 | [npm](https://registry.npmjs.org/@vitest/coverage-v8) |
> | `@playwright/test` | `1.65.0` (web) | 1.65.0 | 1.65.1 | [v1.65.0](https://github.com/microsoft/playwright/releases/tag/v1.65.0) |
> | `jsdom` | `30.1.3` (web) | 30.1.3 | **31.0.1** | [v31.0.0](https://github.com/jsdom/jsdom/releases/tag/v31.0.0) |
> | `fast-check` | `^4.10.2` (web, worker) | 4.10.2 | 4.11.0 | [v4.11.0](https://github.com/dubzzz/fast-check/releases/tag/v4.11.0) |
> | `@stryker-mutator/core` + `vitest-runner` | `^10.1.1` (web, worker) | 10.1.1 | 10.1.1 | [v10.1.0](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.1.0) |
> | `@biomejs/biome` | `2.6.6` (raíz) | 2.6.6 | 2.6.8 | [2.6.8](https://github.com/biomejs/biome/releases) |
> | `@cucumber/cucumber` | `^13.3.0` (raíz) | 13.3.0 | — | [13.3.0](https://github.com/cucumber/cucumber-js/releases) |
>
> Lo que cambia respecto a la verificación 2026-11-17: upstream publicó **vitest 5.1.1** (patch; el lock
> resuelve 5.1.0, el rango `^5.1.0` lo cubre sin breaking) y **fast-check 4.11.0** (el lock resuelve
> 4.10.2; 4.11.0 prepara la migración a v5 y no trae feature relevante para este repo). Sin cambios en
> el código: solo el drift del §8f y dos notas de supply chain. Ver §8d, §8e y §8f.

# Testing Patterns

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible* — se sustituye el borde del sistema (socket, HTTP, EIP-1193, `fs`, reloj), nunca un módulo propio ni el storage.

- Un mock es una herramienta de frontera, **no una estrategia de testing**. El tier por defecto no es "unitario con mocks": sale de la tabla §4 de la guía.
- Prohibido: `vi.mock` de nuestro propio código, de Redis/`viem`/`wagmi`, del logger, y `ioredis-mock` (deprecado upstream).
- Prohibido el change detector: una aserción que rompe ante un refactor legal (`expect(spy).toHaveBeenCalled*` como única aserción). Se aserta el efecto observable.
- Un test por clase de equivalencia, cuerpo de 30-45 líneas, DAMP (datos inline) en vez de DRY.
- Gate: `pnpm test:hygiene` (ratchet contra `scripts/test-hygiene-baseline.json`).

### Frontera con las otras skills de testing

Esta skill es el **catálogo de patrones y la elección de tier**. Lo demás tiene dueño y aquí no se duplica:

| Skill | De quién es |
|---|---|
| `writing-tests` | La **técnica de escritura**: clases de equivalencia, filtro anti-slop, cómo romper el código a mano para verificar que el test puede fallar |
| `test-driven-development` | El **proceso** red-green-refactor y la disciplina de orden |
| `vitest-worker-testing` | La **mecánica del runner** en `apps/worker`: `pool:forks`, leaks async, harness de WS, fixtures de Redis |
| `solidity-testing` / `contract-invariant-testing` / `foundry-fuzz-testing` | El tier **contract**: Hardhat, invariantes, fuzz |
| `playwright-best-practices` / `qa-visual` | El tier **E2E**: POM, flakiness, visual regression |
| `bdd-gherkin` | El tier **BDD**: features y step definitions |

Regla de desempate: si la pregunta es *qué* test escribir y en qué nivel → esta skill; si es *cómo redactarlo* → `writing-tests`.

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

**CryptoDuels** no elige el modelo: elige el **tier**, y el tier lo decide la forma del código
(`docs/testing/TESTING-GUIDELINES.md` §4, regla T6 — la matriz es normativa; esto es el resumen operativo):

| Lo que cambias | Tier | Infra | Dónde vive |
|---|---|---|---|
| Lógica pura: parsers, seed→outcome, math USDC/BigInt, schemas Zod, guards de state machine | Unit (sin I/O, sin mocks) | ninguna | `packages/shared/src/**`, `apps/worker/src/**`, `apps/web/src/**/__tests__` |
| Lógica con estado propio (colas, matchmaking, locking) | Wire integration | Redis **real** (`*.wire.test.ts`) | `apps/worker/tests`, `pnpm --filter worker test:integration` |
| Decoding de protocolo, ABI, payloads WS, logs | Golden | fixtures pinneados | `apps/worker/tests/golden`, `pnpm --filter worker test:golden` |
| Feature que cruza worker + chain + cliente (duel, payout) | Integration | Redis real + anvil/Hardhat fork, operator fondeado | pendiente (Slice C de la guía) |
| Dinero, permisos, auth, idempotencia | Integration + invariante | lo anterior + Foundry invariants | `contracts/test`, `pnpm --filter contracts test` |
| UI React (render, form, estado) | Component | jsdom + provider tree real, wallet como EIP-1193 fake | `apps/web/**/__tests__` (Vitest + RTL) |
| Camino del dinero visible (deposit, approve, entry) | E2E | Playwright, stack real o Saigon | `apps/web/e2e`, `apps/web/e2e-integration` |
| Escenario de negocio legible por producto | BDD | Cucumber 13 sobre el harness del worker | `specs/features` + `specs/step-definitions` |
| Solidity | Contract test sobre EVM real | Hardhat network / Foundry, cero mocks de EVM | `contracts/test` |
| Carga, concurrencia, p99, backlog | Load/soak | k6 | `tests/load` |

Desempates (misma fuente): **dos tiers candidatos ⇒ el más alto**; la chain nunca se mockea; Playwright solo
donde el dinero o el auth es visible; el comportamiento que solo existe bajo concurrencia (Lua atómico,
serialización de nonce, fan-out pub/sub, tormenta de reconexiones) no lo puede probar ningún mock.

Trophy sigue siendo la heurística útil para *leer* `apps/web` (componentes + hooks + Wagmi son colaboraciones),
pero no sustituye la matriz: un test de componente que aserta una clase CSS es un change detector lento.

> Los modelos clásicos son **heuristicas**, no prescripciones. La matriz del repo sí es vinculante.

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


### 8d. Vitest 5.1.0 — features **activas** (pin `^5.1.0` en web y worker)

Resuelto **5.1.0** en el lockfile: lo que sigue ya corre en CI, no es "para cuando se haga bump".

| Feature | Uso en CryptoDuels | Fuente |
|---------|-------------------|--------|
| `--last-failed` | `vitest run --last-failed` — reejecuta solo lo que falló en el run anterior; barato para debug de flaky del worker | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| `--since-last-run` | Ejecuta solo los tests afectados desde el último run (estilo vitest-diff-files) — el loop corto mientras iteras en `apps/worker` | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| Fake timers para `node:timers` y `node:timers/promise` | El heartbeat del worker y los timeouts de VRF usan timers nativos de Node, no solo los del navegador: ahora son mockeables con `vi.useFakeTimers()` | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| Resultado por intento de retry/repeat | Base para inspeccionar qué intento falló en suites con `--repeats` (debug de flaky) | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| `vi.setSystemTime()` con `Temporal.Instant` / `Temporal.ZonedDateTime` | Fechas del dominio sin reinstanciar relojes a mano | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |
| Revisión interactiva de snapshots fallidos, `fsModuleCache` para coverage | DX local de snapshots; menos I/O en suites largas | [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) |

Config y breaking changes v4→v5 (incluido `clearMocks: true` por defecto): `references/vitest-v5-config.md`.

### 8e. Playwright 1.65 — cambios **activos** (pin `1.65.0` en `apps/web`)

Resuelto 1.65.0: los cambios de comportamiento de la 1.65 **ya aplican** a `apps/web/e2e` y
`apps/web/e2e-integration`. Solo se listan los verificados en las notas de release; lo demás que circula
por ahí no está confirmado y no entra aquí.

| Cambio | Qué es | Impacto CryptoDuels |
|---------|--------|---------------------|
| `test.skip()` / `test.fixme()` / `test.fail()` / `test.slow()` aceptan **solo una descripción** | La descripción se registra como anotación del test | **Breaking**: la forma `test.skip('motivo', () => {})` ya no es válida. En el repo se usan `test.slow()` y `test.skip(...)` de una sola línea — mantener esa forma |
| Reporter `failures` + opción `onlyFailures` (HTML/JSON/JUnit) | Imprime fallos y retries exitosos sin output de progreso | Útil para CI del money-path, donde el ruido de progreso esconde el fallo |
| Test lock `-exclusive-` (`test(..., { lock: '-exclusive-' }, ...)`) | Feature **opt-in**: un test corre solo cuando ningún otro está corriendo | No bloquea nada por defecto; sirve para el test que reinicia el stack |
| Runner bajo Bun (`bunx --bun playwright test`) | Bun transpila los TS; sin watch mode ni `--tsconfig` | Fuera de alcance: el repo usa pnpm + Node 24 |
| Nuevas APIs: `timeout`/`signal` en `cdpSession.send()`, `testRun.mode()`, `PLAYWRIGHT_TRANSFORM_CACHE_DIR` | Varios | Solo si aparece la necesidad |

> Corrección respecto a la versión anterior de esta skill: se afirmaban "7 breaking changes" (atributo `inert`,
> RFC 6265 en cookies, formato de aria snapshots, `-exclusive-` como bloqueo) que **no aparecen en las notas
> de release de 1.63–1.65** ([v1.65.0](https://github.com/microsoft/playwright/releases/tag/v1.65.0)). Se
> eliminaron: eran plausibles, no verificados. La única ruptura confirmada es la firma de
> `skip`/`fixme`/`fail`/`slow`.

### 8f. Drift conocido del toolchain de test

| Dependencia | Repo | Upstream | Qué implica |
|---|---|---|---|
| `vitest` | 5.1.0 (resuelto) | **5.1.1** | Patch sin breaking; el rango `^5.1.0` del repo lo cubre en el próximo `pnpm install` con resolución nueva. No hay feature nueva documentada en 5.1.1 que cambie patrones de esta skill ([npm](https://registry.npmjs.org/vitest/latest)) |
| `jsdom` | 30.1.3 | **31.0.1** | 31.0.0 es mayor con ruptura: CSS reescrito (cascade layers, nesting, `@scope`, `@property`) y valores computados pueden diferir; canvas pasa de `canvas` a `@napi-rs/canvas` (v1.0.13+); `JSDOM.fromURL()`/`fromFile()` pueden devolver documentos **parcialmente parseados** (esperar `DOMContentLoaded`/`load`). Engines: `^22.22.2 \|\| ^24.15.0 \|\| >=26`. No hacer bump sin pasar la suite de `apps/web` ([v31.0.0](https://github.com/jsdom/jsdom/releases/tag/v31.0.0)) |
| `@biomejs/biome` | 2.6.6 | 2.6.8 | Solo reglas **nursery** nuevas (`noBufferConstructor`, `noConfusingArraySplice`, `noDynamicRequire`, `noAsyncPromiseFinally`, `noDuplicateTypeConstituents`, entre otras): no activas por defecto, sin breaking ([2.6.8](https://github.com/biomejs/biome/releases)) |
| `@playwright/test` | 1.65.0 | 1.65.1 | Patch: fix de `useDefineForClassFields: false` con clases decoradas y de locations bajo Bun ([v1.65.1](https://github.com/microsoft/playwright/releases/tag/v1.65.1)) |
| `fast-check` | 4.10.2 (resuelto) | **4.11.0** | 4.11.0 prepara la migración a v5; sin breaking documentado en v4 para los patrones de property tests del repo. 4.10.0 introduce la **Plugin API** y deprecó el ciclo de vida por parámetros: `reporter`/`asyncReporter`, `timeout`, `onFinished`/`beforeRun`, `onPropertyFailure`/`afterFailure` → migrar a plugins (`beforeEach`, `afterEach`, `timeout`) ([v4.11.0](https://github.com/dubzzz/fast-check/releases/tag/v4.11.0), [v4.10.0](https://github.com/dubzzz/fast-check/releases/tag/v4.10.0)) |
| `@stryker-mutator/*` | 10.1.1 | 10.1.1 | Al día (latest 10.x). 10.1.0: el `vitest-runner` reporta fallos de recolección de mutantes en vez de contarlos como *survived* (antes inflaba el score) y deja de seleccionar tests cuyo nombre solo empieza por el filtrado; timing por fase opt-in vía reporter sidecar ([v10.1.0](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.1.0)) |

**Seguridad y supply chain (Nov 2026):**

- `vitest` GHSA-82fw-gwwq-j7x9 (mocker, medium): corregido en 4.1.11 / 5.0.0-rc.2 — el repo resuelve **5.1.0**, parcheado; no hace falta acción ([advisory](https://github.com/advisories/GHSA-82fw-gwwq-j7x9))
- Stryker **10.1.1** es un re-release de 10.1.0 por un incidente de provenance de sigstore: la versión instalada en el repo es la definitiva, pero al hacer cualquier `pnpm install` nuevo con Stryker, verificar que resuelve a **10.1.1** (no 10.1.0) ([releases](https://github.com/stryker-mutator/stryker-js/releases))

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

> Actualizado 2026-11-24: §8f drift vitest 5.1.1 / fast-check 4.11.0 + notas supply chain (GHSA-82fw-gwwq-j7x9 parcheado, Stryker 10.1.1 re-release). En las referencias: 14b Biome test rules, 14d jsdom 31, 14f Playwright 1.65.

El contenido de profundidad de este documento vive en [`references/12-mutation-testing-property-based-testi.md`](references/12-mutation-testing-property-based-testi.md): 12. Mutation Testing & Property-Based Testing, 13. AI-assisted test generation (con caveats), 14b. Biome Testing Lint (pin: `@biomejs/biome@2.6.6`), 14c. Tailwind 4.3.x — Updates & Deprecations, 14d. jsdom 30→31 (Node engines y rupturas), 14e. Mutation Testing Trends (2026), 14f. Playwright 1.65 (pin `1.65.0`), 15. Resources, Cross-References por capa.

Vitest config en [`references/vitest-v5-config.md`](references/vitest-v5-config.md): 12. Breaking Changes v4→v5, 13. Multi-project setup, 14. V5 stable features (vi.when, --repeats, clearMocks default), 15. Resources.
