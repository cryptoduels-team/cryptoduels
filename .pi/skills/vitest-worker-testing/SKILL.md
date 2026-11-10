---
name: vitest-worker-testing
description: >-
      Vitest 5.0+ testing patterns for CryptoDuels backend. Vitest 5.1:
      --last-failed, --since-last-run, testCase.attempts(), vi.waitFor message,
      node:timers fake timers. pool:forks, viem/ws mocking (nunca mockeados),
      BigInt assertions, duel fixtures, async leak detection, Redis integration
      (vi.fn() factories, testcontainers). Stryker ^10.1.1: vitest runner fixes,
      poolOptions nativo, mutant duration. fast-check 4.10.2 fake-timer compat.
      Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers,
      pool:forks, BigInt assertions, duel fixture, heartbeat test, redis test,
      stryker, mutation testing, fast-check, property-based testing,
      last-failed, since-last-run, testCase.attempts().
trigger: "cuando se escriben o depuran tests del worker Node.js con Vitest"
scope: backend
auto_invoke:
  - "Writing or debugging worker tests with Vitest"
  - "Mocking viem clients or contract interactions in tests"
  - "Mocking ws WebSocket server or connections in tests"
  - "Testing heartbeat, queue timeouts, or reconnect with fake timers"
  - "Writing duel lifecycle or matchmaking tests"
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/vitest-examples.md` — implementaciones concretas (mock factories, WS server setup, fixture factories, templates completos).
> - `references/redis-testing.md` — patrones Redis: ioredis-mock vs testcontainers, `vi.hoisted` Cluster mock, `globalSetup` con `provide`/`inject`, MatchmakingQueue/NonceManager/RateLimiter completos.
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-11-10. **Node 24** — pnpm 12.5.1, TypeScript 7.0.2, Vitest 5.0.1 (repo pin), upstream latest 5.1.0 (2026-11-02, [releases](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)). fast-check **^4.10.2** (repo pin ^4.10.1, 4.10.2 patch aplica sobre pin). Stryker **^10.1.1** (repo pin ^10.0.0, 10.1.1 release). V8 coverage AST-based. ioredis latest **6.0.0** (sin drift).
>
> **Fixes notables por release upstream** (5.0.1 ya está incluido en la versión resuelta del repo; 5.0.2/5.0.3/5.0.4/5.0.5 NO activos hasta bump):
> - **5.0.1 — ACTIVO en el repo** ([v5.0.1](https://github.com/vitest-dev/vitest/releases/tag/v5.0.1)): UI trace improvements, fakeTimers `queueMicrotask`/`nextTick` fix, trace UI layout (#11189/#11190), `vitest list` exit code (#11145/#11146), automock prototype fix (#11195), false import resolution (#11196), cache metadata cleanup (#11196), `toMatchAriaSnapshot` return value fix (#11208), deepMerge prototype handling (#11215), deprecated `deps.optimizer.web` warning (#11214), `--allow-threads` CLI flag.
> - **5.0.2 — NO activo hasta bump** ([v5.0.2](https://github.com/vitest-dev/vitest/releases/tag/v5.0.2)): detect-async-leaks ignora handles de `process.stdio` (#11333), bind `process` si global sobrescrito (#11343), hanging-process reporter usa entrypoint ESM (#11316), reporters manejan `createReport` concurrente (#11278), spy stack overflow con `Set.prototype.add` (#11299), `toMatchObject` con asymmetric matchers (#11100), jsdom Request con Blob body en jsdom 28+ (#11295).
> - **5.0.3 — NO activo hasta bump** ([v5.0.3](https://github.com/vitest-dev/vitest/releases/tag/v5.0.3), 2026-09-30): `result.status` aislado entre `repeats` runs (#11218) — protege anti-flaky con `--repeats` (útil para heartbeat tests); no retry cuando `test.fails` espera falla (#11219); cache key generators con scope por project.
> - **5.0.4 — NO activo hasta bump** ([v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4), 2026-10-12): `fsModuleCache` habilitado por defecto (performance cache, safe sin config); `--changed` flag para CI incremental (ideal para pipeline del worker); `--cache-deps` experimental; trace viewer con fit/zoom; UI theme experimental; contadores de tests con `--changed`; `CACHEDIR.TAG` auto-generated.
> - **5.0.5 — NO activo hasta bump** ([v5.0.5](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5), 2026-10-15): `fs.deny` mantiene api token file por defecto; `--changed` ahora soporta quoted file names; async leak detector skip builtin loading (reduce false positives); hook cleanups se ejecutan cuando un hook posterior falla; mocks de archivos terminados se liberan correctamente; `process.kill()` cancela tests corriendo con `--force-exit`.
>
> **Vitest 5.0.0 (stable)** ([v5.0.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0)): async assertions must be awaited, `vi.when()`, `clearMocks: true` default, `[reporters]` output to `.vitest/` dir, duration breakdown as percentages, support nested projects, shared Vite server, `parseSpecifications` promoted out of experimental, `clearCache` promoted out of experimental, @sinonjs/fake-timers con Temporal mocking, htmlescape() removed.
>
> **Vitest 4→5 breaking (ya aplicado al repo; mismo release [v5.0.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0)):** `poolOptions` removido (top-level), `VITEST_MAX_WORKERS` unifica `VITEST_MAX_THREADS`/`VITEST_MAX_FORKS`, `singleFork` → `maxWorkers: 1, isolate: false`, **acceder a un export no mockeado ahora LANZA** (fix: spread `importOriginal()`), Tinypool eliminado, `vi.mock()` strict importers, `vi.spyOn()` strict, `vi.doMock()` importers required, webdriverio removed, `--browser` removed, `@vitest/runner` inlined.

# Vitest Worker Testing — CryptoDuels

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible*.

- **Nunca** `vi.mock('ioredis')`, `vi.mock('viem')`, `vi.mock('wagmi')`, de un módulo propio (`@/...`, rutas relativas) ni de `logger`. Sustituyen el producto por una afirmación sobre el producto.
- Storage real: el tier `*.wire.test.ts` ya existe en este repo (`apps/worker/vitest.integration.config.ts`: Memurai/Redis local, servicio real en CI, DB 15, `maxWorkers: 1`, `isolate: false`). Si no puedes usar el real, la respuesta es una **costura en producción** (cliente/reloj/logger inyectados), no un fake en el test.
- `ioredis-mock` está prohibido: reimplementa semántica que no reproduce concurrencia, pipelines ni Lua — justo lo que hay que probar en matchmaking, nonce queue e idempotencia.
- Money paths (deposit, withdraw, creación/resolución de duelo, fee split, nonce queue) se prueban a nivel wire, con su caso de idempotencia y su caso de fallo con estado intacto.
- Gate: `pnpm test:hygiene`; KPIs con `pnpm test:hygiene:report`.

## 1. Why Vitest over Jest/Mocha

| Criterion | Vitest 5.0+ | Jest | Mocha |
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
    detectAsyncLeaks: true,       // async_hooks-based leak detection — see §8 (Vitest 5.0.5: skip builtin loading, hook cleanup guarantee)
    clearMocks: true,             // Vitest 5.0+ default — reset mocks/spies/timers before each test
  },
});
```

**`pool: 'forks'` is mandatory** — el `ws.Server` bindea puertos. Sin process isolation, los test files paralelos comparten el mismo event loop de Node.js y las instancias `ws` se filtran entre archivos. Además, `pool: 'forks'` es necesario porque varios componentes del worker usan APIs de proceso (`process.chdir`, signal handlers para graceful shutdown) que NO están disponibles en `worker_threads`. El tradeoff es ~10-20% más lento que `threads`, aceptable para el tamaño del worker.

**`singleFork: true` removido** → `maxWorkers: 1, isolate: false`. Útil para debug local de un test file específico, NUNCA en CI.

Run commands:
```bash
npx vitest --pool=forks              # Default: watch mode
npx vitest run                       # CI: single pass, no watch
npx vitest --reporter=agent          # AI-friendly output (reduced noise)
npx vitest run --coverage            # With coverage report
npx vitest run --allow-threads       # Vitest 5.0.1+ allow Web Workers (if needed)
npx vitest run --changed=main        # Vitest 5.0.4+: CI incremental — solo tests afectados desde main (5.0.5: quoted filenames handled)
npx vitest run --cache-deps          # Vitest 5.0.4: experimental cache para dependency resolution
npx vitest run --last-failed         # Vitest 5.1.0: solo tests que fallaron en run anterior
npx vitest run --since-last-run      # Vitest 5.1.0: tests afectados desde última run (git diff)
```

## 3. viem — se sustituye el wire, no el módulo (T1)

`vi.mock('viem')` está **prohibido**: sustituye el cliente que es parte del sistema bajo prueba y rompe la cadena de decorators internos (`.extend(...)`) y los tipos derivados. Lo que sí es legítimo es un **doble de transporte** en el borde: un objeto que implementa la misma superficie del cliente y devuelve respuestas de wire, inyectado como dependencia.

Pattern (doble de transporte, no mock de módulo):
- `createMockPublicClient(overrides?)` → factory con `readContract`, `simulateContract`, `waitForTransactionReceipt`, `watchContractEvent`, `getBalance` todos como `vi.fn()`
- `createMockWalletClient(overrides?)` → factory con `writeContract`, `sendTransaction`, `signMessage` como `vi.fn()`
- Para `watchContractEvent`: capturar el callback `onLogs`, luego llamarlo para simular eventos (incluye `eventName`, `address`, `blockNumber`, `transactionHash`, `logIndex` para idempotencia)
- Para `simulateContract`: `.mockRejectedValue(new Error('...RevertReason()'))` para probar rutas de revert

### Si necesitas respuestas controladas del RPC

No se mockea el módulo. Dos opciones, en este orden:

1. **Fork de cadena** (anvil/Hardhat) con los contratos desplegados: el cliente viem es real y las respuestas salen de una EVM real. Es el tier exigido para money paths.
2. **Inyectar el cliente** (costura en producción) con el doble de transporte de §3: solo para casos que un fork no puede provocar (timeout de RPC, revert raro, respuesta malformada).

El spread de `importOriginal()` no es una alternativa: aunque Vitest lo permita, sigue siendo un mock de módulo y queda fuera del estándar. `ioredis` cae en la misma regla: se usa el Redis real del tier wire.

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

- Use `vi.advanceTimersByTimeAsync(ms)`, NOT `vi.advanceTimersByTime(ms)` — the async version resolves promise-based timer callbacks correctly
- Heartbeat: advance 30_000ms → check `ws.ping` called → advance 5_000ms more → check `ws.terminate`
- Queue timeout: advance 60_000ms → check `queue.size() === 0`
- **Vitest 5 fakeTimers** usa `@sinonjs/fake-timers` con soporte para Temporal API mocking (si se necesita). Vitest 5.0.1 fix: `queueMicrotask` y `nextTick` se fuerzan a no-fake con `toNotFake` — evita race conditions en timers asíncronos. Vitest 5.1.0 extiende fakeTimers a `node:timers` y `node:timers/promise` nativos.
- **fast-check 4.10.2** fix: fake-timer compatibility en timeout y interrupt plugins ([v4.10.2](https://github.com/dubzzz/fast-check/releases/tag/v4.10.2)). Relevant para tests del worker que usan fake timers con fast-check property-based testing (heartbeat, reconnect tests con `fc.assert` + `fc.asyncProperty`). Sin este fix, los plugins de fast-check podían interferir con `vi.useFakeTimers()` causando falsos positivos en tests de timing del worker. Para el worker (heartbeat, queue timeouts, reconnect), los patrones clásicos siguen vigentes.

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

## 8. Async Leak Detection

El worker abre WS servers, conexiones Redis y interval timers. Tests deben limpiar:

```typescript
// test/setup.ts
afterEach(async () => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.clearAllTimers();
});
```

**`detectAsyncLeaks: true`** usa `async_hooks` internamente para reportar resources async sin cerrar al final de cada test file. Combinable con `--detect-async-leaks` CLI. CryptoDuels lo activa por defecto en `vitest.config.ts`.

**`pool: 'forks'`** asegura aislamiento por proceso. Si un test file cuelga en `vitest run`, el culpable es un handle sin cerrar en ese archivo. Estrategia:
1. `afterAll` cleanup para cada recurso abierto en `beforeAll`
2. `AbortController` para que tests puedan cancelar código de producción limpiamente

### `aroundEach` para wrappers contextuales (AsyncLocalStorage, tracing, transactions)

`aroundEach`/`aroundAll` — para casos donde el test debe ejecutarse **dentro** de un contexto (no antes/después). Caso CryptoDuels: el worker usa `AsyncLocalStorage` para propagar `correlationId` y `playerId` desde el WS message handler hasta el operator tx logger.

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

### Vitest 5.0.5 — Features/Fixes relevantes para el worker

Vitest 5.0.5 ([v5.0.5](https://github.com/vitest-dev/vitest/releases/tag/v5.0.5), 2026-10-15) introduce mejoras en estabilidad de CI y behavior de leaks:

| Fix | Impacto en worker |
|---|---|
| Skip builtin loading in async leak detector | Menos false-positivos en `detect-async-leaks` cuando Node.js internals están activos (relevante para los WS server tests que levantan conexiones) |
| Run hook cleanups when a later hook fails | Garante que `afterEach` cleanup (timers, Redis quit, WS close) se ejecute incluso si un `it()` falla — previene leak accumulation en suites largas |
| Release mocks of finished test files | Los mocks de `vi.fn()` se liberan al terminar el test file — importante con `pool: 'forks'` para evitar memory buildup en suites grandes |
| Abort all running tests on cancel (con `--force-exit`) | Cuando CI cancela un job, todos los tests corriendo se abortan limpiamente — previene hangs en CI |
| Handle quoted file names in `--changed` | El flag `--changed` ahora maneja correctamente nombres de archivo con espacios — relevante si hay tests con nombres especiales |
| Keep vite default fs.deny with api token file | El worker no toca archivos con tokens API, pero esta mejora previene accidentalmente que `fs.deny` bloqueé archivos de config de CI |

### Vitest 5.0.3/5.0.4 — Features relevantes para el worker

#### `--changed` para CI incremental (5.0.4)
El flag `--changed` ejecuta solo los tests afectados por cambios en archivos del proyecto. Ideal para CI incremental del worker en GitHub Actions:

```bash
# Solo tests que toquen archivos modificados desde main
npx vitest run --changed=main
```

Reduce tiempo de CI para PRs pequeños del worker sin sacrificar cobertura. Combinable con `--reporter=agent` para output limpio.

#### `result.status` aislado entre `repeats` (5.0.3)
`test.fails` con `--repeats` ya no comparten `result.status` entre runs (#11218). Además, 5.0.3 no retry cuando `test.fails` espera una falla (#11219). Protege tests anti-flaky como heartbeat con `--repeats 3` que verifican timing behavior.

#### `fsModuleCache` por defecto (5.0.4)
`fsModuleCache` está habilitado por defecto en 5.0.4 — mejora performance de cache de módulos sin necesidad de config explícita. Safe sin cambios de config. `CACHEDIR.TAG` se genera automáticamente en el directorio de cache.

### Vitest 5.0.2 — Fixes relevantes para el worker

Vitest 5.0.2 ([v5.0.2](https://github.com/vitest-dev/vitest/releases/tag/v5.0.2)) incluye varios fixes que impactan directamente los tests del worker:

| Fix | Issue | Impacto en worker |
|---|---|---|
| `detect-async-leaks` ignora handles de `process.stdio` | [#11333](https://github.com/vitest-dev/vitest/issues/11333) | **CRÍTICO** — El worker abre WS servers, Redis, signal handlers. Este fix previene false-positivos de leaks cuando `process.stdout`/`process.stderr` handles están activos durante tests. Sin este fix, los tests del worker reportaban leaks falsos de `process.stdout`/`process.stderr`. |
| Bindea `process` si global sobrescrito | [#11343](https://github.com/vitest-dev/vitest/issues/11343) | Importante si el worker o sus deps reemplazan `global.process` (ej. para interceptar console/exit). Los mocks de `process` ya no rompen `detect-async-leaks`. |
| Spy stack overflow con `Set.prototype.add` | [#11299](https://github.com/vitest-dev/vitest/issues/11299) | Los tests WS usan `spyOn` para `ws.on`, `ws.ping`, `ws.terminate`. Sin este fix, tests con múltiples spys en el mismo objeto colgaban. |
| Reporters manejan `createReport` concurrente | [#11278](https://github.com/vitest-dev/vitest/issues/11278) | Relevante para CI: `vitest run --reporter=agent` y `--reporter=verbose` concurrentes no crash. |
| Hanging-process reporter usa entrypoint ESM | [#11316](https://github.com/vitest-dev/vitest/issues/11316) | El reporter hanging-process ahora funciona con ESM correctamente. Mejora la legibilidad de hangs en CI. |

**`detect-async-leaks` + worker**: El worker usa `detectAsyncLeaks: true` (config line 14). Antes de 5.0.2, los tests del worker podían reportar "async leak" por `process.stdout`/`stderr` handles que se mantienen abiertos. Con 5.0.2, estos handles se ignoran automáticamente, eliminando noise en los reports de leaks y permitiendo detectar leaks reales (WS connections no cerradas, Redis clients no quit, interval timers no cleared).

**Recomendación**: actualizar a Vitest 5.0.2 en `apps/worker/package.json` para beneficiarse de estos fixes sin cambios de código.

### File-scoped fixtures

`test.extend('db', { scope: 'file' }, () => createDatabase())` crea la fixture una vez por archivo. Reemplaza patrones `beforeAll/afterAll` con cleanup ordenado vía `onCleanup`. Ideal para `keyPrefix` Redis isolated por file (ver §12) o un único `wss` por file que se reutiliza entre `it`. Scope `'worker'` (compartido entre archivos del mismo worker pool) NO aplica a CryptoDuels porque `pool: 'forks'` aísla cada file en su propio proceso.

### Vitest 5.1.0 — FEATURES (NO ACTIVE HASTA BUMP)

[Vitest 5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) (2026-11-02) introduce features relevantes para el worker:

| Feature | Impacto en worker |
|---|---|
| `--last-failed` flag | Ejecutar solo tests que fallaron en run anterior — ideal iteración rápida en desarrollo del worker antes de `--changed` en CI |
| `--since-last-run` flag | Ejecutar tests afectados desde última run — similar a `--changed` pero basado en git diff, útil para CI incremental en repos con múltiples branches |
| `testCase.attempts()` (per-retry result) | Acceder al attempt actual en tests con `--repeats` — útil para heartbeat tests que verifican timing behavior con repeats |
| `vi.waitFor`/`vi.waitUntil` con `message` option | Mejora DX en tests WS: mensajes de error claros cuando `waitFor` falla al esperar conexión o mensaje |
| Fake timers para `node:timers` y `node:timers/promise` | Extiende fakeTimers a timers nativos de Node — relevante si el worker usa `node:timers/promise` para intervalos con `setTimeout` nativo (heartbeat, reconnect backoff) |
| Trace View estable por defecto | Solo guarda traces en fallos — reduce disk I/O en CI del worker. Capture aria snapshot disponible para trace view |

**Recomendación**: bump a `vitest@^5.1.0` cuando se necesiten `--last-failed` (CI iterativo) o fake timers para `node:timers`/`node:timers/promise`. No urgente — estas features son complementarias, no correctivas.

## 9. Test Tags and Filtering

```typescript
it('matches two players', { tag: ['unit'] }, async () => { /* ... */ });
describe.concurrent('matchmaking queue', { tag: ['unit'] }, () => { /* ... */ });
```

`describe.concurrent` is safe ONLY for stateless unit tests — NEVER for tests sharing a real WS server.

> **Global concurrency limit**: `pool: 'forks'` + `describe.concurrent` tiene global concurrency limit restaurado (backport [#10992](https://github.com/vitest-dev/vitest/pull/10992)). Esto previene race conditions de recursos concurrentes entre test files que corrían paralelos en forks — directo impacto en los tests de matchmaking y VRF del worker.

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
| `@fast-check/vitest-v4` package | 404 — package no longer exists as separate npm package | Use `fc.assert` + `fc.property`/`fc.asyncProperty` from `fast-check` directly (`fc.assertProperty` does not exist in fast-check 4.10.x) |
| Missing `afterAll(engine.stop)` | Interval keeps firing after test ends, logs noise | Always stop engines/intervals in `afterAll` |
| `globals: true` in config | Implicit globals hide import errors | Use `globals: false`, import explicitly |
| `vi.mock('viem', () => ({ ... }))` sin spread | Vitest 4 LANZA al importar export no listado | Spread `...await importOriginal()` siempre |
| `vitest-websocket-mock` para tests del worker | mock-socket implementa solo browser API, falla con `ws` lib | Usar `ws.Server` real en puerto random |
| `als.run()` envolviendo `vi.fixture` | Contexto AsyncLocalStorage se pierde antes del test body | Usar `aroundEach` o `AsyncResource.bind()` |
| `provide({ container })` con instancia compleja | Solo serializable cruza el boundary `provide`/`inject` | Pasar URL/string, NO instancia |
| `singleFork: true` (Vitest 3 syntax) | Opción removida en Vitest 4/5 | `maxWorkers: 1, isolate: false` |
| `wireCloseHandler` / `simulateCloseHandler` local | Valida el helper, no el código real — drift no detectado | Usar `bootWsHarness` + `connectAndAuth` (engram #1368) |
| `vi.fn()` para `sessions` en tests de close handler | Identity check `sessions.get(addr) === ws` siempre falla con stub | Pasar `SessionManager` real a `buildHarnessDeps` |
| `await closeClient(client)` antes de assert cleanup | Cliente cerrado ≠ servidor terminó su chain `.then(.then)` | Usar `closeAndAwaitServerSide(client, serverSide)` |
| Listener `message` registrado después de `await openClient` | Nonce frame llega antes del listener — timeout flaky | Registrar listener ANTES de open (usar `readFirstMessage` en paralelo) |

## 12. Redis Integration Testing — Resumen

El worker usa Redis para matchmaking queues, nonce management, rate limiting y player state. Dos estrategias por tier de test:

| Contexto | Estrategia | Por qué |
|---|---|---|
| CI (GitHub Actions free tier) | `vi.fn()` factories (patrón canónico del worker) | Sin dependencia externa, fast, in-process |
| Tests locales de integración | Real Redis via `testcontainers` | Captura race conditions y atomicidad Lua |

**`ioredis-mock` eliminado**: el paquete no soporta ioredis v6 (último release apunta a v5). El worker usa `vi.fn()` factories para mockear Redis en unit tests (ver `dependency-injection-node` para patrón DI). Para testcontainers, ver `references/redis-testing.md`.

**Patrón crítico**: cada test obtiene un `keyPrefix` único (`randomUUID().slice(0,8)`) para prevenir cross-test contamination — funciona tanto en `ioredis-mock` como en real Redis. Con `pool: 'forks'`, además, cada test file está en su proceso, evitando colisión cross-file.

**test.extend + scope: 'file'** pattern: usar `test.extend('redis', { scope: 'file' }, ...)` con `onCleanup` para reemplazar `beforeEach`/`afterEach` boilerplate.

**Vitest + parallelism gotcha**: con `globalSetup` arrancando un container compartido, usar `provide('redisUrl', ...)` + `inject('redisUrl')` para cruzar el boundary — solo serializable data (URL string), NO instancias. Un `beforeAll` que dropea/flushea afecta otros suites todavía corriendo en paralelo.

**`ioredis-mock` eliminado** (no soporta v6) — el worker usa `vi.fn()` factories para unit tests. Para testcontainers (real Redis), ver `references/redis-testing.md`.

## 13. Stryker Mutation Testing — Avanzado

Stryker (^10.0.0) integrado en worker para mutation testing con ≥75% coverage en logica critica (matchmaking, VRF handler, operator nonce). Stryker 10 requiere Node >=22 (ya cumplido), soporta Babel 8 y mutant filtering nativo.

### Diff-scoped mutation testing

Stryker 10.0.0 soporta `--testFiles` para ejecutar mutation tests solo sobre archivos que cambiaron respecto a `main`. Ideal en CI para no hacer mutation testing full en cada PR.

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

Stryker 10.0.0 ejecuta mutation tests solo sobre tests relacionados con el codigo mutado (usa coverage para mapear mutation → test).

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

### Stryker 10.1.1 — FEATURES (NO ACTIVE HASTA BUMP)

[Stryker 10.1.1](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.1.1) añade features relevantes para el worker:

| Feature | Impacto en worker |
|---|---|
| `vitest-runner: report test locations` | Los reports de Stryker ahora incluyen ubicaciones exactas de tests — facilita debug de mutantes que pasan |
| `vitest-runner: report mutant collection failures` | Stryker reporta fallos reales de recolección de mutantes — evita silenciar problemas de coverage |
| `vitest-runner: support vitest pool options` | Soporta `poolOptions` nativamente — permite configurar `maxWorkers: 1, isolate: false` desde Stryker config para tests de WS/Redis |
| `vitest-runner: do not select tests whose name only starts with filtered name` | Fix: filtrado de tests por nombre no coincide prefix-match — evita ejecutar tests no deseados |
| `core: prevent test runners racing to populate shared caches` | Fix de race condition en test runners concurrentes — relevante con `concurrency: '50%CPUT'` |
| `core: report mutant duration` | Stryker reporta duración de cada mutante — útil para perfilar tests lentos en mutation suite |

**`poolOptions` nativo**: con Stryker 10.1.1 puedes configurar pool options directamente en `stryker.config.mjs`:
```javascript
Object.assign(config, {
  testRunner: 'vitest',
  vitest: {
    poolOptions: {
      forks: {
        maxWorkers: 1,  // necesario para tests WS/Redis reales
        isolate: false,
      },
    },
  },
});
```

Recomendación: bump a `@stryker-mutator/core@^10.1.1` y `@stryker-mutator/vitest-runner@^10.1.1` para usar poolOptions nativo (evita workarounds en config).

### Performance tip

Con `pool: 'forks'`, Stryker lanza un proceso por test file. Configurar `concurrency: '50%CPUT'` en vez de un numero fijo de workers ajusta automaticamente segun el CPU disponible del CI runner.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/14-fast-check-property-based-testing.md`](references/14-fast-check-property-based-testing.md): 14. fast-check Property-Based Testing, 15. Biome — Lint & Rule Enforcement en Tests, 16. Vitest 5 — Migración completada, 17. Reference Map, 12. Anti-Pattern: Dynamic Imports Inside Tests (added 2026-08-29).