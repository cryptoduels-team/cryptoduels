---
name: vitest-worker-testing
description: >-
  Vitest 4.1+ testing patterns for CryptoDuels Node.js backend worker.
  Covers vitest.config.ts with pool:forks for isolated processes, viem mocking
  (walletClient, publicClient, watchContractEvent, simulateContract),
  ws library mocking (Server, client, broadcast, close/error events),
  fake timers for heartbeat/queue/reconnect, BigInt assertions, duel state
  fixtures, async leak detection, error scenario testing, and Redis integration
  testing (ioredis-mock for unit tests, testcontainers for integration tests,
  matchmaking queue pairing, nonce management, rate limiting).
  Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers,
  pool:forks, BigInt assertions, duel fixture, heartbeat test, redis test,
  ioredis-mock, testcontainers, matchmaking test, nonce test, rate limit test.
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

> Verificado: 2026-05-02. Vitest 4.1 (Mar 2026): Chai-style assertions, disposable `doMock`, exposed matcher types, `mockThrow`/`mockThrowOnce`, `aroundEach`/`aroundAll`, `--detect-async-leaks` (+ `detectAsyncLeaks: true` en config), `test.extend` con `scope: 'file' | 'worker'`, **Node Module Loader API** para `vi.mock`/`vi.hoisted` (requiere Node >= 22.15, sin Vite plugins/aliases/istanbul). Vitest 4.0 breaking: `poolOptions` removido (top-level), `VITEST_MAX_WORKERS` unifica `VITEST_MAX_THREADS`/`VITEST_MAX_FORKS`, `singleFork` → `maxWorkers: 1, isolate: false`, **acceder a un export no mockeado ahora LANZA en vez de devolver `undefined`** (fix: spread `importOriginal()`), Tinypool eliminado (rewrite de pools sin dependencias). V8 coverage AST-based. Requiere Vite >= 6.0, Node.js >= 20 (Node >= 22.15 para Loader API). **Node 25 gotcha**: Web Storage API enabled por defecto rompe tests que asumen `localStorage === undefined` — usar `NODE_OPTIONS=--no-webstorage` en worker (irrelevante normalmente porque worker corre `environment: 'node'`, no jsdom, pero relevante si añades Edge runtime tests).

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

**Vitest 4 simplificación**: `singleFork: true` ahora es `maxWorkers: 1, isolate: false`. Útil para debug local de un test file específico, NUNCA en CI.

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

## 4. WebSocket (ws) Mocking — Key Rules

**Decisión CryptoDuels**: el worker usa `ws` (NO Socket.IO). Para testing del **server side** (handlers de matchmaking, auth SIWE, broadcast, heartbeat), instancia un **real `ws.Server`** en puerto random por test y ciérralo en `afterEach`. Esto valida el framing real del protocolo sin overhead de red.

Pattern:
- `beforeEach`: `createServer()` → `new WebSocketServer({ server })` → `httpServer.listen(0)` → capture port
- `afterEach`: wrap `wss.close()` in a Promise — NEVER fire-and-forget
- `connectClient(port)`: helper que devuelve `Promise<WebSocket>` resolviendo en `open`

### Por qué NO usar `vitest-websocket-mock` / `mock-socket` en el worker

`vitest-websocket-mock` y `vitest-mock-socket` (basados en `mock-socket`) **solo implementan el browser API** (`globalThis.WebSocket`). El worker usa el módulo `ws` de Node, que tiene API distinta (e.g. `wss.clients`, `WebSocket.terminate()`, `binaryType` defaults, `pong` event). **No son compatibles**. Reservar estas libs para tests del **frontend** que mockean el cliente WS — ver `react-component-testing` y `websocket-client-react`.

### MSW WebSocket — alternativa para tests de cliente

Para tests donde el worker actúa como **cliente** WS hacia otro servicio (raro en CryptoDuels MVP, pero relevante si se añade integración con feeds externos), MSW soporta WS interception (`ws.link(...)`). Requiere Node >= 22 (global `WebSocket`) o polyfill con `undici`.

**See `references/vitest-examples.md` for complete WS server setup and broadcast tests.**

## 5. Fake Timers — Key Rules

```typescript
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); }); // ALWAYS restore
```

- Use `vi.advanceTimersByTimeAsync(ms)` (Vitest 4+), NOT `vi.advanceTimersByTime(ms)` — the async version resolves promise-based timer callbacks correctly
- Heartbeat: advance 30_000ms → check `ws.ping` called → advance 5_000ms more → check `ws.terminate`
- Queue timeout: advance 60_000ms → check `queue.size() === 0`

**See `references/vitest-examples.md` for HeartbeatManager and MatchmakingQueue test examples.**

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

`test.extend('db', { scope: 'file' }, () => createDatabase())` crea la fixture una vez por archivo. Reemplaza patrones `beforeAll/afterAll` con cleanup ordenado vía `onCleanup`. Ideal para `keyPrefix` Redis isolated por file (ver §12) o un único `wss` por file que se reutiliza entre `it`. Scope `'worker'` (compartido entre archivos del mismo worker pool) NO aplica a CryptoDuels porque `pool: 'forks'` aísla cada file en su propio proceso.

## 9. Test Tags and Filtering

```typescript
it('matches two players', { tag: ['unit'] }, async () => { /* ... */ });
describe.concurrent('matchmaking queue', { tag: ['unit'] }, () => { /* ... */ });
```

`describe.concurrent` is safe ONLY for stateless unit tests — NEVER for tests sharing a real WS server.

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
| Missing `afterAll(engine.stop)` | Interval keeps firing after test ends, logs noise | Always stop engines/intervals in `afterAll` |
| `globals: true` in config | Implicit globals hide import errors | Use `globals: false`, import explicitly |
| `vi.mock('viem', () => ({ ... }))` sin spread | Vitest 4 LANZA al importar export no listado | Spread `...await importOriginal()` siempre |
| `vitest-websocket-mock` para tests del worker | mock-socket implementa solo browser API, falla con `ws` lib | Usar `ws.Server` real en puerto random |
| `als.run()` envolviendo `vi.fixture` | Contexto AsyncLocalStorage se pierde antes del test body | Usar `aroundEach` (Vitest 4.1) o `AsyncResource.bind()` |
| `provide({ container })` con instancia compleja | Solo serializable cruza el boundary `provide`/`inject` | Pasar URL/string, NO instancia |
| `singleFork: true` (Vitest 3 syntax) | Opción removida en Vitest 4 | `maxWorkers: 1, isolate: false` |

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

## 13. Reference Map

| Topic | Reference |
|---|---|
| Full examples (mock factories, WS setup, fixtures, templates) | `references/vitest-examples.md` |
| Redis testing completo (ioredis-mock, testcontainers, queues, nonces, rate limit) | `references/redis-testing.md` |
| General test best practices | `.claude/skills/testing-patterns` |
| Hardhat + Chai (contracts) | `.claude/skills/solidity-testing` |
| WebSocket protocol spec | `.claude/skills/ws-protocol` |
| Redis patterns and data structures | `.claude/skills/redis-patterns` |
| Matchmaking engine design | `.claude/skills/matchmaking-engine` |
| Operator nonce management | `.claude/skills/operator-wallet-management` |
| Vitest docs | https://vitest.dev/config/ |
| viem test utilities | https://viem.sh/docs/utilities/getContract |
| ws library API | https://github.com/websockets/ws |
| ioredis-mock | https://github.com/stipsan/ioredis-mock |
| testcontainers | https://node.testcontainers.org/ |
