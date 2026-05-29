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
  Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers, pool:forks, BigInt assertions, duel fixture, heartbeat test, redis test, ioredis-mock, testcontainers, matchmaking test, nonce test, rate limit test.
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

## Critical Rules

- Vitest pinned `4.1.7` (worker package.json — latest stable as of 2026-05-29). `pool: 'forks'` is MANDATORY — process isolation prevents WS/Redis leaks and is required for worker code that uses `process.chdir` and signal handlers (not available in `worker_threads`). In Vitest 4 it's the default, but keep the explicit flag for clarity.
- vitest.config.ts canonical fields: `environment: 'node'` (NEVER `jsdom`), `globals: false` (explicit `import { describe, it, expect, vi } from 'vitest'`), `setupFiles: ['./test/setup.ts']`, `detectAsyncLeaks: true`, `testTimeout: 10_000`, `hookTimeout: 15_000`.
- Vitest 4 breaking changes: accessing an unmocked export now THROWS (not `undefined`) — always spread `importOriginal()` in `vi.mock` factories. `vi.restoreAllMocks` only restores `vi.spyOn`-created spies, NOT automocks. `poolOptions` is removed (use top-level fields). `singleFork: true` → `maxWorkers: 1, isolate: false` (debug only, NEVER in CI).
- Node Module Loader API (used by `vi.mock` / `vi.hoisted` in 4.1+) requires Node >= 22.15. Node 20 EOL was 2026-04-30 — worker MUST run on 22 LTS or 24 LTS. CI matrix should pin Node 22.x. With Node 22.18+ TypeScript is stripped natively (`--strip-types`) with no extra config needed.
- **`experimental.viteModuleRunner: false`** (Vitest 4.1, `pool: 'forks'` ONLY): bypasses Vite's module runner entirely, runs tests with native `import`. Faster startup, closer-to-production behavior. Restrictions: no `import.meta.env`, no aliases, no Vite plugins, no istanbul coverage (use v8). Relevant for the CryptoDuels worker (server-side, no Vite transforms needed). `vi.mock`/`vi.hoisted` still work via Node Module Loader API. Do NOT enable on jsdom/Edge runtime test suites.
- Test patterns: use the REAL implementation of internal collaborators (`MatchmakingQueue`, `RateLimiter`) — mock ONLY external I/O (`duelCreator`, `sessions`, `publicClient`, `walletClient`). For WS tests use `ws-test-harness.ts` (canonical pattern from PR-A/B/C #388/389/390), not ad-hoc `new WebSocket()`.
- Redis testing: `ioredis-mock` (unit tests, fast, in-memory) vs `testcontainers` (integration tests, real Redis behavior). Cluster scenarios use `vi.hoisted` mock + `globalSetup` with `provide` / `inject`. Always validate Lua scripts against a real Redis container before merge.
- Fake timers: `vi.useFakeTimers()` is REQUIRED for heartbeat/queue/reconnect tests. Vitest 4.1+ uses `vi.setTimerTickMode('nextTimerAsync')` (sinon/fake-timers v15) for async-aware advance — never `setTimeout(0)` + real timers.
- BigInt assertions: `expect(actual).toBe(expected)` where both are BigInt. NEVER `JSON.stringify` BigInt values in snapshots — serializer throws `TypeError`. Use string conversion in test fixtures.
- Test execution: `pnpm vitest run` (CI single pass, no watch), `pnpm vitest --reporter=agent` (AI-friendly: suppresses passing tests and console logs), `pnpm vitest run --coverage` (V8 provider, AST-based). NEVER `npm` or `yarn` — packageManager is `pnpm@9.x`. GitHub Actions reporter (Vitest 4.1) now auto-generates a **Job Summary** with test statistics and flaky test links — no config needed if running in GH Actions.
- Test tag filtering supports logical operators: `pnpm vitest run --tags-filter="unit && !slow"`, `--tags-filter="integration || e2e"`. Use `TestRunner.matchesTags(tags[])` (since 4.1.1) to skip expensive setup when relevant tests are excluded.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/vitest-examples.md` — config `viteModuleRunner`, mock factories de viem (`PublicClient`/`WalletClient`), harness WS (`bootWsHarness`, gotchas de timing), fake timers (heartbeat, graceful drain).
> - `references/vitest-examples-fixtures-and-scenarios.md` — aserciones BigInt, fixtures de duel state, setup de async leak detection, test tags/filtering, error scenarios, template completo de `MatchmakingEngine`.
> - `references/redis-testing.md` — patrones Redis: ioredis-mock vs testcontainers, `vi.hoisted` Cluster mock, `globalSetup` con `provide`/`inject`, MatchmakingQueue/NonceManager/RateLimiter completos.
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. **Node 20 EOL 30-abr-2026** — usar Node 22+ (LTS). Node Module Loader API requiere Node >= 22.15. **Vitest 4.1.7** (latest stable, pinned). **Vitest 5.0 en beta** (latest: v5.0.0-beta.3, 19-may-2026) — NO subir: requiere Node 22 + Vite 6.4; breaking changes: `expect.poll` falla si no resuelve, `sequential` test option removido, `attachmentsDir` movido a `.vitest/attachments/`, `--merge-reports` a `.vitest/blob/`, `loupe.inspect` → `pretty-format`. Vitest 4.1 (Mar 2026): Test Tags con filter `&&`/`!`/`||`, `matchesTags()` API (4.1.1+), `aroundEach`/`aroundAll`, `--detect-async-leaks` + `detectAsyncLeaks: true`, `test.extend` con `scope: 'file'|'worker'`, **Node Module Loader API** para `vi.mock`/`vi.hoisted` (requiere Node >= 22.15, sin Vite plugins/aliases/istanbul), **`vi.setTimerTickMode('nextTimerAsync')`** (ver §5), `mockThrow`/`mockThrowOnce`, GH Actions reporter con Job Summary, `experimental.viteModuleRunner: false` (native Node.js, solo forks/threads — ver §2.1), **Vite 8 support** (4.1 es la primera versión con soporte day-1 Vite 8). Vitest 4.0 breaking: `poolOptions` removido (top-level), `VITEST_MAX_WORKERS` unifica `VITEST_MAX_THREADS`/`VITEST_MAX_FORKS`, `singleFork` → `maxWorkers: 1, isolate: false`, **acceder a un export no mockeado ahora LANZA en vez de devolver `undefined`** (fix: spread `importOriginal()`), **`vi.restoreAllMocks` ya NO afecta automocks** — solo restaura spies creados con `vi.spyOn` (ver §11). V8 coverage AST-based + `ignoreEmptyLines` removido + `experimentalAstAwareRemapping` removido (activo por defecto). **`pool: 'forks'` es el default en Vitest 4** — el flag en CLAUDE.md sigue siendo obligatorio para claridad, pero ya no es un workaround. **Node 25 gotcha**: Web Storage API enabled por defecto rompe tests que asumen `localStorage === undefined` — usar `NODE_OPTIONS=--no-webstorage` (irrelevante para `environment: 'node'`, relevante si añades Edge runtime tests). **Harness real WS (PR-A/B/C #388/389/390)**: `ws-test-harness.ts` canónico — ver §4.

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

### 2.1 Experimental: `viteModuleRunner: false` (Vitest 4.1)

Permite correr tests con `import` nativo de Node.js, sin la capa de transformación de Vite. Solo compatible con `pool: 'forks'` o `pool: 'threads'`.

**Cuándo usarlo en CryptoDuels**: el worker no usa `import.meta.env` ni aliases de Vite. Si el proyecto no tiene transforms personalizados, activar esta opción reduce startup latency. **No activar** si se añaden tests de Edge runtime (que necesitan jsdom o `import.meta.env`).

**Restricciones**: no `import.meta.env`, no aliases, no plugins Vite, no istanbul (usar v8 — ya es el default). `vi.mock`/`vi.hoisted` siguen funcionando via Node Module Loader API (Node >= 22.15). `vi.resetModules()` no puede invalidar el cache ES modules en este modo.

**Config y ejemplo de setup condicional de containers**: ver `references/vitest-examples.md` (sección viteModuleRunner).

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
El servidor despacha el nonce frame inmediatamente al abrirse la conexión. Si registras el listener de `message` DESPUÉS del `await openClient(...)`, el frame puede llegar antes de que lo captures.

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

**Gotcha 2 — `closeClient` ≠ cleanup del servidor completo:**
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
| `duelCreator`, `duelState` | `{}` vacio | Ídem. |

**Anti-pattern eliminado (engram #1368):** No reimplementes el close handler localmente con `wireCloseHandler` / `simulateCloseHandler`. Ese patrón sólo valida el helper, no el código de producción, y el drift pasa desapercibido. Usa `bootWsHarness` + `connectAndAuth` + `closeAndAwaitServerSide`.

### 4.4 Por qué NO usar `vitest-websocket-mock` / `mock-socket` en el worker

`vitest-websocket-mock` y `mock-socket` implementan el **browser API** (`globalThis.WebSocket`). El worker usa el módulo `ws` de Node con API distinta (`wss.clients`, `WebSocket.terminate()`, `pong` event). No son compatibles. Reservarlas para tests del **frontend** — ver `websocket-client-react`.

**See `references/vitest-examples.md` for broadcast and upgrade-rejection test examples.**

## 5. Fake Timers — Key Rules

```typescript
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); }); // ALWAYS restore
```

**Sync vs. async — usa el que corresponda:**
- `vi.advanceTimersByTime(ms)` (sync) — correcto cuando los callbacks del timer son síncronos (e.g. heartbeat `ping`, `terminate`, token bucket). Los tests de `heartbeat.test.ts` y `rate-limiter.test.ts` del worker usan la versión sync correctamente.
- `vi.advanceTimersByTimeAsync(ms)` (async) — **obligatorio** cuando los callbacks devuelven `Promise` (e.g. saga tick, matchmaking tick que llama `await queue.tryMatch()`). Si usas sync con un callback async, las promesas no se resuelven dentro del avance.

**`vi.setTimerTickMode('nextTimerAsync')` (Vitest 4.1 — sinon/fake-timers v15)** — resuelve el problema de unhandled rejections cuando un callback async lanza dentro de `advanceTimersByTimeAsync`. Actívalo si necesitas que timers avancen automáticamente al resolverse promesas, sin `advanceTimersByTimeAsync` manual. **Ver ejemplo en `references/vitest-examples.md`.**

- Heartbeat: advance 30_000ms → check `ws.ping` called (sync — callback es síncrono)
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

**See `references/vitest-examples.md` for HeartbeatManager examples. MatchmakingEngine template completo: `references/vitest-examples-fixtures-and-scenarios.md`.**

## 6. BigInt Assertions

viem returns `BigInt` for all uint256/uint128 values.

```typescript
expect(balance).toBe(50_000_000n);          // literal BigInt
expect(balance).toEqual(BigInt('50000000')); // from string
```

Custom `toBeBigInt` matcher and JSON serialization test patterns: **see `references/vitest-examples-fixtures-and-scenarios.md`.**

## 7. Duel State Fixtures

Use factory functions: `pendingDuel(overrides?)`, `activeDuel(overrides?)`, `resolvedDuel(winner, overrides?)`, `cancelledDuel(overrides?)`, `playerFixture(address?, overrides?)`.

Full implementations in `test/fixtures/duels.ts`: **see `references/vitest-examples-fixtures-and-scenarios.md`.**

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
it('real Redis pair', { tag: ['integration'] }, async () => { /* ... */ });
describe.concurrent('matchmaking queue', { tag: ['unit'] }, () => { /* ... */ });
```

`describe.concurrent` is safe ONLY for stateless unit tests — NEVER for tests sharing a real WS server.

**Filter syntax (Vitest 4.1)** — operadores lógicos y wildcards:

```bash
pnpm vitest run --tags-filter="unit"                   # solo unit
pnpm vitest run --tags-filter="unit && !slow"          # unit excluyendo lentos
pnpm vitest run --tags-filter="integration || e2e"    # integración o e2e
```

**`matchesTags(tags[])` (desde 4.1.1)** — útil para saltarse setup costoso (levantar container Redis) cuando los tests con `integration` tag no están incluidos en el filter:

```typescript
// vitest.global-setup.ts
import { matchesTags } from 'vitest/node';

export default async function ({ provide }) {
  if (!matchesTags(['integration'])) return; // skip container si no hay tests de integración
  const container = await new RedisContainer().start();
  provide('redisUrl', container.getConnectionUrl());
  return async () => container.stop();
}
```

## 10. Testing Error Scenarios — Summary

| Scenario | Pattern |
|---|---|
| Custom error type | `.rejects.toThrow(PlayerNotFoundError)` |
| Contract revert | `mockRejectedValue(new Error('ContractFunctionExecutionError...'))` |
| Invalid WS JSON | `client.send('not-valid-json')` → `vi.waitFor(() => CLOSED)` |
| VRF timeout | `vi.useFakeTimers()` → advance 5min → check status === 'CANCELLED' |

**Full implementations: `references/vitest-examples-fixtures-and-scenarios.md`.**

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
| `wireCloseHandler` / `simulateCloseHandler` local | Valida el helper, no el código real — drift no detectado | Usar `bootWsHarness` + `connectAndAuth` (engram #1368) |
| `vi.fn()` para `sessions` en tests de close handler | Identity check `sessions.get(addr) === ws` siempre falla con stub | Pasar `SessionManager` real a `buildHarnessDeps` |
| `await closeClient(client)` antes de assert cleanup | Cliente cerrado ≠ servidor terminó su chain `.then(.then)` | Usar `closeAndAwaitServerSide(client, serverSide)` |
| Listener `message` registrado después de `await openClient` | Nonce frame llega antes del listener — timeout flaky | Registrar listener ANTES de open (usar `readFirstMessage` en paralelo) |
| `vi.advanceTimersByTime` con callbacks async (sagas, redis) | Promesas no se resuelven dentro del avance — asserts fallan | Usar `vi.advanceTimersByTimeAsync`; sync es correcto solo para callbacks síncronos |
| `vi.restoreAllMocks()` para limpiar automocks (Vitest 4) | Automocks ya no son afectados — solo restaura `vi.spyOn` spies | Llamar `vi.clearAllMocks()` o `vi.resetAllMocks()` para automocks |
| `test.sequential` (Vitest 4) | API deprecated — ya no se garantiza el orden en futuros releases | Usar `{ concurrent: false }` en el test individual para overridear herencia |
| `sequential` option en Vitest 5 beta | Removido completamente en v5.0.0-beta.2 | Migrar a `{ concurrent: false }` antes de subir a v5 |
| `experimental.viteModuleRunner: false` con `pool: 'vmThreads'` | Incompatible — solo funciona con `forks` o `threads` | Mantener `pool: 'forks'` (ya es el default correcto) |
| `coverage.ignoreEmptyLines` o `coverage.experimentalAstAwareRemapping` en config | Opciones removidas en Vitest 4 — build falla | Eliminar ambas opciones; AST remapping activo por defecto |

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
| **Shared WS test harness (canónico)** | `apps/worker/src/__tests__/factories/ws-test-harness.ts` |
| Config viteModuleRunner, mock factories viem, WS harness, fake timers | `references/vitest-examples.md` |
| BigInt assertions, fixtures, async leak setup, tags, error scenarios, MatchmakingEngine template | `references/vitest-examples-fixtures-and-scenarios.md` |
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
