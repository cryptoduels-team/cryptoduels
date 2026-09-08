---
name: vitest-worker-testing
description: >-
  Vitest 4.1+ (pinned 4.1.11) testing patterns for CryptoDuels Node.js backend worker.
  Covers vitest.config.ts with pool:forks for isolated processes, viem mocking
  (walletClient, publicClient, watchContractEvent, simulateContract),
  ws library mocking (Server, client, broadcast, close/error events),
  fake timers for heartbeat/queue/reconnect, BigInt assertions, duel state
  fixtures, async leak detection, error scenario testing, and Redis integration
  testing (ioredis-mock for unit tests, testcontainers for integration tests,
  matchmaking queue pairing, nonce management, rate limiting).
  Stryker mutation testing (diff-scoped, fixtures, vitest related, concurrency).
  fast-check property-based testing with vitest adapter (test.each, entityGraph).
  Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers,
  pool:forks, BigInt assertions, duel fixture, heartbeat test, redis test,
  ioredis-mock, testcontainers, matchmaking test, nonce test, rate limit test,
  stryker, mutation testing, fast-check, property-based testing, test.each.
trigger: "cuando se escriben o depuran tests del worker Node.js con Vitest"
scope: backend
auto_invoke:
  - "Writing or debugging worker tests with Vitest"
  - "Mocking viem clients or contract interactions in tests"
  - "Mocking ws WebSocket server or connections in tests"
  - "Testing heartbeat, queue timeouts, or reconnect with fake timers"
  - "Writing duel lifecycle or matchmaking tests"
  - "Detecting async leaks or unclosed handles in tests"
  - "Testing Redis-backed matchmaking, nonce management, or rate limiting"
  - "Running Stryker mutation testing with diff-scoped or fixture support"
  - "Writing property-based tests with fast-check and vitest adapter"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "apps/worker/**/*.test.ts"
    - "apps/worker/**/*.spec.ts"
    - "apps/worker/**/vitest.config.*"
    - "apps/worker/**/test/**"
  bashPattern:
    - "vitest"
    - "npx vitest"
  priority: 85
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/vitest-examples.md` — implementaciones concretas (mock factories, WS server setup, fixture factories, templates completos).
> - `references/redis-testing.md` — patrones Redis: ioredis-mock vs testcontainers, `vi.hoisted` Cluster mock, `globalSetup` con `provide`/`inject`, MatchmakingQueue/NonceManager/RateLimiter completos.
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-09-08. **Node 20 EOL 30-abr-2026** — usar Node 22+ (LTS). Node Module Loader API requiere Node >= 22.15. Vitest 4.1.11 (pinned, latest stable — [v4.1.11](https://github.com/vitest-dev/vitest/releases/tag/v4.1.11): global concurrency limit revive, security fix redirect mocks fs allowlist). Vitest 4.1 (Mar 2026): Chai-style assertions, disposable `doMock`, exposed matcher types, `mockThrow`/`mockThrowOnce`, `aroundEach`/`aroundAll`, `--detect-async-leaks` (+ `detectAsyncLeaks: true` en config), `test.extend` con `scope: 'file' | 'worker'`, **Node Module Loader API** para `vi.mock`/`vi.hoisted` (requiere Node >= 22.15, sin Vite plugins/aliases/istanbul). Vitest 4.0 breaking: `poolOptions` removido (top-level), `VITEST_MAX_WORKERS` unifica `VITEST_MAX_THREADS`/`VITEST_MAX_FORKS`, `singleFork` → `maxWorkers: 1, isolate: false`, **acceder a un export no mockeado ahora LANZA en vez de devolver `undefined`** (fix: spread `importOriginal()`), Tinypool eliminado (rewrite de pools sin dependencias). V8 coverage AST-based. Requiere Vite >= 6.0. **Vitest 5.0.0 stable** (2026-09-03 — [v5.0.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0)): NOT upgrading to v5 yet — pin 4.1.11. V5 requires Node >= 22 + Vite 6.4. See §16 for full breaking changes and migration plan.

# Vitest Worker Testing — CryptoDuels

## 1. Why Vitest over Jest/Mocha

| Criterion | Vitest 4.1+ | Jest | Mocha |
|---|---|---|---|
| Native ESM | Yes | Transform required | Needs `--experimental-vm-modules` |
| viem compatibility | Native (ESM) | Often breaks | Needs workarounds |
| Speed | Fastest | Slower cold start | Comparable |
| `pool: 'forks'` isolation | Built-in | `--runInBand` workaround | N/A |
| TypeScript | Native | `ts-jest` needed | `tsx` / `ts-node` |

The CryptoDuels worker uses ESM (`"type": "module"` in package.json). Vitest handles this natively.

## 2. vitest.config.ts — Canonical Config

```typescript
// apps/worker/vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',          // NEVER 'jsdom' — server-side only
    pool: 'forks',                // Isolated processes — prevents cross-test WS/Redis leaks
    globals: false,               // Explicit imports only: import { describe, it, expect } from 'vitest'
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/types/**'],
    },
    testTimeout: 10_000,
    hookTimeout: 15_000,
    detectAsyncLeaks: true,       // Vitest 4.1+: async_hooks-based leak detection (config-level)
  },
});
```

**`pool: 'forks'` is mandatory** — el `ws.Server` bindea puertos. Sin process isolation, los test files paralelos comparten el mismo event loop de Node.js y las instancias `ws` se filtran entre archivos. Además, `pool: 'forks'` es necesario porque varios componentes del worker usan APIs de proceso (`process.chdir`, signal handlers para graceful shutdown) que NO están disponibles en `worker_threads`. El tradeoff es ~10-20% más lento que `threads`, aceptable para el tamaño del worker.

**Vitest 4 simplificación**: `singleFork: true` ahora es `maxWorkers: 1, isolate: false`. Ãštil para debug local de un test file específico, NUNCA en CI.

Run commands:
```bash
npx vitest --pool=forks              # Default: watch mode
npx vitest run                       # CI: single pass, no watch
npx vitest --reporter=agent          # AI-friendly output (reduced noise)
npx vitest run --coverage            # With coverage report
```

## 3. viem Mocking — Key Rules

viem clients are pure objects — mock them with `vi.fn()` factories, NOT `vi.mock('viem')`.
Mocking the entire module breaks tree-shaking and type inference. Además, **viem usa un patrón
de decorators internos** (`.extend(...)` enriquece el cliente con actions) que hace que mockear
el módulo entero rompa la cadena de extends y tipos derivados.

Pattern:
- `createMockPublicClient(overrides?)` → factory con `readContract`, `simulateContract`, `waitForTransactionReceipt`, `watchContractEvent`, `getBalance` todos como `vi.fn()`
- `createMockWalletClient(overrides?)` → factory con `writeContract`, `sendTransaction`, `signMessage` como `vi.fn()`
- Para `watchContractEvent`: capturar el callback `onLogs`, luego llamarlo para simular eventos (incluye `eventName`, `address`, `blockNumber`, `transactionHash`, `logIndex` para idempotencia)
- Para `simulateContract`: `.mockRejectedValue(new Error('...RevertReason()'))` para probar rutas de revert

### Vitest 4 breaking — `importOriginal` obligatorio si tocas `vi.mock('viem', ...)`

Cuando NECESITAS mockear el módulo (caso raro: por ejemplo para mockear `createPublicClient` factory desde wagmi-style code), Vitest 4 ahora **lanza** si accedes a un export no devuelto por la factory (antes devolvía `undefined` silenciosamente). Solución: spread `importOriginal()`:

```typescript
vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual, // CRITICO: sin esto, cualquier export no listado abajo lanza
    createPublicClient: vi.fn(() => createMockPublicClient()),
  };
});
```

Mismo patrón aplica a `vi.mock('ioredis', async (importOriginal) => ({ ...await importOriginal(), Cluster: mockCluster }))`. Si omites el spread, importar `Pipeline` o cualquier otro export desde `ioredis` lanza en runtime de test.

### Pre-MVP — patrón canónico para CryptoDuels

Para el worker (matchmaking, on-chain listener, operator wallet), mockear los **clientes** vía factory es la pauta. NO mockees `viem` como módulo — pasa los clientes mockeados por DI (ya documentado en `dependency-injection-node`). El operator wallet (`writeContract` para `createDuel`/`resolveDuel`) y el listener (`watchContractEvent` para `Deposited`/`DuelResolved`) son los dos puntos críticos a cubrir.

**See `references/vitest-examples.md` for full factory implementations.**

## 4. WebSocket (ws) Testing — Shared Harness Pattern

**Decisión CryptoDuels**: el worker usa `ws` (NO Socket.IO). El patrón canónico es el **shared WS test harness** introducido en PR-A/B/C (#388/389/390). NO hagas mocks del módulo `ws` — levanta un server real.

### 4.1 Harness compartido: `ws-test-harness.ts`

Ubicación: `apps/worker/src/__tests__/factories/ws-test-harness.ts`

**API pública:**

| Función | Uso |
|---|---|
| `bootWsHarness(overrides?)` | Levanta `http.Server` + `WsServer` real en puerto random. Retorna `{ httpServer, wsServer, port, deps, close }`. |
| `buildHarnessDeps(overrides?)` | Construye deps inyectables. Retorna real `SessionManager` + real `MatchmakingQueue` por defecto. |
| `openClient(port, origin?)` | Abre cliente WS, resuelve en `open`. |
| `openClientWithServerSide(harness, origin?)` | Abre cliente Y captura el `WebSocket` server-side vía `wss.once('connection')` — necesario porque `WsServer` usa `clientTracking: false`. |
| `connectAndAuth(harness, address)` | `openClientWithServerSide` + bypass SIWE: stampa `serverSide.address`, `authenticated`, limpia `authTimeout`, registra en `sessions`. |
| `closeClient(client)` | Cierra cliente, espera evento `close` del lado cliente. |
| `closeAndAwaitServerSide(client, serverSide)` | Cierra cliente + espera `serverSide 'close'` + 2 `setImmediate` para fluir el chain `.then(.then)` del close handler. |
| `captureUpgradeOutcome(client)` | Captura status HTTP del upgrade (para tests de origin/IP-limit). |
| `readFirstMessage<T>(client)` | Lee primer mensaje JSON (e.g. nonce dispatch inicial). |

**Uso en test:**

```typescript
import {
  bootWsHarness,
  connectAndAuth,
  closeAndAwaitServerSide,
} from '../../__tests__/factories/ws-test-harness.js';

describe('WsServer close handler', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    harness = await bootWsHarness();
  });

  afterEach(async () => {
    await harness.close(); // SIEMPRE — nunca fire-and-forget
  });

  it('removes player from queue on disconnect', async () => {
    const { client, serverSide } = await connectAndAuth(harness, '0xAlice');
    const { matchmaking } = harness.deps as { matchmaking: MatchmakingQueue };
    matchmaking.addPlayer('0xAlice', { tierId: 1, gameType: 0 });

    await closeAndAwaitServerSide(client, serverSide);

    expect(matchmaking.isInQueue('0xAlice')).toBe(false);
  });
});
```

### 4.2 Gotchas de timing (capturados en PR-A/B/C — load-bearing)

**Gotcha 1 — race entre `open` y primer mensaje (SC-03):**
El servidor despacha el nonce frame inmediatamente al abrirse la conexión. Si registras el listener de `message` DESPUÃ‰S del `await openClient(...)`, el frame puede llegar antes de que lo captures.

```typescript
// MAL — listener registrado después de open
const client = await openClient(port);
const msg = await readFirstMessage(client); // puede timeout si el frame ya llegó

// BIEN — crea el cliente y llama readFirstMessage ANTES de await open
// (readFirstMessage registra el listener internamente antes de que open resuelva)
const [client, msg] = await Promise.all([
  openClient(port),
  readFirstMessage(client), // registra listener primero
]);
// O usa el helper que hace esto por vos:
const { client, serverSide } = await openClientWithServerSide(harness);
const nonce = await readFirstMessage(client); // safe: listener registrado antes de open
```

**Gotcha 2 — `closeClient` â‰  cleanup del servidor completo:**
El `close` handler en `server.ts` encadena `getPlayerQueueInfo → removePlayer → cancelBotMatch` vía `.then(.then)`. El evento `close` del cliente se dispara antes de que ese chain termine. Si asserts cleanup side-effects justo después de `closeClient`, van a ser flaky.

```typescript
// MAL — assert demasiado pronto
await closeClient(client);
expect(matchmaking.isInQueue(address)).toBe(false); // race condition — chain no terminó

// BIEN — usa closeAndAwaitServerSide
await closeAndAwaitServerSide(client, serverSide);
expect(matchmaking.isInQueue(address)).toBe(false); // safe — 2 setImmediate flushes
```

**Gotcha 3 — `clientTracking: false`:**
`WsServer` no rellena `wss.clients`. Para capturar el server-side socket usa `openClientWithServerSide` que registra `wss.once('connection')` ANTES de que el cliente abra.

### 4.3 Mock policy para deps del harness

| Dep | Instancia | Razón |
|---|---|---|
| `sessions` (SessionManager) | **Real** | El close handler hace `sessions.get(addr) === ws` — identity check. Un `vi.fn()` stub no puede modelar esto. |
| `matchmaking` (MatchmakingQueue) | **Real** | `getPlayerQueueInfo` + `removePlayer` ejecutan lógica de estado. |
| `nonceManager` | `vi.fn()` | Genera strings — sin estado. |
| `siweVerifier` | `vi.fn()` | IO puro — tests de auth bypassean SIWE con `connectAndAuth`. |
| `publicClient` | `{}` vacio | No ejercido en tests de WS server side. |
| `duelCreator`, `duelState` | `{}` vacio | Ãdem. |

**Anti-pattern eliminado (engram #1368):** No reimplementes el close handler localmente con `wireCloseHandler` / `simulateCloseHandler`. Ese patrón sólo valida el helper, no el código de producción, y el drift pasa desapercibido. Usa `bootWsHarness` + `connectAndAuth` + `closeAndAwaitServerSide`.

### 4.4 Por qué NO usar `vitest-websocket-mock` / `mock-socket` en el worker

`vitest-websocket-mock` y `mock-socket` implementan el **browser API** (`globalThis.WebSocket`). El worker usa el módulo `ws` de Node con API distinta (`wss.clients`, `WebSocket.terminate()`, `pong` event). No son compatibles. Reservarlas para tests del **frontend** — ver `websocket-client-react`.

**See `references/vitest-examples.md` for broadcast and upgrade-rejection test examples.**

## 5. Fake Timers — Key Rules

```typescript
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); }); // ALWAYS restore
```

- Use `vi.advanceTimersByTimeAsync(ms)` (Vitest 4+), NOT `vi.advanceTimersByTime(ms)` — the async version resolves promise-based timer callbacks correctly
- Heartbeat: advance 30_000ms → check `ws.ping` called → advance 5_000ms more → check `ws.terminate`
- Queue timeout: advance 60_000ms → check `queue.size() === 0`

### Graceful shutdown drain (30s)

El worker drena durante 30s antes de forzar el cierre. Testear con fake timers:

```typescript
it('completes graceful drain within 30s', async () => {
  vi.useFakeTimers();
  const server = new WsServer(httpServer, deps);
  const drained: string[] = [];

  server.onDrain(() => drained.push('drained'));
  server.initiateGracefulShutdown(); // marca drainingSeconds = 30

  // No drena antes de tiempo
  await vi.advanceTimersByTimeAsync(29_999);
  expect(drained).toHaveLength(0);

  // Drena al llegar al deadline
  await vi.advanceTimersByTimeAsync(1);
  expect(drained).toHaveLength(1);

  vi.useRealTimers();
});

it('drains immediately if no connected clients', async () => {
  vi.useFakeTimers();
  const server = new WsServer(httpServer, deps);
  const onDrain = vi.fn();

  server.onDrain(onDrain);
  server.initiateGracefulShutdown();

  // Sin clientes — debe drenar en el primer tick
  await vi.advanceTimersByTimeAsync(0);
  expect(onDrain).toHaveBeenCalledOnce();

  vi.useRealTimers();
});
```

**See `references/vitest-examples.md` for HeartbeatManager, MatchmakingQueue, and Stryker examples.**

## 6. BigInt Assertions

viem returns `BigInt` for all uint256/uint128 values.

```typescript
expect(balance).toBe(50_000_000n);          // literal BigInt
expect(balance).toEqual(BigInt('50000000')); // from string
```

Custom `toBeBigInt` matcher and JSON serialization test patterns: **see `references/vitest-examples.md`.**

## 7. Duel State Fixtures

Use factory functions: `pendingDuel(overrides?)`, `activeDuel(overrides?)`, `resolvedDuel(winner, overrides?)`, `cancelledDuel(overrides?)`, `playerFixture(address?, overrides?)`.

Full implementations in `test/fixtures/duels.ts`: **see `references/vitest-examples.md`.**

## 8. Async Leak Detection — Vitest 4.1+

El worker abre WS servers, conexiones Redis y interval timers. Tests deben limpiar:

```typescript
// test/setup.ts
afterEach(async () => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.clearAllTimers();
});
```

**`detectAsyncLeaks: true`** (Vitest 4.1+) usa `async_hooks` internamente para reportar resources async sin cerrar al final de cada test file. Combinable con `--detect-async-leaks` CLI. CryptoDuels lo activa por defecto en `vitest.config.ts`.

**`pool: 'forks'`** asegura aislamiento por proceso. Si un test file cuelga en `vitest run`, el culpable es un handle sin cerrar en ese archivo. Estrategia:
1. `afterAll` cleanup para cada recurso abierto en `beforeAll`
2. `AbortController` para que tests puedan cancelar código de producción limpiamente

### `aroundEach` para wrappers contextuales (AsyncLocalStorage, tracing, transactions)

Vitest 4.1 añadió `aroundEach`/`aroundAll` — para casos donde el test debe ejecutarse **dentro** de un contexto (no antes/después). Caso CryptoDuels: el worker usa `AsyncLocalStorage` para propagar `correlationId` y `playerId` desde el WS message handler hasta el operator tx logger.

```typescript
import { aroundEach } from 'vitest';
import { AsyncLocalStorage } from 'node:async_hooks';

const requestContext = new AsyncLocalStorage<{ correlationId: string }>();

aroundEach(async (test, use) => {
  await requestContext.run({ correlationId: 'test-' + test.name }, async () => {
    await use(); // el test corre DENTRO del run, no después
  });
});

it('logs incluyen correlationId', async () => {
  await handleDuelCreate(payload);
  expect(logger.lastEntry).toMatchObject({ correlationId: expect.stringMatching(/^test-/) });
});
```

**Gotcha conocido (issue #5858 vitest)**: si en lugar de `aroundEach` envuelves `vi.fixture` con `als.run(...)`, el contexto se **pierde** antes de que corra el test body. Workaround: usar `aroundEach`, o `AsyncResource.bind(fn)` para capturar el contexto, o `als.snapshot()` para thenables. Con `pool: 'forks'`, además, el contexto NO se propaga entre archivos (cada fork es un proceso fresh) — útil porque garantiza aislamiento.

### File-scoped fixtures (Vitest 4.1)

`test.extend('db', { scope: 'file' }, () => createDatabase())` crea la fixture una vez por archivo. Reemplaza patrones `beforeAll/afterAll` con cleanup ordenado vía `onCleanup`. Ideal para `keyPrefix` Redis isolated por file (ver Â§12) o un único `wss` por file que se reutiliza entre `it`. Scope `'worker'` (compartido entre archivos del mismo worker pool) NO aplica a CryptoDuels porque `pool: 'forks'` aísla cada file en su propio proceso.

## 9. Test Tags and Filtering

```typescript
it('matches two players', { tag: ['unit'] }, async () => { /* ... */ });
describe.concurrent('matchmaking queue', { tag: ['unit'] }, () => { /* ... */ });
```

`describe.concurrent` is safe ONLY for stateless unit tests — NEVER for tests sharing a real WS server.

> **Vitest 4.1.11 concurrency fix**: `pool: 'forks'` + `describe.concurrent` ahora tiene global concurrency limit restaurado (backport [#10992](https://github.com/vitest-dev/vitest/pull/10992)). Esto previene race conditions de recursos concurrentes entre test files que corrían paralelos en forks — directo impacto en los tests de matchmaking y VRF del worker.

## 10. Testing Error Scenarios — Summary

| Scenario | Pattern |
|---|---|
| Custom error type | `.rejects.toThrow(PlayerNotFoundError)` |
| Contract revert | `mockRejectedValue(new Error('ContractFunctionExecutionError...'))` |
| Invalid WS JSON | `client.send('not-valid-json')` → `vi.waitFor(() => CLOSED)` |
| VRF timeout | `vi.useFakeTimers()` → advance 5min → check status === 'CANCELLED' |

**Full implementations: `references/vitest-examples.md`.**

## 11. Common Pitfalls

| Pitfall | Symptom | Fix |
|---|---|---|
| `pool: 'threads'` (default) | WS server port conflicts between parallel files | Use `pool: 'forks'` |
| `vi.mock('viem')` entire module | Type errors, ESM resolution failures | Mock client objects directly with `vi.fn()` |
| Forgot `vi.useRealTimers()` | Fake timers leak, subsequent tests timeout | `afterEach(() => vi.useRealTimers())` always |
| `expect(x).toBe(50000000)` | Fails — BigInt !== Number | `expect(x).toBe(50_000_000n)` |
| Real WS server not closed | Test hangs, `vitest run` never exits | `afterEach: wss.close(cb)` wrapped in Promise |
| `JSON.stringify(BigInt)` | `TypeError: Do not know how to serialize a BigInt` | Serialize to string before sending |
| `vi.advanceTimersByTime` | Promise-based timer callbacks not resolved | Use `vi.advanceTimersByTimeAsync` (Vitest 4+) |
| Shared Redis client across `forks` | Race conditions, stale data | Create fresh client per test file; quit in `afterAll` |
| `describe.concurrent` with shared WS | Parallel tests write to same server state | Only use `describe.concurrent` for stateless units |
| `@fast-check/vitest-v4` package | 404 — package no longer exists as separate npm package | Import `assertProperty` from `fast-check` directly |
| Missing `afterAll(engine.stop)` | Interval keeps firing after test ends, logs noise | Always stop engines/intervals in `afterAll` |
| `globals: true` in config | Implicit globals hide import errors | Use `globals: false`, import explicitly |
| `vi.mock('viem', () => ({ ... }))` sin spread | Vitest 4 LANZA al importar export no listado | Spread `...await importOriginal()` siempre |
| `vitest-websocket-mock` para tests del worker | mock-socket implementa solo browser API, falla con `ws` lib | Usar `ws.Server` real en puerto random |
| `als.run()` envolviendo `vi.fixture` | Contexto AsyncLocalStorage se pierde antes del test body | Usar `aroundEach` (Vitest 4.1) o `AsyncResource.bind()` |
| `provide({ container })` con instancia compleja | Solo serializable cruza el boundary `provide`/`inject` | Pasar URL/string, NO instancia |
| `singleFork: true` (Vitest 3 syntax) | Opción removida en Vitest 4 | `maxWorkers: 1, isolate: false` |
| `wireCloseHandler` / `simulateCloseHandler` local | Valida el helper, no el código real — drift no detectado | Usar `bootWsHarness` + `connectAndAuth` (engram #1368) |
| `vi.fn()` para `sessions` en tests de close handler | Identity check `sessions.get(addr) === ws` siempre falla con stub | Pasar `SessionManager` real a `buildHarnessDeps` |
| `await closeClient(client)` antes de assert cleanup | Cliente cerrado â‰  servidor terminó su chain `.then(.then)` | Usar `closeAndAwaitServerSide(client, serverSide)` |
| Listener `message` registrado después de `await openClient` | Nonce frame llega antes del listener — timeout flaky | Registrar listener ANTES de open (usar `readFirstMessage` en paralelo) |

## 12. Redis Integration Testing — Resumen

El worker usa Redis para matchmaking queues, nonce management, rate limiting y player state. Dos estrategias por tier de test:

| Contexto | Estrategia | Por qué |
|---|---|---|
| CI (GitHub Actions free tier) | `ioredis-mock` | Sin Docker, fast, in-process |
| Tests locales de integración | Real Redis via `testcontainers` | Captura race conditions y atomicidad Lua |

**Patrón crítico**: cada test obtiene un `keyPrefix` único (`randomUUID().slice(0,8)`) para prevenir cross-test contamination — funciona tanto en `ioredis-mock` como en real Redis. Con `pool: 'forks'`, además, cada test file está en su proceso, evitando colisión cross-file.

**Vitest 4.1+ pattern**: usar `test.extend('redis', { scope: 'file' }, ...)` con `onCleanup` para reemplazar `beforeEach`/`afterEach` boilerplate.

**Vitest + parallelism gotcha**: con `globalSetup` arrancando un container compartido, usar `provide('redisUrl', ...)` + `inject('redisUrl')` para cruzar el boundary — solo serializable data (URL string), NO instancias. Un `beforeAll` que dropea/flushea afecta otros suites todavía corriendo en paralelo.

**`ioredis-mock` no emite `ready`** — workaround si tu código espera ese evento: mock `on` con `vi.fn().mockImplementation((event, cb) => { if (event === 'ready') cb(); })`.

**Implementaciones completas, patrones para `MatchmakingQueue`, `NonceManager`, `RateLimiter`, `vi.hoisted` para `ioredis.Cluster`, `globalSetup` para testcontainers compartidos**: ver `references/redis-testing.md`.

## 13. Stryker Mutation Testing — Avanzado

Stryker (^10.0.0) integrado en worker para mutation testing con ≥75% coverage en lógica crítica (matchmaking, VRF handler, operator nonce).

### Diff-scoped mutation testing

Stryker 10.0.0+ soporta `--testFiles` para ejecutar mutation tests solo sobre archivos que cambiaron respecto a `main`. Ideal en CI para no hacer mutation testing full en cada PR.

```bash
# Solo mutar archivos del PR + tests relacionados
npx stryker run --testFiles "src/**/*.ts" --testFiles "!src/**/*.test.ts"

# CI: solo archivos tocados por el commit actual
npx stryker run --testFiles "$(git diff --name-only main -- '*.ts' | grep -v '.test')"
```

### Vitest fixtures (`test.extend`) support

Stryker 10.0.0 reconoce nativamente fixtures creadas con `test.extend()`. Si tus tests usan:

```typescript
const { test, expect } = await import('./test/fixtures/duels.ts');

test('duel creates correctly', async ({ duel }) => {
  expect(duel.status).toBe('ACTIVE');
});
```

Stryker detecta automaticamente las dependencias de fixture y las muta correctamente. No necesitas configuracion adicional.

### `vitest related` mode

Stryker 10.0.0+ ejecuta mutation tests solo sobre tests relacionados con el codigo mutado (usa coverage para mapear mutation → test).

```bash
# Config en stryker.config.mjs
export default async (config) => {
  Object.assign(config, {
    mutator: ['@stryker-mutator/javascript'],
    testRunner: 'vitest',
    coverageAnalysis: 'off', // or 'perTest' for vitest related
    reporters: ['progress'],
    workers: {
      // v10.0.0: percentage-based concurrency (50% CPU)
      concurrency: '50%CPUT',
    },
  });
};
```

### Performance tip

Con `pool: 'forks'`, Stryker lanza un proceso por test file. Configurar `concurrency: '50%CPUT'` en vez de un numero fijo de workers ajusta automaticamente segun el CPU disponible del CI runner.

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

## 16. Vitest 5 — Migration Readiness (stable 2026-09-03)

Vitest 5.0.0 stable released 2026-09-03 ([v5.0.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0)). **NOT upgrading yet** — pin 4.1.11. V5 requires Node >= 22 + Vite 6.4. These changes affect worker tests when migrating:

### Breaking changes with CryptoDuels impact

| Cambio | Impacto en tests actuales | Acción |
|---|---|---|
| `clearMocks: true` default ([#10613](https://github.com/vitest-dev/vitest/pull/10613)) | `vi.mock()` sin `vi.resetModules()` antes del próximo test | Audit: verificar mocks no se filtran entre tests |
| Async assertions deben esperarse ([#10868](https://github.com/vitest-dev/vitest/pull/10868)) | `expect(promise).resolves.toBe(...)` sin `await` antes del `expect` | Buscar `expect().resolves` / `expect().rejects` sin `await` en el chain |
| `toHaveTextContent` es strict, nuevo `toMatchTextContent` ([#10473](https://github.com/vitest-dev/vitest/pull/10473)) | `toHaveTextContent('partial')` ahora falla si no es match exacto | Usar `toMatchTextContent` para substring match |
| `[reporters]` output → `.vitest/` dir ([#10621](https://github.com/vitest-dev/vitest/pull/10621)) | Output de tests no se ve en stdout directo | Configurar `reporter` para stdout en CI si se necesita ver logs |
| Config file no se busca en directorios ancestro ([#10428](https://github.com/vitest-dev/vitest/pull/10428)) | Tests en subdirectorios sin vitest.config.ts pierden config | Asegurar vitest.config.ts en la raíz del workspace de tests |
| `sequential` test/suite options removidas ([#10198](https://github.com/vitest-dev/vitest/pull/10198)) | Cualquier uso de `sequential` en describe/it | Usar `concurrent` en su lugar |
| `expect.poll` falla si no resuelve a tiempo ([#10233](https://github.com/vitest-dev/vitest/pull/10233)) | `expect.poll()` sin timeout claro puede fallar inesperadamente | Agregar timeout explícito a `expect.poll()` |
| `vi.hoisted` fuera de top-level lanza error ([#10460](https://github.com/vitest-dev/vitest/pull/10460)) | `vi.hoisted()` dentro de un `describe` o `it` | Mover `vi.hoisted()` al top-level del archivo |
| Coverage provider → `@vitest/istanbuljs` ([#11053](https://github.com/vitest-dev/vitest/pull/11053)) | Config de coverage puede necesitar ajustes | Verificar `coverage.provider: 'v8'` sigue funcionando |
| `vitest list` parseo estático por defecto ([#11088](https://github.com/vitest-dev/vitest/pull/11088)) | Output de `vitest list` puede diferir | Revisar si CI usa `vitest list` |
| `detectAsyncLeaks` con `setImmediate` ([#10608](https://github.com/vitest-dev/vitest/pull/10608)) | Posibles falsos positives/negatives en leak detection | Re-validar tests existentes post-migración |
| Coverage `include/exclude` globs más estrictos ([#9818](https://github.com/vitest-dev/vitest/pull/9818)) | Coverage puede excluir archivos que antes incluía | Revisar `coverage.include/exclude` en config |
| Requiere Vite >= 6.4 ([#10178](https://github.com/vitest-dev/vitest/pull/10178)) | Upgrade de Vite necesario antes de migrar a V5 | Actualizar Vite a 6.4+ antes del upgrade |

### `vi.when()` — stable in Vitest 5 (available since 4.1+)

Mock resolution condicional diferida — oficialmente stable en v5, ya funciona en 4.1+:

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

### `webdriverio` removido en v5 ([#10675](https://github.com/vitest-dev/vitest/pull/10675))

Sin impacto — el worker no usa browser testing.

### Temporal mocking (v5)

`@sinonjs/fake-timers` actualizado en v5 ([#10654](https://github.com/vitest-dev/vitest/pull/10654)): `vi.useFakeTimers()` ahora puede mockear `Temporal` API sin configuración adicional. Sin impacto inmediato en CryptoDuels (worker no usa `Temporal`), pero relevante si el frontend adopta `Temporal`.

---

## 17. Reference Map

| Topic | Reference |
|---|---|
| **Shared WS test harness (canónico)** | `apps/worker/src/__tests__/factories/ws-test-harness.ts` |
| Full examples (mock factories, WS setup, fixtures, templates) | `references/vitest-examples.md` |
| Redis testing completo (ioredis-mock, testcontainers, queues, nonces, rate limit) | `references/redis-testing.md` |
| Stryker mutation testing diff-scoped y fixtures | Â§13 |
| General test best practices | `.opencode/skills/testing-patterns` |
| Hardhat + Chai (contracts) | `.opencode/skills/solidity-testing` |
| WebSocket protocol spec | `.opencode/skills/ws-protocol` |
| Redis patterns and data structures | `.opencode/skills/redis-patterns` |
| Matchmaking engine design | `.opencode/skills/matchmaking-engine` |
| Operator nonce management | `.opencode/skills/operator-wallet-management` |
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
