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
    - "**/index.ts"
    - "**/*service*"
    - "**/*factory*"
    - "**/types/**"
    - "**/infra/**"
  priority: 70
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/di-examples.md` — load only when needing concrete composition root or factory function code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-09-08. Patrones DI sin framework siguen vigentes. TypeScript ~6.0: `strict: true` obligatorio (REQUIRE de GAGA), target ES2023, `ReturnType<typeof createX>` sin fricción en factories anidadas. Decoradores TC39 Stage 3 estables en TS 5.x sin flags — pero `Symbol.metadata` aún no está en Stage 3, por lo que la DI basada en metadatos de tipos en runtime sigue siendo territorio de librerías propietarias (`reflect-metadata`). Vitest 4.1.11+: `vi.fn()` es el pattern principal de mocking en los tests del worker (ver §8 actualizado). `vi.when()` disponible desde Vitest 4.1+ pero no usado en el códigobase todavía. ioredis 6.0.0 con legacy reply mapping por defecto (backward compatible con la API de v5, las interfaces de DI no cambian). jose ^6.2.10 no afecta las interfaces de SIWE auth (verificador inyectado). `ioredis-mock` removido — sin soporte para ioredis v6; los tests usan factories con `vi.fn()` (§8 Pattern B). **Effect 4.0.0-rc.112**: se usa en 20+ archivos del worker para RPC resilience (circuit breaker, retry, timeout) como API funcional pura (`Effect.gen`, `Effect.retry`, `Effect.Ref`). ADR 0009 decidió explícitamente NO usar Effect Layer/Context como mecanismo de DI — plain functions + WeakMap (ver `effect-circuit-breaker.ts`, `effect-rpc-layer.ts`). Effect no reemplaza el composition root manual; es una librería de efectos colaterales, no un contenedor DI. Awilix sigue siendo la opción de escape recomendada si se supera el umbral de ~15 servicios (ver §10.6). La decisión "no frameworks pesados" sigue firme para CryptoDuels.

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
// types/deps.ts
export interface IRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode?: string, duration?: number): Promise<unknown>;
  del(key: string): Promise<number>;
}

// services/matchmaking-queue.ts
import type { IRedisClient } from "../types/deps.js";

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
// index.ts — selected by config, not by runtime detection
const checkpointStore: ICheckpointStore = redis
  ? new RedisCheckpointStore(redis)
  : new InMemoryCheckpointStore();

const matchmaking: IMatchmakingQueue = redis
  ? new RedisMatchmakingQueue(redis)
  : new MatchmakingQueue();
```

This is the DI pattern in CryptoDuels: not a container, not factories everywhere — but an interface with conditional `new` at the composition root based on infrastructure availability (Redis presence). The interface is the contract; the implementation is transparent to consumers.

---

## 5. Factory Functions (Functional Style)

For handlers and stateless services, prefer factory functions over classes. In CryptoDuels, the `logger` shape is `{ info(action, details?), warn(action, details?), error(action, details?), debug(action, details?) }` — a custom JSON logger, not a pino child.

```typescript
// types/deps.ts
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

In CryptoDuels: `apps/worker/src/index.ts`

```typescript
// apps/worker/src/index.ts  ← THE COMPOSITION ROOT (467 lines in reality)

import { config } from './config.js';
import { createClients } from './operator/clients.js';       // viem public + wallet clients
import { getRedisClient } from './infra/redis.js';           // ioredis (conditional)
import { TypedEventBus } from './infra/event-bus.js';       // node:events (typed)
import { logger } from './logger.js';                       // custom JSON logger
import { MatchmakingQueue } from './matchmaking/queue.js';  // in-memory impl
import { RedisMatchmakingQueue } from './matchmaking/redis-queue.js'; // redis impl
import { RedisCheckpointStore, InMemoryCheckpointStore } from './infra/checkpoint-store.js';
import { PlayerMutex } from './infra/player-mutex.js';
import { DuelCreator } from './duels/creator.js';
import { SessionManager } from './ws/sessions.js';
import { WsServer } from './ws/server.js';
import { Heartbeat } from './ws/heartbeat.js';
import ...

// 1. Build infrastructure (conditional — Redis might not exist)
const clients = createClients(config); // publicClient + walletClient + wsPublicClient
const redisEnabled = config.redisUrl.length > 0;
const redis = redisEnabled ? getRedisClient({ url: config.redisUrl }) : null;
if (redis) await redis.connect();

// 2. Select implementations by config (polymorphic pattern)
const matchmaking: IMatchmakingQueue = redis
  ? new RedisMatchmakingQueue(redis)
  : new MatchmakingQueue();

const checkpointStore: ICheckpointStore = redis
  ? new RedisCheckpointStore(redis)
  : new InMemoryCheckpointStore();

const playerMutex = redisEnabled ? new PlayerMutex(redis) : null;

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
index.ts (composition root — 467 lines)
├── Redis (ioredis, conditional)
│   ├── RedisMatchmakingQueue / MatchmakingQueue (polymorphic)
│   ├── RedisCheckpointStore / InMemoryCheckpointStore (polymorphic)
│   ├── PlayerMutex (conditional)
│   └── FencingToken (conditional)
├── Viem Clients (createClients())
│   ├── publicClient
│   │   ├── EventListener (watches on-chain events)
│   │   ├── DuelCreator (on-chain tx)
│   │   ├── DuelReaper (cleanup)
│   │   └── OperatorBalanceMonitor
│   ├── walletClient
│   │   └── DuelCreator (on-chain tx)
│   └── wsPublicClient
│       └── EventListener (WebSocket subscription)
├── TypedEventBus (node:events, domain-events keyed)
│   ├── CompensationMonitor (listens CompensationEscalation)
│   ├── ChessResolver (listens ChessGameEnded)
│   ├── PongResolver (listens PongGameEnded)
│   ├── EventProcessor (listens DuelCreated, DuelResolved, etc.)
│   └── StatsBroadcaster (listens MatchmakingUpdated)
├── WsServer (ws library)
│   ├── Heartbeat (ping/pong)
│   ├── SessionManager (ISessionManager)
│   ├── DeliveryManager (WS message delivery)
│   └── StatsBroadcaster (queue depth to WS)
├── Logger (custom JSON, singleton)
│   └── everything
├── HealthServer (HTTP health checks)
└── Config (plain object, injected)
    ├── DuelCreator
    ├── SiweVerifier
    └── many others

| Service | Key Deps |
|---|---|
| `DuelCreator` | walletClient, publicClient, NonceQueue, Config |
| `EventListener` | publicClient, wsPublicClient, Config, CheckpointStore |
| `EventProcessor` | DuelState, Sessions, Matchmaking, EventBus, publicClient |
| `MatchmakingQueue` | (in-memory) — no external deps |
| `RedisMatchmakingQueue` | Redis client shape |
| `SessionManager` | (none — in-memory Map) |
| `WsServer` | HTTP server, WsServerDeps (10+ deps via single object) |
| `ChessGameManager` | Config, game-end callback |
| `PongBootstrap` | EventBus, DuelCreator, DuelState |
| `CompensationMonitor` | EventBus |
| `OperatorBalanceMonitor` | publicClient, operator account address |
| `DuelReaper` | DuelState, DuelCreator, Matchmaking, Sessions, publicClient, Config |
| `NonceQueue` | publicClient, operator account address |
| `PlayerMutex` | Redis client shape |
| `DeliveryManager` | Sessions |

Note: Many services depend on the EventBus for loose coupling. The EventBus is the primary cross-cutting dependency — it decouples event producers (EventListener, WsServer message handlers) from consumers (ChessResolver, PongResolver, EventProcessor).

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

### Note — `vi.when()` (Vitest 4+)

`vi.when(fn)` allows conditional mocking — the mock only resolves when `fn` returns true. Useful for complex multi-step async flows where a mock should only activate after a certain state. Not yet used in the CryptoDuels codebase but available in Vitest 4.1+.

### Note — `vi.fn(class {...})` (Vitest 4)

Vitest 4 introduced clean class mock syntax. For DI-based services in CryptoDuels, it is largely unnecessary: services receive already-constructed mocks via their deps object, so there is no `new` call to intercept. The minimal fake-object pattern and `vi.fn()` patterns above remain the preferred approaches.

### Note — ioredis 6.0.0 + legacy reply mapping (2026-08)

ioredis v6 changed the default to RESP3 protocol but enables **legacy reply mapping** by default to maintain v5 wire compatibility. All DI interfaces in the codebase (`IRedisClient`, Redis shape in deps objects, `HandlerDeps.redis`) continue to work unchanged — no type or API changes required. The `as unknown as Type` cast pattern for `vi.fn()` mocks remains valid.

### Note — ioredis-mock removido (2026-08)

`ioredis-mock` fue removido del proyecto. No tiene soporte para ioredis v6 (último release apunta a v5). Los tests usan `vi.fn()` con factories en `__tests__/factories/` — el mismo patrón cubierto en §8 Pattern B. `vi.mock('ioredis')` no se necesita: la mock se aplica a nivel de módulo ES via las factories inyectadas. tsx ^4.23.12 es el test runner (executa TS), no un reemplazo de ioredis-mock.

---

## 9. Deps Object Pattern

Never use more than 3 positional constructor arguments. Use a typed `deps` object instead. In CryptoDuels, the `WsServerDeps` interface has 10+ fields:

```typescript
// BAD — positional args, order matters, breaks on refactor
new DuelCreator(walletClient, publicClient, nonceQueue, config); // 4 positional

// GOOD — named deps object, extensible, self-documenting
// index.ts:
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
});
```

**Rule:** When a service has 3+ deps, use a deps object (interface is typed, e.g. `WsServerDeps`, `HandlerDeps`, `RecoveryDeps`). The object shape is declared as an `interface` in the consumer's file or co-located module.

Adding a new dep only touches the interface and the composition root — not the callsites.

---

## 10. When NOT to Use DI

| Module type | DI needed? | Reason |
|---|---|---|
| Pure functions (`lib/json.ts`, `lib/correlation-id.ts`) | No | No side effects |
| Constants / config (`constants/tiers.ts`) | No | Static values |
| Type definitions (`types/*.ts`) | No | Compile-time only |
| Zod schemas (`schemas/*.ts`) | No | Pure, deterministic |
| Error classes (`errors/*.ts`) | No | No external state |
| `TypedEventBus` | No | It IS the dependency, not a consumer |
| `InMemoryCheckpointStore` | No | Pure in-memory state, no I/O |
| `MatchmakingQueue` (in-memory) | No | Uses no external I/O |
| Redis client | Yes | External I/O, conditional availability |
| viem clients | Yes | External I/O, injected via `createClients()` |
| Logger | Yes — singleton | Cross-cutting concern, custom JSON logger |
| Config | Yes — injected | Needed for testability (override `botEnabled`, etc.) |
| SessionManager | No | In-memory Map, no external dependency |
| DuelStateManager | No | In-memory Map, no external dependency |

---

## 10.6 When to Graduate to a Container (awilix)

Manual wiring stays optimal up to ~15 services. Beyond that, consider [awilix](https://github.com/jeffijoe/awilix) — the closest fit to the CryptoDuels factory-function style.

**Graduation criteria — any of these triggers the conversation:**
- More than ~15 root services being wired in `index.ts`
- Per-request scoping needed (e.g. per-duel logger child with correlation ID auto-injected)
- Repetitive wiring boilerplate that obscures startup logic

**Why awilix over Inversify/tsyringe for this project:**
- `asFunction` resolver maps 1:1 to the existing `createX(deps)` pattern — no class refactor needed
- No `reflect-metadata` or decorators required
- ESM-native (`opts.esModules: true`) — async `loadModules` via `import()`
- Lifetime management (`SINGLETON`, `SCOPED`, `TRANSIENT`) without decorator magic
- `InferCradleFromResolvers<typeof registrations>` gives full TypeScript inference on the container

**Migration path:** The `createMatchmaker(deps)` factory functions need zero changes. Only `index.ts` changes — replace manual `const x = createX({ ... })` calls with `container.register({ matchmaker: asFunction(createMatchmaker).singleton() })`.

**CryptoDuels current state:** 25+ services wired in index.ts (including ChessGameManager, Pong, CompensationMonitor, DuelReaper, HealthServer, etc.). Still under the 15 root *distinct dependency types* threshold because many services share the same deps (publicClient, EventBus, Config). The polymorphic selection pattern + shared deps keeps wiring manageable. Revisit when wiring becomes non-obvious or when per-duel request scoping becomes a real requirement.

---

## 11. Anti-Patterns

| Anti-pattern | Why it's wrong |
|---|---|
| DI container for 25 services wired in index.ts | Overhead for no benefit — manual wiring + interfaces is 20 lines per service |
| Service locator (`Container.get(...)` in domain code) | Hidden dependencies, untestable in isolation |
| `new Redis()` inside a service method | Bypasses injection, creates new connection per call |
| Global singletons (`export const redis = new Redis()`) | Impossible to swap in tests, order-of-import races |
| Ambient infra as singleton (`export const logger = {...}`) | Accepted — logger/config/metrics are process-global by design (see §10 deps table); only stateful I/O services must be injected |
| `jest.mock("ioredis")` instead of injecting | Fragile, runner-specific, breaks with ESM |
| Passing `null` for unused deps in tests | Use minimal interface implementations instead |
| Interface for every single utility | Only model things that have side effects or swap points |
| Injecting the DI container itself into services | Container becomes a service locator — defeats the purpose |
| Constructors with 8+ positional args | Use a deps object (e.g. `WsServerDps`) for 3+ deps |
| Mixing composition root logic into domain files | `index.ts` does wiring; domain files receive wired deps |
| Wrapping viem clients in custom interfaces | Structural typing is sufficient — viem shapes are already well-typed |

---

## 12. AsyncLocalStorage as Injectable Context

For per-request/per-duel context propagation (correlation IDs, request-scoped logger child, traceId for Sentry), `AsyncLocalStorage` slots cleanly into the DI model — it is just another infra dep wired at the composition root. Node.js has `AsyncLocalStorage` since v13.9.0 / v12.16.0, so no version requirement beyond the current LTS.

```typescript
// types/deps.ts
import type { AsyncLocalStorage } from "node:async_hooks";

export interface RequestContext {
  correlationId: string;
  playerId?: string;
  traceId?: string;
}

export type IContextStore = AsyncLocalStorage<RequestContext>;
```

```typescript
// apps/worker/src/index.ts (composition root)
import { AsyncLocalStorage } from "node:async_hooks";

const contextStore: IContextStore = new AsyncLocalStorage();

const matchmaker = createMatchmaker({
  redis,
  eventBus,
  logger,
  contextStore, // ← inyectable, mockeable en tests
});
```

```typescript
// services/matchmaker.ts
export interface MatchmakerDeps {
  redis: IRedisClient;
  eventBus: TypedEventBus;
  logger: ILogger;
  contextStore: IContextStore;
}

export function createMatchmaker(deps: MatchmakerDeps) {
  const { redis, eventBus, logger, contextStore } = deps;

  async function handlePlayerJoined(payload: PlayerJoinedPayload): Promise<void> {
    const ctx = contextStore.getStore();
    const childLogger = ctx ? logger.child({ correlationId: ctx.correlationId }) : logger;
    childLogger.info({ playerId: payload.playerId }, "player joined queue");
    // ... rest of logic
  }

  return { handlePlayerJoined };
}
```

In tests: pass a fresh `new AsyncLocalStorage()` (zero cost, no globals leaked between tests). For tests that don't care about context, omit `.run(...)` — `getStore()` returns `undefined` and the service handles it gracefully.

**Why injectable instead of imported singleton?** Two parallel test files importing the same module would share the store and contaminate each other. Injection keeps each test isolated.

**Cross-reference:** `error-handling-patterns` and `monitoring-observability` use this same store for correlation IDs across the duel pipeline (WS receive → matchmaker → operator-sender → Sentry span).

---

## 13. Reference Map

| Skill | Relation |
|---|---|
| `event-driven-architecture` | TypedEventBus domain events — same EventBus wiring pattern |
| `clean-architecture` | Dependency inversion principle, domain vs. infrastructure layers |
| `testing-patterns` | Unit test structure, fake implementations, test isolation |
| `resilience-patterns` | Retry/circuit-breaker wrappers implement the same interface |
| `concurrency-patterns` | Mutex and nonce queue are injectable services (PlayerMutex, NonceQueue) |
| `matchmaking-engine` | IMatchmakingQueue polymorphic selection (Redis vs in-memory) |
| `duel-state-recovery` | CheckpointStore interface (RedisCheckpointStore vs InMemoryCheckpointStore) |
| `operator-wallet-management` | viem walletClient/walletAccount injected via createClients() |
| `ws-protocol` | WsServerDeps interface — the largest deps shape (~10 fields) |

Full code examples in `references/di-examples.md` (if it exists).
