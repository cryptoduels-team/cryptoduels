---
name: dependency-injection-node
description: >-
  Dependency injection patterns for CryptoDuels Node.js worker without
  heavy frameworks. Constructor injection, composition root pattern,
  factory functions for handlers/services, interface-based contracts,
  testability (inject mocks without mock libraries), and applying DI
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
  priority: 70
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/di-examples.md` — load only when needing concrete composition root or factory function code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-07-11. Patrones DI sin framework siguen vigentes. Node.js 24 LTS: `require(esm)` estable. TypeScript 6.0 (marzo 2026): `strict: true` por defecto, target ES2023, `ReturnType<typeof createX>` sin fricción en factories anidadas. Decoradores TC39 Stage 3 estables en TS 5.x/6.0 sin flags (ver §1 actualizado) — pero `Symbol.metadata` aún no está en Stage 3, por lo que la DI basada en metadatos de tipos en runtime sigue siendo territorio de librerías propietarias (`reflect-metadata`). Vitest 4.1.10: `vi.fn(class {...})` disponible pero irrelevante para tests DI puros (ver §8). Awilix sigue siendo la opción de escape recomendada si se supera el umbral de ~15 servicios (ver §10.5). La decisión "no frameworks pesados" sigue firme para CryptoDuels: 6 deps root no justifican la complejidad adicional.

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

| Dependency | Interface | Concrete |
|---|---|---|
| Redis client | `IRedisClient` | `ioredis.Redis` |
| viem public client | `IPublicClient` | `viem.createPublicClient(...)` |
| viem wallet client | `IWalletClient` | `viem.createWalletClient(...)` |
| Event bus | `IEventBus` | `EventEmitter3` |
| WebSocket server | `IWsServer` | `ws.WebSocketServer` |
| Logger | `ILogger` | `pino(...)` |

Interface example:

```typescript
export interface IEventBus {
  emit(event: string, ...args: unknown[]): boolean;
  on(event: string, listener: (...args: unknown[]) => void): this;
  off(event: string, listener: (...args: unknown[]) => void): this;
}
```

**Rule:** Interfaces belong in `packages/shared/` if used across packages, or `apps/worker/src/types/deps.ts` if worker-only.

---

## 5. Factory Functions (Functional Style)

For handlers and stateless services, prefer factory functions over classes. This is the pattern used in `event-driven-architecture` handlers.

```typescript
// types/deps.ts
export interface MatchmakerDeps {
  redis: IRedisClient;
  eventBus: IEventBus;
  logger: ILogger;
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
    logger.info({ playerId, opponent, tier }, "duel matched");
    eventBus.emit("duel:matched", { playerId, opponent, tier });
  }

  return { tryMatch };
}

export type Matchmaker = ReturnType<typeof createMatchmaker>;
```

**Rule:** Use factory functions for stateless logic. Use classes when you need lifecycle methods (`start()`, `stop()`) or when implementing an interface that requires `this`.

---

## 6. Composition Root

The composition root is the **single file** where every concrete implementation is instantiated and wired. Everything above it uses interfaces; nothing below it leaks into domain code.

In CryptoDuels: `apps/worker/src/index.ts`

```typescript
// apps/worker/src/index.ts  ← THE COMPOSITION ROOT

import Redis from "ioredis";
import { createPublicClient, createWalletClient, http } from "viem";
import EventEmitter from "eventemitter3";
import { WebSocketServer } from "ws";
import pino from "pino";
import { createMatchmaker } from "./services/matchmaker.js";
import { createOperatorSender } from "./services/operator-sender.js";
import { MatchmakingQueue } from "./services/matchmaking-queue.js";

// 1. Build infrastructure
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const redis = new Redis(process.env.REDIS_URL!);
const publicClient = createPublicClient({ transport: http(process.env.RONIN_RPC_URL!) });
const walletClient = createWalletClient({ transport: http(process.env.RONIN_RPC_URL!) });
const eventBus = new EventEmitter();
const wss = new WebSocketServer({ port: Number(process.env.PORT ?? 3001) });

// 2. Wire services — inject deps
const queue = new MatchmakingQueue(redis);
const matchmaker = createMatchmaker({ redis, eventBus, logger });
const operatorSender = createOperatorSender({ walletClient, logger });

// 3. Start
eventBus.on("duel:matched", operatorSender.handleDuelMatched);
logger.info("worker started");
```

**Principle:** Constructors and factories are called ONLY here. Domain modules never call `new Redis()` or `createPublicClient()` directly.

---

## 7. CryptoDuels Dependency Graph

```
index.ts (composition root)
├── Redis (ioredis)
│   ├── MatchmakingQueue
│   ├── NonceStore
│   ├── MutexManager
│   └── SessionCache
├── PublicClient (viem)
│   ├── EventListener
│   └── BalanceQuery
├── WalletClient (viem)
│   └── OperatorSender
├── EventBus (eventemitter3)
│   ├── Matchmaker
│   ├── DuelResolver
│   └── NotificationHandler
├── WsServer (ws)
│   └── ConnectionManager
└── Logger (pino)
    └── everything
```

| Service | Deps |
|---|---|
| `MatchmakingQueue` | `IRedisClient` |
| `NonceStore` | `IRedisClient` |
| `MutexManager` | `IRedisClient` |
| `Matchmaker` | `IRedisClient`, `IEventBus`, `ILogger` |
| `OperatorSender` | `IWalletClient`, `ILogger` |
| `EventListener` | `IPublicClient`, `IEventBus`, `ILogger` |
| `ConnectionManager` | `IWsServer`, `IEventBus`, `ILogger` |
| `DuelResolver` | `IPublicClient`, `IEventBus`, `ILogger` |

---

## 8. Testing with DI

No `jest.mock()`. No module patching. Create a minimal object that satisfies the interface.

```typescript
// __tests__/matchmaker.test.ts
import { createMatchmaker } from "../services/matchmaker.js";
import type { IRedisClient, IEventBus, ILogger } from "../types/deps.js";

const makeRedis = (store: Map<string, string> = new Map()): IRedisClient => ({
  get: async (key) => store.get(key) ?? null,
  set: async (key, value) => { store.set(key, value); return "OK"; },
  del: async (key) => { store.delete(key); return 1; },
});

const makeEventBus = () => {
  const emitted: Array<{ event: string; args: unknown[] }> = [];
  const bus: IEventBus = {
    emit: (event, ...args) => { emitted.push({ event, args }); return true; },
    on: () => bus,
    off: () => bus,
  };
  return { bus, emitted };
};

const noopLogger: ILogger = {
  info: () => {}, warn: () => {}, error: () => {}, debug: () => {},
};

test("enqueues player when no opponent", async () => {
  const store = new Map<string, string>();
  const { bus } = makeEventBus();
  const matchmaker = createMatchmaker({ redis: makeRedis(store), eventBus: bus, logger: noopLogger });

  await matchmaker.tryMatch("player-a", 1);

  expect(store.get("queue:1")).toBe("player-a");
});

test("emits duel:matched when opponent exists", async () => {
  const store = new Map([["queue:1", "player-a"]]);
  const { bus, emitted } = makeEventBus();
  const matchmaker = createMatchmaker({ redis: makeRedis(store), eventBus: bus, logger: noopLogger });

  await matchmaker.tryMatch("player-b", 1);

  expect(emitted[0]?.event).toBe("duel:matched");
  expect(store.has("queue:1")).toBe(false);
});
```

**Benefits over `jest.mock`:**
- Works with any test runner (vitest, node:test, mocha)
- No import order sensitivity
- Errors are TypeScript compile errors, not runtime surprises
- Store state is explicit per test (no global mock contamination)

**Note — Vitest 4 `vi.fn(class {...})`:** Vitest 4 introduced clean class mock syntax (`vi.fn(class { greet = vi.fn() })`). This is useful when testing code that uses `new ClassName()` internally. For DI-based services in CryptoDuels, it is largely unnecessary: services receive already-constructed mocks via their deps object, so there is no `new` call to intercept. The minimal fake-object pattern above remains the preferred approach.

---

## 9. Deps Object Pattern

Never use more than 3 positional constructor arguments. Use a typed `deps` object instead.

```typescript
// BAD — positional args, order matters, breaks on refactor
new OperatorSender(walletClient, publicClient, logger, eventBus, redis);

// GOOD — named deps object, extensible, self-documenting
export interface OperatorSenderDeps {
  walletClient: IWalletClient;
  publicClient: IPublicClient;
  logger: ILogger;
  eventBus: IEventBus;
}

export function createOperatorSender(deps: OperatorSenderDeps) { ... }
```

Adding a new dep only touches the interface and the composition root — not the callsites.

---

## 10. When NOT to Use DI

| Module type | DI needed? | Reason |
|---|---|---|
| Pure functions (`utils/math.ts`) | No | No side effects |
| Constants / config (`constants.ts`) | No | Static values |
| Type definitions (`types/*.ts`) | No | Compile-time only |
| Validators (`zod` schemas) | No | Pure, deterministic |
| Error classes | No | No external state |
| `EventEmitter` itself | Yes | Shared stateful bus |
| Redis client | Yes | External I/O |
| viem clients | Yes | External I/O |
| Logger | Yes — usually singleton | Cross-cutting concern |

---

## 10.5 When to Graduate to a Container (awilix)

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

**CryptoDuels current state:** 6–8 root services. Manual wiring is still the right call. Revisit when the service count crosses 15 or when per-duel request scoping becomes a real requirement.

---

## 11. Anti-Patterns

| Anti-pattern | Why it's wrong |
|---|---|
| DI container for 5 services | Overhead for no benefit — manual wiring is 20 lines |
| Service locator (`Container.get(...)` in domain code) | Hidden dependencies, untestable in isolation |
| `new Redis()` inside a service method | Bypasses injection, creates new connection per call |
| Global singletons (`export const redis = new Redis()`) | Impossible to swap in tests, order-of-import races |
| `jest.mock("ioredis")` instead of injecting | Fragile, runner-specific, breaks with ESM |
| Passing `null` for unused deps in tests | Use minimal interface implementations instead |
| Interface for every single utility | Only model things that have side effects or swap points |
| Injecting the DI container itself into services | Container becomes a service locator — defeats the purpose |
| Constructors with 8+ positional args | Always use a deps object for 3+ deps |
| Mixing composition root logic into domain files | `index.ts` does wiring; domain files receive wired deps |

---

## 12. AsyncLocalStorage as Injectable Context (Node 24+)

For per-request/per-duel context propagation (correlation IDs, request-scoped logger child, traceId for Sentry), Node 24's `AsyncLocalStorage` slots cleanly into the DI model — it is just another infra dep wired at the composition root.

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
  eventBus: IEventBus;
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
| `event-driven-architecture` | Handler factory pattern — same `createHandler(deps)` shape |
| `clean-architecture` | Dependency inversion principle, domain vs. infrastructure layers |
| `testing-patterns` | Unit test structure, fake implementations, test isolation |
| `resilience-patterns` | Retry/circuit-breaker wrappers implement the same interface |
| `concurrency-patterns` | Mutex and nonce queue are injectable services |

Full code examples in `references/di-examples.md`.
