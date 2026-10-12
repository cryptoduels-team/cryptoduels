# dependency-injection-node — reference material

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
| Logger | Yes — singleton | Cross-cutting concern, custom JSON logger (ambient infra, exempt from injection per §11 of SKILL.md) |
| Config | Yes — injected | Needed for testability (override `botEnabled`, etc.) |
| SessionManager | No | In-memory Map, no external dependency (ISessionManager) |
| DuelStateManager | No | In-memory Map, no external dependency (DuelStateManagerDeps) |
| PauseController | No | Health-driven state machine, cross-cutting, not injected |
| VolumeCap | Yes (setter) | Wired after Redis via `nonceQueue.setVolumeCap(volumeCap)` — setter injection pattern |
| ResumeTokenStore | Yes | Conditional Redis-backed store, injected in WsServerDeps |
| ChessBot | Yes | External process, injected via bootstrapChess factory return |
| FencingToken | Yes | Conditional Redis-backed, injected in WsServerDeps |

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

**CryptoDuels current state:** 35+ services wired in bootstrap.ts (including ChessGameManager, Pong, CompensationMonitor, DuelReaper, HealthServer, EngineAnalysisQueue, VrfCoordinatorGuard, DrawSeedService, PauseController, etc.). Still under the 15 root *distinct dependency types* threshold because many services share the same deps (publicClient, EventBus, Config, sessions). The polymorphic selection pattern + shared deps keeps wiring manageable. Revisit when wiring becomes non-obvious or when per-duel request scoping becomes a real requirement.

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
| Mixing composition root logic into domain files | `bootstrap.ts` does wiring; domain files receive wired deps |
| Setter injection for optional late-bound deps | `VolumeCap` uses `nonceQueue.setVolumeCap()` because VolumeCap needs Redis but NonceQueue was wired before Redis connected — documented exception, not a general pattern |
| Wrapping viem clients in custom interfaces | Structural typing is sufficient — viem shapes are already well-typed |

---

## 12. AsyncLocalStorage as Injectable Context

For per-request/per-duel context propagation (correlation IDs, request-scoped logger child, traceId for distributed tracing), `AsyncLocalStorage` slots cleanly into the DI model — it is just another infra dep wired at the composition root. Node.js has `AsyncLocalStorage` since v13.9.0 / v12.16.0, so no version requirement beyond the current LTS.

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

**Cross-reference:** `error-handling-patterns` and `monitoring-observability` use this same store for correlation IDs across the duel pipeline (WS receive → matchmaker → operator-sender).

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
| `ws-protocol` | WsServerDeps interface extends HandlerDeps (15+ fields, ws/types.ts) |
| `chess-anti-cheat` | ChessBot, EngineAnalysisQueue injected via bootstrapChess factory |
| `pwa-mobile-optimization` | N/A — kept for completeness |

Full code examples in `references/di-examples.md` (legacy wiring examples — see `bootstrap.ts` for current composition root).
