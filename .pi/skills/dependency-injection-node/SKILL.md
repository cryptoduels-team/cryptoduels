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

> **Refresh 2026-11-05 (deep)** — Sin cambios en tsyringe/InversifyJS/awilix que alteren la decisión: inyección manual por constructor + composition root sigue siendo la ruta para un worker de este tamaño, y la decisión "no frameworks pesados" se mantiene. Deltas que sí tocan este skill: **jose** `6.2.14` (fix de inferencia contextual de payload JWT) y `6.2.15` (JWE cancela la descompresión si la salida excede el límite — anti-DOS) ([CHANGELOG](https://github.com/panva/jose/blob/main/CHANGELOG.md)); la interfaz inyectada del SIWE verifier (`jwtVerify`/`decodeJwt`) no cambia. **xstate** `6.0.0-beta.0` existe pero es BETA: `createActor` lanza en opciones desconocidas, `services`/`activities`/`devTools` en config de máquina lanzan (deben ir en `setup()` o `machine.provide()`), `snapshotSchema`/`eventSchema` pasan a funciones y `restoreActor` sustituye `createActor({snapshot})` ([release](https://github.com/statelyai/xstate/releases/tag/xstate@6.0.0-beta.0)) — **no migrar**; el pin `^5.33.3` se queda. **Node** `24.20.0` añade soporte `using` en `asyncLocalStorage.run()` para limpieza automática al salir del scope — aplicable al contexto por-handler del worker ([changelog](https://nodejs.org/en/blog/release/v24.20.0)). Node `v24.22.1` (2026-10-21) es release de seguridad con 10 CVEs, incluidos Brotli RCE `CVE-2026-111497`, bypass de hostname TLS `CVE-2026-105483`/`CVE-2026-106069` y truncación NUL en DNS `CVE-2026-105482`: el piso de runtime del worker sube a `>=24.22.1` ([security release](https://github.com/nodejs/nodejs.org/blob/main/apps/site/pages/en/blog/vulnerability/october-2026-security-releases.md)). Node 20 EOL 30-mar-2026; Node 22 EOL 30-abr-2027; Node 24 EOL 30-abr-2028 ([previous releases](https://nodejs.org/en/about/previous-releases)). Effect `4.0.0` STABLE (2026-09-30) mantiene 0 dependencias de runtime en el core y etiquetas `@stability` por módulo ([blog](https://effect.website/blog/releases/effect/40)).
>
> Verificado: 2026-10-12. Patrones DI sin framework siguen vigentes. TypeScript ~6.0: `strict: true` obligatorio (REQUIRE de GAGA), target ES2023, `ReturnType<typeof createX>` sin fricción en factories anidadas. Decoradores TC39 Stage 3 estables en TS 5.x sin flags — pero `Symbol.metadata` aún no está en Stage 3, por lo que la DI basada en metadatos de tipos en runtime sigue siendo territorio de librerías propietarias (`reflect-metadata`). Vitest 5.0.1+: `vi.fn()` es el pattern principal de mocking en los tests del worker (ver §8 actualizado). `vi.when()` usado en `__tests__/` para mocking condicional multi-paso (ver §8 actualizado). ioredis 6.0.0 con legacy reply mapping por defecto (backward compatible con la API de v5, las interfaces de DI no cambian). jose ^6.2.12: break de v5 (JWK cache API cambia a `JwksRemote`), pero SIWE verifier solo usa `jwtVerify`/`decodeJwt` — interfaz inyectada intacta. pino ^10.3.1: transport API cambia a `targets` array; el logger se exporta como singleton desde `bootstrap.ts` (ambient infra exempt, §11). xstate ^5.33.2: machine API stabilizada (`.interpret()` → `.start()`); se usa en Pong resolver como estado transicional inyectable, no como contenedor DI. Zod ^4.6: break mayor; interfaces de DI usan `z.string()`/`z.object()` — tests usan `as unknown as` (§8 Pattern B), no cambian las interfaces. Effect 4.0.0-rc.115 pin repo → npm latest 4.0.3 STABLE (~2026-10-01): ADR 0009 sigue vigente — NO usar Effect Layer/Context como DI. APIs funcionales (`Effect.gen`, `Effect.retry`, `Effect.Ref`, `Effect.circuitBreaker`) estables. Effect se usa en ~30 archivos del worker para RPC resilience, no como mecanismo de inyección. viem ^2.56.7 (pin repo, npm latest 2.57.5): clientes inyectados solo usan `readContract`/`writeContract`/`waitForTransactionReceipt` estables. `ioredis-mock` removido — sin soporte para ioredis v6; tests usan factories con `vi.fn()` (§8 Pattern B). Awilix sigue siendo la opción de escape recomendada si se supera el umbral de ~15 servicios (ver §10.6). La decisión "no frameworks pesados" sigue firme para CryptoDuels.

# Dependency Injection — Node.js Worker (No Framework)

## 1. Why DI Without Frameworks

CryptoDuels worker is a focused service: Redis, viem clients, WebSocket, event bus, matchmaking queue, operator sender. That is ~6 root dependencies — not an enterprise app.

Heavy DI containers (InversifyJS, tsyringe, NestJS) historically required `experimentalDecorators` and `emitDecoratorMetadata` — a non-standard pre-TC39 mechanism. As of TypeScript 6.0, TC39 Stage 3 decorators are stable without flags, so that specific objection is weaker. The real problems remain:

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

// services/matchmaking-queue.ts
import type { IRedisClient } from "../infra/interfaces.js";

export class MatchmakingQueue {
  constructor(private readonly redis: IRedisClient) {}

  async enqueue(playerId: string, tier: number): Promise<void> {
    await this.redis.set(`queue:${tier}:${playerId}`, playerId);
  }
}
```

The class never calls `createClient()`. It receives a client — real in production, fake in tests.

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
| Logger | Shape: `{ info, warn, error, debug }` | Custom JSON logger (`apps/worker/src/logger.ts`) |
| Config | `Config` type from `./config.js` | Plain object, injected for testability |
| SessionManager | ISessionManager (from infra/interfaces) | In-memory `Map<string, WebSocket>` |
| DuelStateManager | Internal state (not exposed as interface) | In-memory Map keyed by duelId |

The CryptoDuels codebase uses **two distinct interface styles** — structural typing for library clients (viem shapes used directly, no wrapper interfaces) and domain-level interfaces for swappable services (e.g., `IMatchmakingQueue` with `RedisMatchmakingQueue` / in-memory `MatchmakingQueue`).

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

For handlers and stateless services, prefer factory functions over classes. In CryptoDuels, the `logger` shape is `{ info(action, details?), warn(action, details?), error(action, details?), debug(action, details?) }` — a custom JSON logger, not a pino child.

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

// services/matchmaker.ts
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
// apps/worker/src/bootstrap.ts  ← THE COMPOSITION ROOT (~399 lines)
// apps/worker/src/index.ts  ← thin entry (22 lines), just calls main() from bootstrap.ts

// ── 1. RPC layer (fail-fast) ────────────────────────────────────────
const clients = createClients(config);          // publicClient + walletClient + wsPublicClient
await verifyChainId(clients.publicClient, config.chainId);
stopVrfAlignmentWatch = await verifyAndWatchVrfCoordinatorAlignment({ ... });

// ── 2. Nonce queue (before Redis — volume cap set via setter after) ──
const nonceQueue = new NonceQueue(clients.publicClient, operatorAddress, undefined, walletClient);
await nonceQueue.sync();

// ── 3. Redis (conditional — fallback to in-memory on connect failure) ─
const redisEnabled = config.redisUrl.length > 0;
let redis = redisEnabled ? getRedisClient({ url: config.redisUrl }) : null;
if (redis) { try { await redis.connect(); } catch { redis = null; } }

// ── 4. Infra (polymorphic selection + conditional) ─────────────────
const fencingToken = redis ? new FencingToken(redis) : undefined;
const volumeCap = redis ? new VolumeCap(redis) : undefined;
if (volumeCap) nonceQueue.setVolumeCap(volumeCap);  // setter injection pattern
const bus = new TypedEventBus();
const checkpointStore: ICheckpointStore = redis
  ? new RedisCheckpointStore(redis)
  : new InMemoryCheckpointStore();
const matchmaking: IMatchmakingQueue = redis
  ? new RedisMatchmakingQueue(redis)
  : new MatchmakingQueue();
const resumeTokenStore = redis ? createResumeTokenStore(redis) : undefined;

// ── 5. Core services ───────────────────────────────────────────────
const nonceManager = new NonceManager(redis);  // D2 fail-closed: requires Redis
const siweVerifier = new SiweVerifier(nonceManager, config);
const sessions = new SessionManager();
const duelState = new DuelStateManager();
const duelCreator = new DuelCreator(
  clients.walletClient, clients.publicClient,
  nonceQueue, config,  // positional exception — stable ordered deps
);

// ── 6. Domain subsystems (factory pattern) ─────────────────────────
const { chessManager, chessBot, clockTicker, engineDetectionDrain } =
  bootstrapChess({ config, bus, sessions, redis });
const pong = createPongBootstrap({ bus, duelCreator, duelState, drawSeedService });
const { healthServer, pauseController } = bootstrapHealthServer({ ... });

// ── 7. WS server ───────────────────────────────────────────────────
const wsServer = new WsServer(httpServer, {
  config, sessions, siweVerifier, matchmaking, duelCreator,
  duelState, nonceManager, publicClient: clients.publicClient,
  bus, deliveryManager, playerMutex,
  chessManager, chessBot, pongManager: pong.manager,
  pauseController, fencingToken,
  resumeTokenStore,
});

// ── 8. Background services (factory) ───────────────────────────────
const { duelReaper, matchmakingTick, balanceMonitor } =
  startBackgroundServices({ redis, matchmaking, sessions, duelState, ... });

// ── 9. Shutdown (factory) ──────────────────────────────────────────
const shutdown = createShutdownHandler({
  timeoutMs, steps: async () => { /* drain order matters */ },
});
process.on('SIGTERM', () => void shutdown('SIGTERM'));
```

// 3. Wire services — inject deps
const bus = new TypedEventBus();
const siweVerifier = new SiweVerifier(nonceManager, config);
const sessions = new SessionManager();
const duelState = new DuelStateManager();
const duelCreator = new DuelCreator(
  clients.walletClient,
  clients.publicClient,
  nonceQueue,
  config,
);

const wsServer = new WsServer(healthServer, {
  config, sessions, siweVerifier, matchmaking, duelCreator,
  duelState, nonceManager, publicClient: clients.publicClient,
  bus, deliveryManager, playerMutex, chessManager, ...
});
```

**Principle:** Constructors and factories are called ONLY here. Domain modules never call `createPublicClient()` or `getRedisClient()` directly. The polymorphic selection pattern (`redis ? RedisImpl : InMemoryImpl`) is the primary DI mechanism: the interface is the contract, the implementation is selected at the boundary.

---

## 7. CryptoDuels Dependency Graph

```
bootstrap.ts (composition root — ~399 lines)
│ index.ts (thin entry — 22 lines, calls bootstrap.main())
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

| Service | Key Deps |
|---|---|
| `DuelCreator` | walletClient, publicClient, NonceQueue, Config (4 positional — factory pattern exception) |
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
import { createMatchmaker } from "../services/matchmaker.js";
import type { MatchmakerDeps } from "../services/matchmaker.js";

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

### Note — ioredis 6.0.0 + legacy reply mapping (2026-08)

ioredis v6 changed the default to RESP3 protocol but enables **legacy reply mapping** by default to maintain v5 wire compatibility. All DI interfaces in the codebase (`IRedisClient`, Redis shape in deps objects, `HandlerDeps.redis`) continue to work unchanged — no type or API changes required. The `as unknown as Type` cast pattern for `vi.fn()` mocks remains valid.

### Note — ioredis-mock removido (2026-08)

`ioredis-mock` fue removido del proyecto. No tiene soporte para ioredis v6 (último release apunta a v5). Los tests usan `vi.fn()` con factories en `__tests__/factories/` — el mismo patrón cubierto en §8 Pattern B. `vi.mock('ioredis')` no se necesita: la mock se aplica a nivel de módulo ES via las factories inyectadas. tsx ^4.23.12 es el test runner (executa TS), no un reemplazo de ioredis-mock.

---

## 9. Deps Object Pattern

Never use more than 3 positional constructor arguments. Use a typed `deps` object instead. In CryptoDuels, the `WsServerDeps` interface has 10+ fields:

```typescript
// BAD — positional args, order matters, breaks on refactor
new DuelCreator(walletClient, publicClient, nonceQueue, config); // 4 positional (factory pattern exception — fixed deps order)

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

Note: `DuelCreator` is a documented exception — it uses 4 positional constructor args because its dependencies are stable, ordered, and the constructor rarely changes. All other services use deps objects.

Adding a new dep only touches the interface and the composition root — not the callsites.

---

## Reference material

El contenido de profundidad de este documento vive en [`references/10-when-not-to-use-di.md`](references/10-when-not-to-use-di.md): 10. When NOT to Use DI, 10.6 When to Graduate to a Container (awilix), 11. Anti-Patterns, 12. AsyncLocalStorage as Injectable Context, 13. Reference Map.

Full DI examples (types, composition root wiring, service deps, tests with injected mocks) in [`references/di-examples.md`](references/di-examples.md).

Rules for `verify-skills` in [`references/rules.yaml`](references/rules.yaml).
