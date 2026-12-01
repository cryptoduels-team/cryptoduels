---
name: dependency-injection-node
description: >-
  Dependency injection patterns for CryptoDuels Node.js worker without
  heavy frameworks. Constructor injection, composition root pattern,
  factory functions for handlers/services, interface-based contracts,
  testability (inject mocks without mock libraries, or use vi.fn()), and applying DI
  to the worker (Redis, viem clients, event bus as injectable deps).
  Triggers on dependency injection, DI, composition root, constructor
  injection, factory, testability, mock, interface, inversion of control.
trigger: "cuando se estructura el worker con dependencias inyectables"
scope: backend
auto_invoke:
  - "Structuring worker services with dependency injection"
  - "Creating testable services with injected dependencies"
  - "Setting up the composition root (main entry point)"
  - "Defining interfaces for external dependencies"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/bootstrap*.ts"
    - "**/ws/**/*.ts"
    - "**/duels/**/*.ts"
    - "**/events/**/*.ts"
    - "**/infra/interfaces.ts"
    - "**/types/**"
  priority: 70
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/di-examples.md` — load only when needing concrete composition root or factory function code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> **Refresh 2026-11-17 (deep)** — La decisión "no frameworks pesados" no cambia: sin cambios en tsyringe/InversifyJS/awilix que alteren el umbral de ~15 servicios, inyección manual por constructor + composition root sigue siendo la ruta para un worker de este tamaño. Deltas que sí tocan este skill:
>
> - **effect** — el worker pinna `4.1.4` (exact, `apps/worker/package.json`); la última estable es `4.1.7` (2026-11-27; 4.1.6 2026-11-26, 4.1.5 2026-11-20) — todas patch, sin breaking en las APIs cableadas (`CircuitBreaker`, `Schedule`, `timeout`, `Fiber`, `Layer`, `Ref`) ([release 4.1.7](https://github.com/Effect-TS/effect/releases), [release 4.1.6](https://github.com/Effect-TS/effect/releases/tag/effect%404.1.6), [npm dist-tags](https://registry.npmjs.org/-/package/effect/dist-tags)). Deltas de interés para el worker: 4.1.6 corrige #10819 — una fibra forked interrumpida antes de empezar ya no ejecuta su effect (relevante para drain/shutdown) — y 4.1.7 corrige #10988 — `Pool.get` colgado tras una adquisición fallida. Los docs del vendor ahora viven versionados en [/docs/v4/](https://effect.website/docs/v4/onboarding). Effect 4.x es LTS (~3 años de soporte). Sin advisories contra 4.x: GHSA-38f7-945m-qr2g / CVE-2026-32887 (ALS contamination) afecta a `<3.20.0` ([advisory](https://github.com/advisories/GHSA-38f7-945m-qr2g)). El floor `4.1.3` para la terminación de race-loser (#10367, seguido por #10796 en 4.1.5) sigue vigente — cubierto por `resilience-patterns`. ADR 0009 sigue vigente: Effect **no** es el mecanismo de DI, solo la capa de resiliencia RPC.
> - **CircuitBreaker: se construye una vez, los probes siempre corren** — `execute` acepta `onRejection: "allow"` desde 4.1.1 ([#10142](https://github.com/Effect-TS/effect/pull/10142)) y `classify` recibe `{ probe: true }` ([#10169](https://github.com/Effect-TS/effect/pull/10169)). El breaker se instancia en el composition root y se inyecta ya armado: con el breaker abierto el health server debe seguir respondiendo (probe `"allow"`), y el classifier debe poder contar el probe como fallo para no quedarse atascado en HalfOpen. Con miles de concurrentes un breaker atascado no degrada: corta el worker y el orquestador lo reinicia en cascada. La configuración del breaker en sí vive en `resilience-patterns`; aquí solo importa dónde se construye y quién lo recibe.
> - **Durabilidad nativa como alternativa a Redis** — 4.1.x añade `Workflow`, `DurableQueue`, `PersistedQueue` (`deduplicate: "untilExecuted"`, [#10316](https://github.com/Effect-TS/effect/pull/10316)) y `ClusterWorkflowEngine`. Son alternativas nativas a persistir estado en Redis: **no obligatorias y no adoptadas** — el checkpoint store inyectado sigue siendo `RedisCheckpointStore`/`InMemoryCheckpointStore`. Adoptarlas sería una línea del composition root, no un refactor.
> - **xstate** — pin `^5.33.4` == última estable `5.33.4` (2026-11-07). `6.0.0-beta.3` (2026-11-15) existe con breaking changes (serialización `$`→`@`, targets de `xstate/fsm` requieren objetos, codemod obligatorio): **no migrar**, es beta ([releases](https://github.com/statelyai/xstate/releases)).
> - **pino** — última estable `10.4.0` == pin del worker; el logger sigue siendo singleton ambient (§11), nunca se inyecta.
> - **ws: el DoS de Ping-flood está mitigado** — `8.23.0` (2026-11-12) corrige el DoS de agotamiento de memoria por flood de Ping con la opción nueva `maxPendingAutoPongs`; afectaba a `>=8.0.0 <8.23.0` ([release](https://github.com/websockets/ws/releases/tag/8.23.0)). Estado actual: el pin es `^8.23.0` y `maxPendingAutoPongs: 10` está fijado en las opciones del `WebSocketServer` que construye `WsServer` (`ws/server.ts:49`, junto a `maxPayload` 4 KB, `perMessageDeflate: false`, `maxBufferedChunks` y `maxFragments`); lo cubre `ws/server-dos-defense.test.ts` (DF.4). Nota histórica: con miles de conexiones el vector escala por socket — cada Ping sin Pong acumulaba buffer en el servidor, no en el cliente; el workaround pre-8.23 era `autoPong: false` + el heartbeat de 30 s (`ws/heartbeat.ts`).
> - **Node** — `24.20.0` añade soporte `using` en `asyncLocalStorage.run()` para limpieza automática al salir del scope — aplicable al contexto por-handler del worker ([changelog](https://nodejs.org/en/blog/release/v24.20.0)). Estado de lifecycle: Node 24 en maintenance desde 2026-10-20, EOL 2028-04-30; Node 26 es Active LTS ([schedule](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json)). Node `v24.22.1` (2026-10-21) es release de seguridad con 10 CVEs, incluidos Brotli RCE `CVE-2026-111497`, bypass de hostname TLS `CVE-2026-105483`/`CVE-2026-106069` y truncación NUL en DNS `CVE-2026-105482`: el piso de runtime del worker sube a `>=24.22.1` ([security release](https://github.com/nodejs/nodejs.org/blob/main/apps/site/pages/en/blog/vulnerability/october-2026-security-releases.md)). Node 20 EOL 30-mar-2026; Node 22 EOL 30-abr-2027; Node 24 EOL 30-abr-2028 ([previous releases](https://nodejs.org/en/about/previous-releases)).
>
> Verificado: 2026-12-01 (effect 4.1.7 verificado hoy contra releases + npm dist-tags; resto de pins de la pasada de 2026-11-17, effect re-verificado 2026-11-24). Patrones DI sin framework vigentes y comprobados contra el código del worker. Pins leídos de `apps/worker/package.json`: TypeScript `7.0.2`, vitest `^5.1.0`, viem `2.57.16`, ioredis `^6.0.0`, jose `6.2.15`, zod `^4.6.7`, ws `^8.23.0`, effect `4.1.4`. Ninguno cambia una interfaz inyectada:
>
> - TypeScript 7.0.2: `strict: true` obligatorio (REQUIRE de GAGA) y decoradores TC39 Stage 3 estables sin flags, pero `Symbol.metadata` no es Stage 3 — la DI por metadatos de tipos en runtime sigue exigiendo `reflect-metadata`. Es la razón técnica que mantiene fuera a InversifyJS/tsyringe, no una preferencia de estilo.
> - Vitest 5.1: `vi.fn()` es el mecanismo de mocking del worker (§8 Pattern B) y `vi.when()` cubre el mocking condicional multi-paso ([docs](https://vitest.dev/api/vi.html)). `ioredis-mock` sigue fuera: factories con `vi.fn()`.
> - ioredis `^6.0.0`: `IRedisClient`, `HandlerDeps['redis']` y los casts `as unknown as` de los tests no cambian al pasar de v5 a v6 (verificado en el repo).
> - jose `6.2.15`: el SIWE verifier solo usa `jwtVerify`/`decodeJwt`; el break de v5 es la cache de JWK → `JwksRemote`, que no se usa ([CHANGELOG](https://github.com/panva/jose/blob/main/CHANGELOG.md)).
> - viem `2.57.16`: adapters y clientes inyectados solo exponen `readContract`/`writeContract`/`waitForTransactionReceipt`.
> - zod `^4.6.7`: las interfaces de DI usan `z.string()`/`z.object()`; los tests siguen con `as unknown as` (§8 Pattern B).
> - Awilix sigue siendo la vía de escape si se supera el umbral de ~15 servicios (§10.6).

# Dependency Injection — Node.js Worker (No Framework)

## 1. Why DI Without Frameworks

CryptoDuels worker is a focused service: Redis, viem clients, WebSocket, event bus, matchmaking queue, operator sender. That is ~6 root dependencies — not an enterprise app.

Heavy DI containers (InversifyJS, tsyringe, NestJS) historically required `experimentalDecorators` and `emitDecoratorMetadata` — a non-standard pre-TC39 mechanism. With TypeScript `7.0.2` (worker pin), TC39 Stage 3 decorators are stable without flags, so that specific objection is weaker. The real problems remain:

1. **`Symbol.metadata` is not yet Stage 3.** Runtime DI containers that resolve types at runtime (like Inversify, tsyringe) still depend on `reflect-metadata` — a custom polyfill, not a standard. The decorator spec does not include runtime type metadata.
2. **Decorator syntax locks architecture.** Classes annotated with `@Injectable()` become non-trivial to test without the container. Factory functions injected via a deps object have zero ceremony.
3. **Toolchain friction.** esbuild and swc support standard decorators, but stripping out `reflect-metadata` side effects reliably still requires caution.

These add ~50 KB of polyfills and require understanding two separate decorator systems (legacy vs. standard).

Plain TypeScript constructor injection delivers:
- Full type safety at compile time
- Zero extra dependencies
- Mocks passed as constructor args (no `jest.mock`, no module patching)
- Readable wiring in one file

**Rule:** If you have fewer than ~15 services, plain DI beats any container.

---

## 2. The Problem Without DI

```typescript
// BAD — tight coupling
import { createClient } from "ioredis";
import { createPublicClient } from "viem";

export class MatchmakingQueue {
  private redis = createClient(); // ← hardcoded, untestable
  private publicClient = createPublicClient(...); // ← hardcoded
}
```

Consequences:
- Unit tests require a live Redis and RPC endpoint
- Changing the Redis client means editing every file that imports it
- `jest.mock("ioredis")` breaks when the module resolves differently in CI

---

## 3. Core Pattern: Constructor Injection

Define what each dependency looks like (interface), then receive it as a constructor argument.

```typescript
// infra/interfaces.ts (or inline in consumer's file)
export interface IRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode?: string, duration?: number): Promise<unknown>;
  del(key: string): Promise<number>;
}

// matchmaking/queue.ts
import type { IRedisClient } from "../infra/interfaces.js";

export class MatchmakingQueue {
  constructor(private readonly redis: IRedisClient) {}

  async enqueue(playerId: string, tier: number): Promise<void> {
    await this.redis.set(`queue:${tier}:${playerId}`, playerId);
  }
}
```

The class never calls `createClient()`. It receives a client — real in production, fake in tests.

Los ejemplos de este documento usan rutas ilustrativas: en este repo cada dominio vive en su carpeta (`matchmaking/`, `duels/`, `ws/`, `events/`, `operator/`) — no hay `services/` ni `utils/` genéricos en la raíz de la app.

---

## 4. Interfaces as Contracts

Define the minimum surface each dependency exposes. Do not copy the full library type — only what services actually call.

| Dependency | Shape used by services | Concrete |
|---|---|---|
| Redis client | Conditional in `infra/interfaces.ts` | `ioredis` (when REDIS_URL set) or no Redis (fallback: in-memory services) |
| viem public client | Shape from `viem.createPublicClient` | `viem.createPublicClient({ transport: http(url) })` |
| viem wallet client | Shape from `viem.createWalletClient` | `viem.createWalletClient({ transport: http(url) })` |
| viem WS public client | Same as public, WS transport | `viem.createPublicClient({ transport: ws(url) })` (for event subscriptions) |
| TypedEventBus | `TypedEventBus` class (domain-events keyed) | `node:events` EventEmitter wrapped as `TypedEventBus` |
| Logger | Shape: `{ info, warn, error, debug }` | Instancia pino en `apps/worker/src/logger.ts` — singleton ambient, nunca inyectada (§11) |
| Config | `Config` type from `./config.js` | Plain object, injected for testability |
| SessionManager | ISessionManager (from infra/interfaces) | In-memory `Map<string, WebSocket>` |
| DuelStateManager | Internal state (not exposed as interface) | In-memory Map keyed by duelId |
| VaultPort / RandomnessPort / ClockPort | `duels/ports/*` — superficie de llamadas on-chain y reloj | `ViemVaultAdapter` / `ViemRandomnessAdapter` / `systemClock` |

The CryptoDuels codebase uses **three distinct interface styles** — structural typing for library clients (viem shapes used directly, no wrapper interfaces), domain-level interfaces for swappable services (e.g., `IMatchmakingQueue` with `RedisMatchmakingQueue` / in-memory `MatchmakingQueue`), and ports + adapters for the on-chain call surface: `DuelCreator` recibe `VaultPort`, `RandomnessPort` y `ClockPort` (`duels/ports/*`), y el composition root inyecta `ViemVaultAdapter`, `ViemRandomnessAdapter` y `systemClock`. Consecuencia: los tests del creador no tocan viem ni `Date.now()`, y cambiar de implementación no abre el dominio.

### Domain-level interfaces → `apps/worker/src/infra/interfaces.ts`

```typescript
// apps/worker/src/infra/interfaces.ts
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { AuthenticatedWebSocket } from '../ws/types.js';

export interface ISessionManager {
  register(address: `0x${string}`, ws: AuthenticatedWebSocket): void;
  remove(address: `0x${string}`): void;
  get(address: `0x${string}`): AuthenticatedWebSocket | undefined;
  notifyPlayer(address: `0x${string}`, payload: ServerMessage): boolean;
  notifyPlayers(addresses: `0x${string}`[], payload: ServerMessage): void;
  get onlineCount(): number;
  closeAll(code: number, reason: string): void;
}
```

### The Polymorphic Selection Pattern

The composition root selects between implementations based on config:

```typescript
// bootstrap.ts — selected by config, not by runtime detection
const checkpointStore: ICheckpointStore = redis
  ? new RedisCheckpointStore(redis)
  : new InMemoryCheckpointStore();

const matchmaking: IMatchmakingQueue = redis
  ? new RedisMatchmakingQueue(redis)
  : new MatchmakingQueue();

// New: resume tokens, fencing, pause controller — all conditional or factory-wired
const resumeTokenStore = redis ? createResumeTokenStore(redis) : undefined;
const fencingToken = redis ? new FencingToken(redis) : undefined;
```

This is the DI pattern in CryptoDuels: not a container, not factories everywhere — but an interface with conditional `new` at the composition root based on infrastructure availability (Redis presence). The interface is the contract; the implementation is transparent to consumers.

---

## 5. Factory Functions (Functional Style)

For handlers and stateless services, prefer factory functions over classes. In CryptoDuels, the `logger` shape is `{ info(action, details?), warn(action, details?), error(action, details?), debug(action, details?) }` — `apps/worker/src/logger.ts` expone una instancia pino con esa firma como singleton ambient (§11), así que ninguna factory la recibe por parámetro: pedirla en un deps object sería ruido, no inyección.

```typescript
// infra/interfaces.ts (or co-located in the consumer's module)
export interface MatchmakerDeps {
  redis: {
    set(key: string, value: string, ...args: unknown[]): Promise<unknown>;
    get(key: string): Promise<string | null>;
    del(key: string): Promise<number>;
    zrank(key: string, member: string): Promise<number | null>;
    zrange(key: string, start: number, stop: number): Promise<string[]>;
  };
  eventBus: TypedEventBus;
  logger: {
    info(action: string, details?: Record<string, unknown>): void;
    warn(action: string, details?: Record<string, unknown>): void;
    error(action: string, details?: Record<string, unknown>): void;
    debug(action: string, details?: Record<string, unknown>): void;
  };
}

// matchmaking/matchmaker.ts
export function createMatchmaker(deps: MatchmakerDeps) {
  const { redis, eventBus, logger } = deps;

  async function tryMatch(playerId: string, tier: number): Promise<void> {
    const opponent = await redis.get(`queue:${tier}`);
    if (!opponent) {
      await redis.set(`queue:${tier}`, playerId);
      return;
    }
    await redis.del(`queue:${tier}`);
    logger.info({ action: "duel matched", playerId, opponent, tier });
    eventBus.emit("PlayerMatched", { ... });
  }

  return { tryMatch };
}

export type Matchmaker = ReturnType<typeof createMatchmaker>;
```

**Rule:** Use factory functions for stateless logic. Use classes when you need lifecycle methods (`start()`, `stop()`) or when implementing an interface that requires `this`. For DI shapes: accept viem client shapes directly (structural typing), use domain-level interfaces (`IMatchmakingQueue`, `ISessionManager`) for swappable services.

---

## 6. Composition Root

The composition root is the **single file** where every concrete implementation is instantiated and wired. Everything above it uses interfaces; nothing below it leaks into domain code.

In CryptoDuels: `apps/worker/src/bootstrap.ts` (entry point `index.ts` delegates to it).

```typescript
// apps/worker/src/bootstrap.ts  ← THE COMPOSITION ROOT (400 lines — en el techo de GGA)
// apps/worker/src/index.ts  ← thin entry (30 lines), just calls main() from bootstrap.ts

// ── 1. RPC layer (fail-fast: sin cadena el proceso no arranca) ──────
const clients = createClients(config);              // publicClient + walletClient
let stopRpcGuards: (() => void) | undefined;
try {
  ({ stopAll: stopRpcGuards } = await startRpcGuards({ config, clients, pause }));
  await verifyAndWatchVaultTimeoutAlignment({ ... });
} catch { process.exit(1); }

// ── 2. Nonce queue (antes de Redis; el volume cap entra por setter) ─
const nonceQueue = new NonceQueue(
  clients.publicClient, clients.operatorAccount.address, undefined, clients.walletClient,
);
await nonceQueue.sync();

// ── 3. Redis (connectRedis devuelve null → modo in-memory) ──────────
const redis = await connectRedis({ redisUrl: config.redisUrl, nodeEnv: config.nodeEnv });

// ── 4. Infra: una factory, no veinte `new` sueltos ─────────────────
const { fencingToken, bus, checkpointStore, matchmaking, playerMutex, stopDlqMonitor } =
  createWorkerRuntime({ redis, nonceQueue });   // selección polimórfica Redis / in-memory

// ── 5. Core services (D2 fail-closed: sin Redis no hay worker) ──────
if (!redis) throw new Error('NonceManager requires Redis — service unavailable');
const nonceManager = new NonceManager(redis);
const siweVerifier = new SiweVerifier(nonceManager, config);
const sessions = new SessionManager();
const duelState = new DuelStateManager();

// ── 6. Ports + adapters (la superficie on-chain vive en el adapter) ─
const vaultAdapter = new ViemVaultAdapter({ publicClient, walletClient, nonceQueue, cfg: config, account });
const randomnessAdapter = new ViemRandomnessAdapter({ publicClient, walletClient, nonceQueue, cfg: config, account });
const duelCreator = new DuelCreator(vaultAdapter, randomnessAdapter, systemClock, config);
const drawSeedService = new DrawSeedServiceImpl({ duelCreator, duelState, publicClient, cfg: config });

// ── 7. Domain subsystems (factory pattern) ─────────────────────────
const { chessManager, chessBot } = bootstrapChess({ config, bus, sessions, redis });
const pong = createPongBootstrap({ bus, duelCreator, duelState, drawSeedService });
const { healthServer, pauseController } = bootstrapHealthServer({ ... });

// ── 8. WS server ───────────────────────────────────────────────────
const wsServer = new WsServer(httpServer, { /* WsServerDeps — deps object, §9 */ });

// ── 9. Background services (factory) ───────────────────────────────
const { duelReaper, matchmakingTick, balanceMonitor } =
  startBackgroundServices({ redis, matchmaking, sessions, duelState, ... });

// ── 10. Shutdown (factory) ─────────────────────────────────────────
const shutdown = createShutdownHandler({
  timeoutMs, steps: async () => { /* drain order matters */ },
});
process.on('SIGTERM', () => void shutdown('SIGTERM'));
```

**Principle:** Constructors and factories are called ONLY here. Domain modules never call `createPublicClient()` or `connectRedis()` directly. The polymorphic selection pattern (`redis ? RedisImpl : InMemoryImpl`) is the primary DI mechanism: the interface is the contract, the implementation is selected at the boundary — today inside `createWorkerRuntime()`, not spread across `main()`.

**Living at the cap:** `bootstrap.ts` son 400 líneas, exactamente el techo de GGA. Cualquier cableado nuevo entra como factory propia (`bootstrapChess`, `createPongBootstrap`, `createWorkerRuntime`, `startBackgroundServices`, `createShutdownHandler`) o no entra: un bloque inline más rompe el gate de 400 líneas. Es la razón estructural por la que este repo prefiere factories con deps object sobre clases con constructores largos.

---

## 7. CryptoDuels Dependency Graph

```
bootstrap.ts (composition root — 400 lines, techo de GGA)
│ index.ts (thin entry — 30 lines, calls bootstrap.main())
│
├── RPC layer (createClients())
│   ├── publicClient
│   │   ├── EventListener (watches on-chain events)
│   │   ├── DuelCreator (on-chain tx)
│   │   ├── duelReaper (cleanup)
│   │   ├── balanceMonitor
│   │   └── verifyAndWatchVrfCoordinatorAlignment (guard)
│   ├── wsPublicClient
│   │   └── EventListener (WebSocket subscription)
│   └── walletClient
│       └── DuelCreator (on-chain tx)
│
├── NonceQueue (publicClient, operatorAccount, volumeCap via setter)
│   ├── sync() on boot
│   ├── recoverStuckTransactions()
│   └── NonceManager (requires Redis, wraps nonce queue)
│
├── Redis (ioredis, conditional — fallback to in-memory)
│   ├── RedisMatchmakingQueue / MatchmakingQueue (polymorphic)
│   ├── RedisCheckpointStore / InMemoryCheckpointStore (polymorphic)
│   ├── PlayerMutex (conditional, SETNX)
│   ├── FencingToken (conditional)
│   ├── VolumeCap (armed on NonceQueue via setter)
│   ├── ResumeTokenStore (conditional)
│   └── DlqMonitor (conditional)
│
├── TypedEventBus (node:events, domain-events keyed)
│   ├── CompensationMonitor (listens CompensationEscalation)
│   ├── ChessResolver (listens ChessGameEnded)
│   ├── PongResolver (listens PongGameEnded)
│   ├── EventProcessor (listens DuelCreated, DuelResolved, etc.)
│   └── StatsBroadcaster (listens MatchmakingUpdated)
│
├── Core services (constructed, no factories)
│   ├── SiweVerifier (nonceManager, config)
│   ├── SessionManager (in-memory Map, ISessionManager)
│   ├── DuelStateManager (in-memory Map, D2 fail-closed)
│   ├── DuelCreator (walletClient, publicClient, nonceQueue, config)
│   └── DeliveryManager (sessions)
│
├── DrawSeedService (shared by chess + pong)
│   ├── DrawSeedServiceImpl (duelCreator, duelState, publicClient, config)
│   └── resumePendingDraw() (post-reconcile)
│
├── Chess subsystem (bootstrapChess factory)
│   ├── ChessGameManager (config, bus, sessions, redis)
│   ├── ChessBot (external process)
│   ├── ClockTicker
│   ├── OrphanHandler
│   ├── EngineAnalysisQueue (anti-cheat)
│   ├── EngineDetectionDrain
│   └── ChessResolver (duelCreator, duelState, drawSeedService)
│
├── Pong subsystem (createPongBootstrap factory)
│   ├── PongGameManager (authoritative server-side state)
│   ├── PongResolver (machine-based resolution via xstate v5)
│   ├── PongLoop
│   └── PongHandlers (pong-handlers.ts)
│
├── Health & Monitoring
│   ├── HealthServer (HTTP, health/bootstrap-health.ts)
│   ├── PauseController (health-driven pause/resume)
│   ├── duelReaper (background)
│   ├── matchmakingTick (background)
│   ├── balanceMonitor (background)
│   └── startChainIdWatch (drift detection)
│
├── WebSocket server
│   ├── WsServer (httpServer, WsServerDeps)
│   │   └── HandlerDeps (15+ fields, extends from ws/types.ts)
│   ├── Heartbeat (sessions)
│   └── ReauthHandler (sessions)
│
├── Logger (custom JSON, singleton from bootstrap.ts)
│   └── everything (ambient infra, exempt from injection per §11)
│
├── Config (plain object, injected everywhere)
│
└── Reconciliation (post-boot)
    ├── reconcileDuelState (duelState, matchmaking, publicClient, config)
    └── reconcileQueues (matchmaking, redis, publicClient, vaultAddress)
```

| Service | Key Deps |
|---|---|
| `DuelCreator` | VaultPort, RandomnessPort, ClockPort, Config (+ `skillTypes` opcional) — 4 posicionales, deps ordenadas y estables |
| `EventListener` | publicClient, wsPublicClient, Config, CheckpointStore |
| `EventProcessor` | DuelState, Sessions, Matchmaking, EventBus, publicClient, deliveryManager, chessManager, pongManager, redis, vrfUseXstate |
| `MatchmakingQueue` | (in-memory) — no external deps |
| `RedisMatchmakingQueue` | Redis client shape |
| `SessionManager` | (none — in-memory Map, ISessionManager) |
| `WsServer` | HTTP server, WsServerDps extends HandlerDeps (15+ deps via single object) |
| `ChessGameManager` | config, bus, sessions, redis |
| `PongGameManager` | bus, duelCreator, duelState, drawSeedService |
| `CompensationMonitor` | EventBus |
| `DuelReaper` | DuelState, DuelCreator, Matchmaking, Sessions, publicClient, Config, pauseController |
| `NonceQueue` | publicClient, operatorAccount, volumeCap (setter), walletClient |
| `NonceManager` | Redis (requires Redis — D2 fail-closed) |
| `DeliveryManager` | Sessions |
| `PlayerMutex` | Redis client shape |
| `FencingToken` | Redis client shape |
| `DrawSeedServiceImpl` | duelCreator, duelState, publicClient, config |
| `SiweVerifier` | nonceManager, config |
| `VrfCoordinatorGuard` | publicClient, vaultAddress, testnetVrfAddress, pauseController (onDrift callback) |
| `VolumeCap` | Redis (armed on NonceQueue via setter) |
| `PauseController` | (health-driven, cross-cutting) |

Note: Many services depend on the EventBus for loose coupling. The EventBus is the primary cross-cutting dependency — it decouples event producers (EventListener, WsServer message handlers) from consumers (ChessResolver, PongResolver, EventProcessor). Factory patterns: `bootstrapChess()`, `createPongBootstrap()`, `createShutdownHandler()`, `startBackgroundServices()` — all wired in bootstrap.ts.

---

## 8. Testing with DI

Two patterns are used in the CryptoDuels worker:

### Pattern A: Minimal fake objects (for pure DI services)

For services that receive a deps object, create a minimal object that satisfies the interface. No mocking library needed.

```typescript
// __tests__/matchmaker.test.ts
import { createMatchmaker } from "../matchmaking/matchmaker.js";
import type { MatchmakerDeps } from "../matchmaking/matchmaker.js";

const makeRedis = (store: Map<string, string> = new Map()): NonNullable<MatchmakerDeps['redis']> => ({
  get: async (key) => store.get(key) ?? null,
  set: async (key, value) => { store.set(key, value); return "OK"; },
  del: async (key) => { store.delete(key); return 1; },
  zrank: async () => null,
  zrange: async () => [],
});

const makeBus = () => {
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const bus: Partial<MatchmakerDeps['eventBus']> = {
    emit: (event, payload) => { emitted.push({ event, payload }); return true; },
  };
  return { bus, emitted };
};

const noopLogger: NonNullable<MatchmakerDeps['logger']> = {
  info: () => {}, warn: () => {}, error: () => {}, debug: () => {},
};

test("enqueues player when no opponent", async () => {
  const store = new Map<string, string>();
  const { bus } = makeBus();
  const matchmaker = createMatchmaker({ redis: makeRedis(store), eventBus: bus as MatchmakerDeps['eventBus'], logger: noopLogger });

  await matchmaker.tryMatch("player-a", 1);

  expect(store.get("queue:1")).toBe("player-a");
});
```

### Pattern B: `vi.fn()` with type casts (the actual codebase pattern)

The codebase uses Vitest's `vi.fn()` extensively, combined with `as unknown as Type` casts. Factory helpers in `__tests__/factories/` create pre-built deps objects:

```typescript
// __tests__/factories/handler-deps.ts (real pattern)
import { vi } from 'vitest';
import { MatchmakingQueue } from '../../matchmaking/queue.js';
import type { HandlerDeps } from '../../ws/handlers.js';

export function makeHandlerDeps(overrides?: Partial<HandlerDeps>): HandlerDeps {
  return {
    redis: {
      set: vi.fn().mockResolvedValue('OK'),
      zrank: vi.fn().mockResolvedValue(0),
      zrange: vi.fn().mockResolvedValue([]),
    } as unknown as HandlerDeps['redis'],
    matchmaking: new MatchmakingQueue(),
    duelCreator: {
      createDuel: vi.fn().mockResolvedValue(undefined),
    } as unknown as HandlerDeps['duelCreator'],
    sessions: {
      notifyPlayers: vi.fn(),
      notifyPlayer: vi.fn().mockReturnValue(true),
      get: vi.fn(),
    } as unknown as HandlerDeps['sessions'],
    bus: { emit: vi.fn() } as unknown as HandlerDeps['bus'],
    ...overrides,
  };
}
```

The cast pattern `as unknown as HandlerDeps['redis']` is necessary because viem client shapes are complex literal types. The test asserts on `vi.fn().mock.calls` and `vi.fn().mockReturnValue`.

### When to use which

| Pattern | Use when |
|---|---|
| Minimal fake object | Testing internal state transitions, no library side effects to verify |
| `vi.fn()` + cast | Testing that specific library methods are called (e.g. `readContract`, `simulateContract`) |
| Real implementation (in-memory) | When the "fake" IS a real class (e.g., `new MatchmakingQueue()` for in-memory mode) |

### Note — `vi.when()` (Vitest 4.1+ / 5.x)

`vi.when(fn)` allows conditional mocking — the mock only resolves when `fn` returns true. Used in `__tests__/` for complex multi-step async flows where a mock should only activate after a certain state (e.g. mock `watchContractEvent` only after reconnection).

### Note — `vi.fn(class {...})` (Vitest 4 / 5.x)

Vitest 4 introduced clean class mock syntax; retained in 5.x. For DI-based services in CryptoDuels, it is largely unnecessary: services receive already-constructed mocks via their deps object, so there is no `new` call to intercept. The minimal fake-object pattern and `vi.fn()` patterns above remain the preferred approaches.

### Note — ioredis `^6.0.0` en el worker

El pin es `^6.0.0` y las interfaces de DI del repo (`IRedisClient`, el shape `Redis` en los deps objects, `HandlerDeps.redis`) no requirieron cambios al pasar de v5 a v6: los servicios siguen llamando los mismos comandos y el patrón `as unknown as Type` para mocks `vi.fn()` sigue siendo válido. Un cambio de protocolo en el cliente no atraviesa un deps object tipado por el subconjunto de comandos que el consumidor usa — esa es justamente la razón de tipar el mínimo ("shape used by services", §4) en vez del tipo completo de la librería.

### Note — `ioredis-mock` fuera

`ioredis-mock` no está en el proyecto: sin soporte conocido para ioredis v6. Los tests usan `vi.fn()` con factories en `__tests__/factories/` — el mismo patrón de §8 Pattern B. `vi.mock('ioredis')` no hace falta: la mock entra por el deps object, no interceptando el módulo. `tsx` `^4.23.15` es el loader de TS en dev (`dev`, `dev:pretty`); el runner de tests es vitest `^5.1.0`.

---

## 9. Deps Object Pattern

Never use more than 3 positional constructor arguments. Use a typed `deps` object instead. In CryptoDuels, the `WsServerDeps` interface has 10+ fields:

```typescript
// BAD — positional args, order matters, breaks on refactor
new DuelCreator(walletClient, publicClient, nonceQueue, config); // no compila hoy: ver el deps object de abajo

// GOOD — named deps object, extensible, self-documenting
// bootstrap.ts:
new WsServer(httpServer, {
  config,
  sessions,
  siweVerifier,
  matchmaking,
  duelCreator,
  duelState,
  nonceManager,
  publicClient: clients.publicClient,
  bus,
  deliveryManager,
  playerMutex,
  chessManager,
  chessBot,
  pongManager: pong.manager,
  pauseController,
  fencingToken,
  onAuthenticated,
  resumeTokenStore,
});
```

**Rule:** When a service has 3+ deps, use a deps object (interface is typed, e.g. `WsServerDeps extends HandlerDeps`, `HandlerDeps`, `RecoveryDeps`). `HandlerDeps` (ws/types.ts) has 15+ fields; `WsServerDeps` extends it with `nonceManager` and `onAuthenticated`. The object shape is declared as an `interface` in the consumer's file or co-located module.

Note: `DuelCreator` is a documented exception — `new DuelCreator(vaultPort, randomnessPort, clockPort, config)` uses 4 positional args because its dependencies are stable, ordered ports and the constructor rarely changes. A fifth port would flip it to a deps object. All other services use deps objects.

Adding a new dep only touches the interface and the composition root — not the callsites.

---

## Reference material

El contenido de profundidad de este documento vive en [`references/10-when-not-to-use-di.md`](references/10-when-not-to-use-di.md): 10. When NOT to Use DI, 10.6 When to Graduate to a Container (awilix), 11. Anti-Patterns, 12. AsyncLocalStorage as Injectable Context, 13. Reference Map.

Full DI examples (types, composition root wiring, service deps, tests with injected mocks) in [`references/di-examples.md`](references/di-examples.md).

Rules for `verify-skills` in [`references/rules.yaml`](references/rules.yaml).
