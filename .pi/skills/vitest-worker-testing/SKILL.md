---
name: vitest-worker-testing
description: >-
      Vitest 5.1 testing patterns for CryptoDuels backend. Vitest ^5.1.0 activo:
      --last-failed, --since-last-run, attempts() por retry/repeat, vi.waitFor
      message, node:timers fake timers. Los 4 configs reales (worker +
      worker-golden projects, integration/wire tier, property), clearMocks:false
      y thresholds 83/74/84/84. pool:forks, viem/ws nunca mockeados, BigInt
      assertions, duel fixtures, async leak detection, Redis real (Memurai/DB 15,
      maxWorkers 1, isolate true). Stryker ^10.1.1: perTest forzado, vitest.related,
      break=100, mutant duration. fast-check ^4.10.2: plugin API y deprecaciones.
      Triggers on vitest, test.ts, spec.ts, viem mock, ws mock, fake timers,
      pool:forks, BigInt assertions, duel fixture, heartbeat test, redis test,
      wire test, stryker, mutation testing, fast-check, property-based testing,
      last-failed, since-last-run, attempts(), clearMocks, projects, thresholds.
trigger: "cuando se escriben o depuran tests del worker Node.js con Vitest"
scope: backend
verified: 2026-11-17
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
> - `references/redis-testing.md` — patrones Redis: doble inyectado (unit) vs Redis real Memurai/CI (wire), `globalSetup` con `provide`/`inject`, MatchmakingQueue/NonceManager/RateLimiter completos.
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-11-24. **Node 24** — pnpm 12.5.1, TypeScript 7.0.2. Versiones **activas** en el repo (no hay "pendiente de bump": el bump ya ocurrió). Columnas: `Repo` = pin declarado; `Lockfile` = la versión instalada hoy; `Último stable` = el que un `pnpm update`/install nuevo resolvería dentro del caret:
>
> | Paquete | Repo | Lockfile | Último stable | Fuente primaria |
> |---|---|---|---|---|
> | vitest + @vitest/coverage-v8 | ^5.1.0 (`apps/worker/package.json:65`, `:59`) | 5.1.0 (`pnpm-lock.yaml`) | 5.1.1 (2026-11-17) | [npm latest](https://registry.npmjs.org/vitest/latest) · [releases](https://github.com/vitest-dev/vitest/releases) |
> | @stryker-mutator/core + vitest-runner | ^10.1.1 (`:55`, `:56`) | 10.1.1 | 10.1.1 | [CHANGELOG 10.1.0/10.1.1](https://github.com/stryker-mutator/stryker-js/blob/master/CHANGELOG.md) |
> | fast-check | ^4.10.2 (`:60`) | 4.10.2 (`pnpm-lock.yaml`) | 4.11.0 (2026-11-21) | [v4.11.0](https://github.com/dubzzz/fast-check/releases/tag/v4.11.0) |
> | @biomejs/biome | 2.6.6 (root `package.json:9`) | 2.6.6 | 2.6.8 (patch) | [npm latest](https://registry.npmjs.org/@biomejs%2Fbiome/latest) |
>
> **Vitest 5.1.1 (stable actual, 2026-11-17)** — no existe 5.2 ni 6.0: [npm latest](https://registry.npmjs.org/vitest/latest) · [releases](https://github.com/vitest-dev/vitest/releases). El caret `^5.1.0` lo recoge en la próxima actualización; el lockfile sigue en 5.1.0, así que nada del código cambia.
>
> **Seguridad — ya parcheado**: advisory [GHSA-82fw-gwwq-j7x9 / CVE-2026-84373](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) (vitest/@vitest/mocker, medium 5.9): path traversal vía redirect mock en dev server; fix en 4.1.11 y 5.0.0-rc.2. El worker corre 5.1.0 → fuera de rango afectado; sin acción, solo evidencia de por qué no retroceder la versión.
>
> **Vitest 5.0 → 5.1 (ACTIVO, `^5.1.0` en el repo)** ([v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0), 2026-11-02): `--last-failed` (#11558), `--since-last-run` (#11516), `attempts()` — resultado por retry/repeat (#11696 y "Expose per-retry/repeat attempt result"), `message` en `vi.waitFor`/`vi.waitUntil` (#11754), fake timers para `node:timers` y `node:timers/promise` (#10899), `Temporal.Instant`/`ZonedDateTime` en `vi.setSystemTime()`, trace view solo-en-fallos.
>
> **Vitest 5.0.0 (stable)** ([v5.0.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0)): async assertions deben esperarse, `vi.when()`, `clearMocks: true` por defecto (el worker lo desactiva a propósito — §2), `[reporters]` a `.vitest/`, duration breakdown, projects anidados, `parseSpecifications`/`clearCache` promovidos, `@sinonjs/fake-timers` con Temporal, `htmlescape()` eliminado.
>
> **Vitest 4→5 breaking (ya aplicado al repo; mismo release [v5.0.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0)):** `poolOptions` removido (top-level), `VITEST_MAX_WORKERS` unifica `VITEST_MAX_THREADS`/`VITEST_MAX_FORKS`, `singleFork` → `maxWorkers: 1, isolate: false`, **acceder a un export no mockeado ahora LANZA** (fix: spread `importOriginal()` — remedio técnico, no permiso: §3), Tinypool eliminado, `vi.mock()`/`vi.spyOn()` strict importers, webdriverio removed, `--browser` removed, `@vitest/runner` inlined.

# Vitest Worker Testing — CryptoDuels

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible*.

- **Nunca** `vi.mock('ioredis')`, `vi.mock('viem')`, `vi.mock('wagmi')`, de un módulo propio (`@/...`, rutas relativas) ni de `logger`. Sustituyen el producto por una afirmación sobre el producto.
- Storage real: el tier `*.wire.test.ts` ya existe en este repo (`apps/worker/vitest.integration.config.ts`: Memurai/Redis local, servicio real en CI, DB 15, `maxWorkers: 1`, `isolate: true` — la isolation se queda ON a propósito: con `isolate: false` los archivos de auth filtraban env a nivel de módulo entre sí, ver el comentario en `vitest.integration.config.ts:20-24`). Si no puedes usar el real, la respuesta es una **costura en producción** (cliente/reloj/logger inyectados), no un fake en el test.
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

## 2. Configs reales del worker — no hay un `vitest.config.ts` único

El worker tiene **cuatro** configs, cada una con su script. Cualquier cambio de método tiene que entrar en la config que corre ese tier, no en "el" config.

| Config | Script | `include` | Rasgo que manda |
|---|---|---|---|
| `vitest.config.ts` | `pnpm --filter worker test:run` | `src/**/*.test.ts`, `src/**/*.spec.ts`, `tests/**/*.test.ts` | dos projects: `worker` y `worker-golden` |
| `vitest.integration.config.ts` | `pnpm --filter worker test:integration` | `src/**/*.wire.test.ts` | Redis real, `maxWorkers: 1`, `isolate: true`, `testTimeout: 30_000` |
| `vitest.wire.config.ts` | `pnpm --filter worker test:wire` | `src/**/*.wire.test.ts` | misma familia, `detectAsyncLeaks: false`, 20 s; es la que invoca CI |
| `vitest.property.config.ts` | `pnpm --filter worker test:property` | `**/*.property.test.ts` | `passWithNoTests: false` (un glob vacío falla, no "PASS") |

```typescript
// apps/worker/vitest.config.ts — forma real (resumida; el archivo tiene los porqués)
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    clearMocks: false,       // NO el default de Vitest 5: los guards de production-leak afirman
                             // llamadas hechas en module-load, y clearMocks las borra
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        '**/*.test.ts', '**/*.spec.ts', '**/*.property.test.ts', '**/*.wire.test.ts',
        'test-support/**',     // dobles y harnesses: medir un mock no dice nada del código que sustituye
        'src/__tests__/**',    // factories del worker
        'src/index.ts',        // composition root: se verifica por E2E, no por unit
      ],
      thresholds: { statements: 83, branches: 74, functions: 84, lines: 84 }, // baseline − 2pp; solo suben
    },
    projects: [
      {
        test: {
          name: 'worker',
          pool: 'forks',
          environment: 'node',
          globals: false,
          include: ['src/**/*.test.ts', 'src/**/*.spec.ts', 'tests/**/*.test.ts'],
          exclude: ['**/*.wire.test.ts', '**/*.property.test.ts', 'tests/golden/**'],
          detectAsyncLeaks: true,
          setupFiles: ['./test/setup.ts'],
        },
      },
      {
        test: {
          name: 'worker-golden',
          pool: 'forks',
          include: ['tests/golden/**/*.test.ts'],
          testTimeout: 20_000,   // CPU-bound junto a web+contracts en turbo test:coverage
          detectAsyncLeaks: true,
          setupFiles: ['./test/setup.ts'],
        },
      },
    ],
  },
});
```

**`pool: 'forks'` es obligatorio** ([`vitest.config.ts`](../../../apps/worker/vitest.config.ts)) — el `ws.Server` bindea puertos. Sin isolation de proceso, los test files paralelos comparten event loop y las instancias `ws` se filtran entre archivos. Además, varios componentes usan APIs de proceso (`process.chdir`, signal handlers) que no existen en `worker_threads`. Coste: ~10-20 % más lento que `threads`.

**`clearMocks: false` es deliberado y está en las cuatro configs.** Si copias una config de otro repo con el default `true`, los tests de production-leak pasan a verde-falso. No lo "arregles".

**`singleFork: true` removido** → `maxWorkers: 1, isolate: false`. Útil para debug local de un archivo, NUNCA en CI (y en el wire tier ni siquiera local: ver el comentario de `isolate` en la config de integración).

Run commands (siempre `pnpm`, nunca `npx` — ver `AGENTS.md`):
```bash
pnpm --filter worker test:run                  # CI: single pass, no watch
pnpm --filter worker exec vitest --pool=forks  # watch con pool explícito
pnpm --filter worker test:coverage             # coverage + thresholds
pnpm --filter worker exec vitest --reporter=agent   # output reducido para agentes
pnpm --filter worker exec vitest run --last-failed      # Vitest 5.1: solo lo que falló la última vez
pnpm --filter worker exec vitest run --since-last-run   # Vitest 5.1: afectados desde la última run
pnpm --filter worker exec vitest run --changed=main     # Vitest 5.0.4+: afectados por el diff vs main
pnpm --filter worker test:wire                 # tier Redis real (skips si no hay server)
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

**Deuda existente, no patrón**: el repo todavía contiene mocks de módulo heredados — `vi.mock('viem', async (importOriginal) => ...)` en `apps/worker/src/auth/siwe.test.ts:38` y `apps/worker/src/auth/siwe.property.test.ts:33`, `vi.mock('ioredis', ...)` en `apps/worker/src/infra/redis.test.ts:38` y `apps/worker/src/infra/redis-blocking-timeout.test.ts:36`. Son violaciones de T1 (`docs/testing/TESTING-GUIDELINES.md` §3), no un permiso: el gate `pnpm test:hygiene` las cuenta por archivo contra `scripts/test-hygiene-baseline.json` y solo puede bajar. No copies ese patrón en tests nuevos.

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
- **Vitest 5 fakeTimers** usa `@sinonjs/fake-timers` con soporte para Temporal API mocking. Vitest 5.0.1 dejó `queueMicrotask`/`nextTick` fuera del fake — evita races en timers asíncronos. Vitest 5.1.0 ([v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0)) extiende fakeTimers a `node:timers` y `node:timers/promise`; el worker no importa `node:timers` hoy (usa los globales), así que el beneficio es que un futuro `import { setTimeout } from 'node:timers/promises'` dentro del código bajo test sigue siendo controlable con `vi.useFakeTimers()`.
- **fast-check 4.10.x** ([CHANGELOG](https://github.com/dubzzz/fast-check/blob/main/packages/fast-check/CHANGELOG.md)): **4.10.1** es el release que arregla la compatibilidad con fake timers — "Capture timer globals for `timeout` plugin" (#7292) y "Capture timers for `interruptAfterTimeLimit` plugin" (#7293); **4.10.2** arregla otra cosa (plugin `interruptAfterTimeLimit` que lanzaba, #7333). La primera versión con el fix de fake timers es 4.10.1, no 4.10.2. El worker corre `fc.assert` + `fc.asyncProperty` (118 llamadas) sin pasar `timeout:`/`reporter:` — deprecaciones de 4.10.0 y qué usar en su lugar: `references/14-fast-check-property-based-testing.md` §14.1.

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

Custom `toBeBigInt` matcher y patrones de serialización JSON: **ver `references/vitest-examples.md`** (es un template, no está registrado en el repo: si lo quieres, va con `expect.extend` dentro de `test/setup.ts`, que ya carga cada project).

## 7. Duel State Fixtures

T4 (DAMP) manda: el dato del test se escribe inline, no se esconde detrás de una factory con parámetros. Lo que sí es compartido es la **construcción mecánica** — tuplas on-chain, deps de handler, deps de bot:

| Helper | Path real | Qué arma |
|---|---|---|
| `onChainTuple` | `src/__tests__/factories/on-chain-tuple.ts` | tuplas de struct tal como las devuelve viem |
| `handlerDeps` | `src/__tests__/factories/handler-deps.ts` | deps inyectables de un handler WS |
| `botDeps` | `src/__tests__/factories/bot-deps.ts` | deps del bot de matchmaking |
| `mockWs` | `src/__tests__/factories/mock-ws.ts` | cliente WS mínimo para aserciones de frames |

Un fixture de duelo con estado (`pendingDuel`/`activeDuel`/`resolvedDuel`) **no existe en el repo**: cada test escribe su duelo con los campos que la regla bajo prueba necesita. Si te encuentras queriendo una factory con `overrides` para todo, el test está cubriendo varias reglas — se parte (T3).

## 8. Async Leak Detection

El worker abre WS servers, conexiones Redis y interval timers. El cleanup vive **una sola vez** en `apps/worker/test/setup.ts` (cargado vía `setupFiles` por cada project) — no lo copies en cada archivo:

```typescript
// apps/worker/test/setup.ts — forma real
import { afterAll, afterEach, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();      // un test que activa fake timers no los filtra al siguiente
});

afterAll(() => {
  vi.useRealTimers();
  vi.clearAllTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
```

Por eso `rules.yaml` apunta la regla `fake-timers-cleanup` a `test/setup.ts` y no a `**/*.test.ts`: exigir el bloque en 339 archivos no cubriría al que se olvida de copiarlo.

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

### Vitest 5.1.0 — features ACTIVAS (el repo ya está en `^5.1.0`)

[Vitest 5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0) (2026-11-02). Nada de esto espera un bump: `apps/worker/package.json:65` ya declara `^5.1.0`.

| Feature | Impacto en worker |
|---|---|
| `--last-failed` | Repetir solo lo que falló en la run anterior — el loop corto antes de correr el paquete entero: `pnpm --filter worker exec vitest run --last-failed` |
| `--since-last-run` | Afectados desde la última run (git diff) — mismo uso que `--changed=main`, sin depender de la rama base |
| `attempts()` en el objeto `Test` (`ctx.task.attempts()`) | Devuelve `{ state, errors, duration, startTime, retryIndex, repeatIndex }` por attempt — afirmar comportamiento de reintentos sin leer contadores globales |
| `message` en `vi.waitFor`/`vi.waitUntil` | El fallo dice qué se esperaba: en tests WS, un timeout pelado no distingue "no llegó el frame" de "llegó otro" |
| Fake timers para `node:timers` y `node:timers/promise` | Cubre el día que heartbeat o backoff importen `setTimeout` desde `node:timers/promises` en vez del global |
| Trace view solo en fallos | Deja de escribir traces en cada run de CI y mantiene el detalle cuando hay rojo |

Si alguna sección de esta skill decía "NO ACTIVE HASTA BUMP", estaba desactualizada. Las 5.0.2–5.0.5 quedaron absorbidas por 5.1.0; de esa tanda sobreviven dos comportamientos que importan aquí: el leak detector ignora handles de `process.stdio` ([#11333](https://github.com/vitest-dev/vitest/issues/11333)) — sin eso, `detectAsyncLeaks: true` reportaba leaks falsos por `process.stdout`/`stderr` en los tests de WS — y **`fsModuleCache` activado por defecto desde 5.0.4** ([v5.0.4](https://github.com/vitest-dev/vitest/releases/tag/v5.0.4)): cache de módulos por worker que acelera la carga entre test files. Sin impacto en los configs del worker (no se configura nada); documentado porque el default cambió sin nota en la sección 5.1.

### File-scoped fixtures

`test.extend('db', { scope: 'file' }, () => createDatabase())` crea la fixture una vez por archivo. Reemplaza patrones `beforeAll/afterAll` con cleanup ordenado vía `onCleanup`. Ideal para `keyPrefix` Redis isolated por file (ver §12) o un único `wss` por file que se reutiliza entre `it`. Scope `'worker'` (compartido entre archivos del mismo worker pool) NO aplica a CryptoDuels porque `pool: 'forks'` aísla cada file en su propio proceso.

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
| `vi.mock('viem', () => ({ ... }))` | Mock de módulo: T1 lo prohíbe y Vitest LANZA al importar un export no listado | Doble de transporte inyectado, o fork de cadena — §3 |
| `clearMocks: true` (default de Vitest 5) en la config del worker | Los guards de production-leak pasan a verde-falso: afirma llamadas hechas en module-load y el default las borra | Dejar `clearMocks: false`, ya está en las cuatro configs |
| `npx vitest` | `npm/npx` ignora el workspace y resuelve otro binario | `pnpm --filter worker exec vitest ...` (`AGENTS.md`) |
| `stryker run --testFiles` o `vitest.poolOptions` | No existen: el CLI filtra con `--mutate`/`--incremental` y el schema del runner 10.1.1 solo admite `configFile`/`dir`/`related`/`pool` | §13 |
| `vitest-websocket-mock` para tests del worker | mock-socket implementa solo browser API, falla con `ws` lib | Usar `ws.Server` real en puerto random |
| `als.run()` envolviendo `vi.fixture` | Contexto AsyncLocalStorage se pierde antes del test body | Usar `aroundEach` o `AsyncResource.bind()` |
| `provide({ container })` con instancia compleja | Solo serializable cruza el boundary `provide`/`inject` | Pasar URL/string, NO instancia |
| `singleFork: true` (Vitest 3 syntax) | Opción removida en Vitest 4/5 | `maxWorkers: 1, isolate: false` |
| `wireCloseHandler` / `simulateCloseHandler` local | Valida el helper, no el código real — drift no detectado | Usar `bootWsHarness` + `connectAndAuth` (engram #1368) |
| `vi.fn()` para `sessions` en tests de close handler | Identity check `sessions.get(addr) === ws` siempre falla con stub | Pasar `SessionManager` real a `buildHarnessDeps` |
| `await closeClient(client)` antes de assert cleanup | Cliente cerrado ≠ servidor terminó su chain `.then(.then)` | Usar `closeAndAwaitServerSide(client, serverSide)` |
| Listener `message` registrado después de `await openClient` | Nonce frame llega antes del listener — timeout flaky | Registrar listener ANTES de open (usar `readFirstMessage` en paralelo) |

## 12. Redis Integration Testing — Resumen

El worker usa Redis para matchmaking queues, nonce management, rate limiting y player state. La pregunta no es "qué mock" sino **en qué tier** (matriz completa: `docs/testing/TESTING-GUIDELINES.md` §4-§5).

| Tier | Infraestructura | Qué prueba |
|---|---|---|
| Unit (`*.test.ts`) | dobles inyectados por DI (`test-support/mock-redis-*.ts`) | forma del comando, ramas de error, serialización |
| Wire (`*.wire.test.ts`) | Redis real: Memurai local, service container en CI, DB 15, `maxWorkers: 1` | atomicidad Lua, orden de `ZPOPMIN`, `EXPIRE`, pub/sub, concurrencia |

- **`ioredis-mock` está prohibido**: reimplementa semántica que no reproduce concurrencia, pipelines ni Lua — exactamente lo que hay que probar en matchmaking, nonce queue e idempotencia.
- **Local = Memurai, no testcontainers**: `pnpm wire:redis start` → `pnpm --filter worker test:integration` → `pnpm wire:redis stop` (`docs/testing/TESTING-GUIDELINES.md` §5.1). CI usa el servicio Redis del workflow (`.github/workflows/unit-tests.yml`, paso `pnpm --filter worker test:wire`). **Nunca** contra el Redis de producción: un `flush` ahí es un incidente, no un test.
- **Divergencia de versiones declarada**: Memurai reporta API 8.2, CI corre `redis:8.x-alpine`. Un test wire usa solo comandos presentes en el más viejo; si necesita uno más nuevo, guard de versión explícito, nunca un pass silencioso.
- **`keyPrefix` único por test** (`randomUUID().slice(0, 8)`) para evitar contaminación cruzada. Con `pool: 'forks'` cada archivo ya está en su proceso, pero la DB compartida del wire tier sigue exigiendo prefijo.
- **`globalSetup` + `provide`/`inject`**: solo cruza el boundary data serializable (URL string), no instancias. Un `beforeAll` que flushea la DB afecta a las suites que corren en paralelo.
- **`isolate: true` en el wire tier**: no lo apagues "para ir más rápido". Con `isolate: false` los archivos de auth filtran env de módulo entre sí y solo falla en la run combinada (`vitest.integration.config.ts:20-24`).

## 13. Stryker Mutation Testing — la config real

`apps/worker/stryker.config.json` es la fuente de verdad: **11 archivos mutados** (`matchmaking/queue.ts`, `matchmaking/redis-queue.ts`, `ws/saga/create-duel-saga.ts`, `duels/duel-reaper.ts`, `events/processor.ts`, `operator/nonce-queue.ts`, `auth/siwe.ts`, `events/listener.ts`, `ws/server.ts`, `duels/vrf-fee-estimator.ts`, `duels/seed-courier.ts`), `testRunner: vitest`, `coverageAnalysis: perTest`, `thresholds: { high: 80, low: 60, break: 100 }`, `concurrency: 2`, `timeoutMS: 60000`, `mutator.excludedMutations: [StringLiteral, ObjectLiteral]`, `vitest.configFile: vitest.config.ts`.

`break: 100` significa que **cualquier mutante nuevo no justificado rompe el gate** en esos archivos. El suelo de GGA es otro y más laxo: ≥75 % en lógica financiera (`rules/testing.md:16`). Los dos coexisten: 75 % es el mínimo de la regla, 100 % es lo que el worker exige hoy sobre su `mutate` set. `pnpm test:mutation:worker` desde la raíz.

`StringLiteral`/`ObjectLiteral` están excluidos a propósito: dominan los argumentos de `logger.{info,warn,error,debug}` y validar cada línea de log como contrato es over-engineering — los logs son observabilidad, no especificación de comportamiento.

### Opciones que el runner sí acepta (y las que no)

Opciones de `@stryker-mutator/vitest-runner` 10.1.1, según su schema publicado (`additionalProperties: false`): `vitest.configFile`, `vitest.dir`, `vitest.related` (**default `true`**), `vitest.pool` (`threads`|`forks`|`vmThreads`|`vmForks`, default `threads`). [Docs del runner](https://stryker-mutator.io/docs/stryker-js/vitest-runner/)

- **No existe `vitest.poolOptions`.** Si lo escribes, el schema no lo admite; las "pool options" que anuncia el CHANGELOG de 10.1.0 son el `vitest.pool` tipado, no un pasamanos de `poolOptions`.
- **El runner ya fija un solo worker**: con Vitest ≥4 pasa `{ pool, maxWorkers: 1 }` al crear Vitest ([`vitest-test-runner.ts`](https://github.com/stryker-mutator/stryker-js/blob/master/packages/vitest-runner/src/vitest-test-runner.ts)). No hay que configurar `maxWorkers` ni `isolate` para los tests de WS/Redis: ya viene acotado. Si necesitas paridad con la config del proyecto, lo que se declara es `"vitest": { "pool": "forks" }`.
- **`coverageAnalysis` se ignora**: el vitest runner siempre usa `perTest` (docs, sección "Non overridable options"). El `"perTest"` del JSON del worker es documental, no una palanca; `"off"` no se puede activar.
- **No existe `stryker run --testFiles`.** El filtrado por diff se hace con `--mutate` (archivos o patrones, CLI o config) o con `--incremental`, que reusa el reporte de la run anterior ([config reference](https://stryker-mutator.io/docs/stryker-js/configuration/)).

```bash
pnpm --filter worker test:mutation                       # set completo del config
pnpm --filter worker exec stryker run --mutate "src/matchmaking/*.ts"
pnpm --filter worker exec stryker run --incremental       # reusa resultados previos
```

### Stryker 10.1.0/10.1.1 — qué cambió (activo: `^10.1.1`)

Según el [CHANGELOG](https://github.com/stryker-mutator/stryker-js/blob/master/CHANGELOG.md) (10.1.0 y 10.1.1, ambas 2026-10-23): soporte de **Vitest v5** en el runner (#6214), `vitest.pool` tipado (#6268), test locations en el reporte (#6188), fallos de recolección de mutantes reportados como tales en vez de "survived" (#6269), `duration` por mutante en el reporte (#6252), reporter sidecar opt-in de timing por fase (#5866), fix de carrera al poblar caches compartidos (#6251) y filtrado de tests sin prefix-match accidental (#6246). 10.0.0 ya había traído `empty-expression-mutator`, mutant filtering, guardado del reporte incremental parcial ante salida inesperada, **Node 22+ (Node 20 fuera)** y Babel 8.

### Performance tip

`concurrency` acepta número o porcentaje (`--concurrency 50%`) y por defecto es `n-1` CPUs. El worker usa `2` fijo porque el runner ya corre de a un worker por mutante: subir la concurrencia multiplica procesos de Vitest, no acelera un solo mutante.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/14-fast-check-property-based-testing.md`](references/14-fast-check-property-based-testing.md): 14. fast-check Property-Based Testing (+ §14.1 Plugin API y deprecaciones 4.10.0), 15. Biome — Lint & Rule Enforcement en Tests, 16. Vitest 5 — Migración completada, 17. Reference Map, 12. Anti-Pattern: Dynamic Imports Inside Tests (added 2026-08-29).