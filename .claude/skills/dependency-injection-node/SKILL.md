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
    - "**/infra/interfaces.ts"
  priority: 70
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/di-examples.md` — load only when needing concrete composition root or factory function code examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. Patrones DI sin framework siguen vigentes. Node.js 24.15.0 LTS: `require(esm)` marcado estable (PR #60959). TypeScript 6.0 (23 mar 2026): bridge hacia TS 7 (Go nativo, Beta 21 abr 2026, ~10× más rápido); `strict: true` por defecto, target mínimo ES2015. `Symbol.metadata` llegó a Stage 3 (TC39 may 2023) pero implementación de runtimes aún incompleta — `reflect-metadata` sigue siendo polyfill necesario para DI por tipos en runtime. Confirmado TSKaigi 2026 (mayo 2026): InversifyJS, tsyringe, TypeDI, TypeORM y NestJS **aún no han migrado** a TC39 Stage 3 — la ausencia de parameter decorators y `--emitDecoratorMetadata` bloquea la migración. tsyringe: sin mantenimiento activo (fork comunitario: `tsyringe-neo`); InversifyJS migrado a monorepo. awilix v10: nuevo `strict mode` (ver §10.5). **Drift detectado (2026-05-22):** el worker real supera los ~25 servicios en la composition root — se mantiene DI manual por decisión explícita (ver §10.5 actualizado). Interfaces reales en `infra/interfaces.ts`, no en `types/deps.ts`. Tests usan `vi.fn()` dentro de objetos manuales (patrón legítimo — ver §8 actualizado).

# Dependency Injection — Node.js Worker (No Framework)

## 1. Why DI Without Frameworks

CryptoDuels worker has grown to ~25+ services in the composition root (non-trivial for manual wiring). Manual DI is still the chosen approach — here's why.

Heavy DI containers (InversifyJS, tsyringe, NestJS) require `reflect-metadata` — a custom polyfill (not a TC39 standard). The situation as of 2026:

1. **`Symbol.metadata` Stage 3 ≠ runtime ready.** The TC39 decorator-metadata proposal reached Stage 3 in May 2023, but most runtimes (V8, SpiderMonkey) have not shipped the feature yet. `reflect-metadata` — the polyfill used by Inversify/tsyringe — is a proprietary mechanism unrelated to the TC39 spec and remains a liability.
2. **tsyringe: effectively unmaintained.** `microsoft/tsyringe` has had no releases and issues sit untriaged. Active fork: `tsyringe-neo`. Not recommended for new projects.
3. **InversifyJS: Stage 3 decorator support pending.** Issue #1507 tracks this. Team migrating to monorepo — API surface in flux.
4. **Decorator syntax locks architecture.** Classes annotated with `@Injectable()` become non-trivial to test without the container. A deps object has zero ceremony.
5. **Toolchain friction.** esbuild and swc support standard TC39 decorators, but `reflect-metadata` side effects still require careful handling.

Plain TypeScript constructor injection delivers:
- Full type safety at compile time
- Zero extra dependencies
- Swappable deps passed at construction (real in prod, fakes in tests)
- Readable wiring in one file

**Rule:** Manual DI is viable even at 25+ services if each service's deps are clearly defined as interfaces.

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
// apps/worker/src/infra/interfaces.ts  ← real location in CryptoDuels
export interface IMatchmakingQueue {
  addPlayer(address: `0x${string}`, tierId: number, gameType: GameType | undefined): Promise<AddResult>;
  removePlayer(address: `0x${string}`, disconnect?: boolean): Promise<boolean>;
  tryMatch(tierId: number, gameType: GameType | undefined): Promise<MatchResult | null>;
  // ... full contract in infra/interfaces.ts
}

// Two concrete implementations — selected at composition root:
// matchmaking/queue.ts (in-memory, dev/test)
export class MatchmakingQueue implements IMatchmakingQueue { ... }

// matchmaking/redis-queue.ts (distributed, prod)
export class RedisMatchmakingQueue implements IMatchmakingQueue {
  constructor(private readonly redis: Redis) {}
  // receives Redis client — never calls new Redis() internally
}

// In index.ts — the ONLY place where concrete types are chosen:
const matchmaking: IMatchmakingQueue = redis
  ? new RedisMatchmakingQueue(redis)
  : new MatchmakingQueue();
```

The class never creates its own Redis connection. It receives one — real in production, fake in tests.

---

## 4. Interfaces as Contracts

Define the minimum surface each dependency exposes. Do not copy the full library type — only what services actually call.

**Real interfaces in CryptoDuels** live in `apps/worker/src/infra/interfaces.ts`:

| Interface | Concrete implementations | Selection |
|---|---|---|
| `IMatchmakingQueue` | `MatchmakingQueue` (in-memory) / `RedisMatchmakingQueue` | `REDIS_URL` present → Redis |
| `ISessionManager` | `SessionManager` | always |
| `INonceQueue` | `NonceQueue` | always |
| `ICheckpointStore` | `InMemoryCheckpointStore` / `RedisCheckpointStore` | `REDIS_URL` present → Redis |

The dual-implementation pattern (`IMatchmakingQueue`) is a key benefit of DI: the composition root selects the concrete class at startup, domain code is unaware.

**Rule:** Interfaces live in `apps/worker/src/infra/interfaces.ts` (worker-only) or `packages/shared/` (cross-package). Never in `types/deps.ts` — that path does not exist in CryptoDuels.

---

## 5. Style: Classes vs. Factory Functions

**CryptoDuels worker uses classes predominantly** (`new MatchmakingQueue()`, `new SessionManager()`, etc.). viem clients use a factory (`createClients(config)` in `operator/clients.ts`). Both are valid — the key is that construction happens only in the composition root.

For handlers and stateless services, factory functions remain valid. This is the pattern used in `event-driven-architecture` handlers.

```typescript
// services/matchmaker.ts — factory-style (valid alternative to class)
export interface MatchmakerDeps {
  redis: IMatchmakingQueue; // use the real interface, not a Redis wrapper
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

In CryptoDuels: `apps/worker/src/index.ts`. The composition root uses `async function main()` to allow `await` at startup (RPC verification, nonce sync, Redis connect):

```typescript
// apps/worker/src/index.ts  ← THE COMPOSITION ROOT

async function main(): Promise<void> {
  // 1. Load config and validate all required env vars
  const clients = createClients(config);            // operator/clients.ts

  // 2. Select implementations based on Redis availability
  const matchmaking: IMatchmakingQueue = redis
    ? new RedisMatchmakingQueue(redis)
    : new MatchmakingQueue();
  const checkpointStore: ICheckpointStore = redis
    ? new RedisCheckpointStore(redis)
    : new InMemoryCheckpointStore();

  // 3. Wire domain services with their deps
  const duelCreator = new DuelCreator(clients.walletClient, clients.publicClient, nonceQueue, config);
  const wsServer = new WsServer(httpServer, { sessions, matchmaking, duelCreator, bus, ... });
  // ...
}

main().catch((err) => { logger.error('worker:fatal', ...); process.exit(1); });
```

**Principle:** Constructors are called ONLY here. Domain modules never call `new Redis()` or `createPublicClient()` directly. The full reference wiring is in `references/di-examples.md`.

---

## 7. CryptoDuels Dependency Graph (actual, 2026)

```
index.ts (composition root)
├── config (validated env vars)
├── createClients(config) → publicClient, walletClient, wsPublicClient, operatorAccount
├── Redis (optional — REDIS_URL)
│   ├── RedisMatchmakingQueue (implements IMatchmakingQueue)
│   ├── RedisCheckpointStore (implements ICheckpointStore)
│   └── PlayerMutex
├── TypedEventBus (bus)
├── NonceQueue(publicClient, operatorAccount)
├── DuelCreator(walletClient, publicClient, nonceQueue, config)
├── DuelStateManager
├── ChessGameManager(config, onGameEnd)
│   ├── ChessBot(chessManager, config, onBotMove)
│   ├── ClockTicker(chessManager)
│   └── OrphanHandler(chessManager, config)
├── ChessResolver(duelCreator, duelState)
├── SessionManager
├── DeliveryManager(sessions)
├── WsServer(httpServer, { sessions, matchmaking, duelCreator, bus, ... })
├── Heartbeat(sessions)
├── StatsBroadcaster(matchmaking, sessions, bus)
├── EventProcessor(duelState, sessions, matchmaking, bus, publicClient, ...)
├── EventListener(publicClient, wsPublicClient, config, processor, checkpointStore)
├── DuelReaper(duelState, duelCreator, matchmaking, sessions, publicClient, config)
└── HealthServer({ publicClient, getOnlineCount, getQueueDepth, ... })
```

**Note:** ~25+ services wired. Well past the "15 services" threshold but DI manual se mantiene por elección (ver §10.5).

---

## 8. Testing with DI

No module patching, no `jest.mock("ioredis")`. Create a minimal object that satisfies the interface — either hand-built fakes or `vi.fn()` stubs inside a typed object. Both are correct.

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

**Two accepted patterns in CryptoDuels:**

1. **Minimal fake object** (preferred for stateful deps like Redis): implement the interface with an in-memory store. Assertions are exact and deterministic. See `matchmaker.test.ts` in `references/di-examples.md`.

2. **`vi.fn()` inside a typed stub** (accepted for I/O-heavy deps): used in `__tests__/factories/handler-deps.ts`. The stub implements the interface shape with `vi.fn()` plus `as unknown as InterfaceType`. Valid when behavior detail is irrelevant to the test.

```typescript
// Pattern 2 — vi.fn() stub (from handler-deps.ts)
import { vi } from 'vitest';
const duelCreator: HandlerDeps['duelCreator'] = {
  createDuel: vi.fn().mockResolvedValue(undefined),
} as unknown as HandlerDeps['duelCreator'];
```

**Anti-pattern:** `jest.mock("ioredis")` or `vi.mock("../infra/redis.js")` — patches modules globally, breaks with ESM, creates import-order sensitivity.

**Vitest 4 `vi.fn(class {...})`:** useful for testing code that calls `new ClassName()` internally. For DI-based services that receive constructed deps, this is unnecessary.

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

**CryptoDuels current state (2026):** ~25+ services in `index.ts` — the "graduate at 15" threshold has been crossed. Manual DI is kept by explicit decision: `index.ts` is well-structured, each service's deps are explicit, and the startup order matters (RPC verify → nonce sync → Redis → services). A container would obscure that order.

**Revisit awilix if any of these appear:**
- Per-duel request scoping with auto-injected correlation ID
- New services that cause wiring boilerplate to obscure startup logic
- Team growth where `index.ts` becomes a frequent source of merge conflicts

**Why awilix over Inversify/tsyringe if/when the time comes:**
- `asFunction` / `asClass` resolvers map 1:1 to existing `createX(deps)` and `new X(deps)` patterns
- No `reflect-metadata` or decorators required
- ESM-native — `"module": "NodeNext"` supported natively
- `SINGLETON` / `SCOPED` / `TRANSIENT` lifetime management without decorator magic
- `InferCradleType<typeof container>` provides full TypeScript inference on the resolved container

**awilix v10 strict mode** (nuevo en 2026): detecta y lanza error cuando un singleton depende de un transient no-value, y desactiva singleton resolution en scopes — evita bugs de lifetime leaks silenciosos. Habilitar en proyectos nuevos que adopten awilix.

**Por qué NO Inversify ni tsyringe (confirmado TSKaigi 2026, mayo 2026):** InversifyJS, tsyringe, TypeDI y NestJS **aún no han migrado** a TC39 Stage 3 decorators. El bloqueo es estructural: la spec Stage 3 no incluye parameter decorators ni `--emitDecoratorMetadata`, lo que requeriría cambios de API mayores. Estos proyectos siguen en `--experimentalDecorators` + `reflect-metadata` sin fecha de migración. tsyringe: sin releases activos desde 2023, fork `tsyringe-neo` con adopción limitada.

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
// infra/interfaces.ts (or a dedicated context-types file)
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
// services/matchmaker.ts (factory-style example)
export interface MatchmakerDeps {
  matchmaking: IMatchmakingQueue; // real interface from infra/interfaces.ts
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

**Referencias externas:**
- [Martin Fowler — Dependency Composition](https://martinfowler.com/articles/dependency-composition.html) — artículo canónico sobre composition root y DI sin contenedores
- [TSKaigi 2026 — Stage 3 Decorators: what works and what doesn't](https://speakerdeck.com/susisu/tskaigi-2026) — confirmación de mayo 2026 del bloqueo de migración en InversifyJS/tsyringe/TypeDI

Full code examples in `references/di-examples.md`.
