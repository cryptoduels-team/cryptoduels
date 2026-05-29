---
name: clean-architecture
description: >-
  SOLID principles, hexagonal architecture, ports and adapters, and DDD tactical patterns
  for maintainable backends. Use when implementing clean architecture, decoupling services,
  separating domain logic, or creating testable architecture.
trigger: "cuando implementes SOLID, arquitectura hexagonal, ports/adapters, o DDD"
scope: shared
auto_invoke:
  - "implementar clean architecture"
  - "desacoplar servicios"
  - "separar logica de dominio"
  - "crear arquitectura testeable"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

## Critical Rules

- Screaming Architecture: folder names express the business domain, NEVER the technical layer. Allowed at root: `duels/`, `games/`, `wallet/`, `lobby/`, `matchmaking/`, `history/`, `auth/`. FORBIDDEN at workspace root: `components/`, `services/`, `utils/`, `helpers/`, `hooks/`, `lib/` (except the designated `src/shared/` and `src/lib/`).
- NO barrel exports (`index.ts` re-exporting everything) — they cause bundle bloat in `apps/web` and break tree-shaking. Always import from the explicit source file: `import { Foo } from '@cryptoduels/shared/src/games/pong/physics'`.
- SRP (Single Responsibility, Uncle Bob's actor rule): each module is responsible to ONE actor. `DuelManager` doing game-resolve + persistence is BAD; split into `GameResolver` (Game rules actor) + `DuelRepository` (Infrastructure actor).
- Open/Closed via plugin interfaces, not `if/else` chains on type discriminator. `GameResolver` should iterate a `Map<GameType, GamePlugin>`; adding a new game type means implementing the plugin, not modifying the resolver. Pong, Chess, CoinFlip all share the same `GamePlugin` interface.
- Interface Segregation: split fat interfaces by ROLE. `IVault` with deposit/withdraw/createDuel/resolveDuel/setFees is BAD. Split into `IPlayerVault` (deposit/withdraw), `IOperatorVault` (createDuel), `IAdminVault` (setFees). Each consumer depends only on the role it uses.
- Dependency Inversion + Hexagonal: domain layer (game logic, duel state machine) at the center, defines PORTS (`IRpcClient`, `IRedisQueue`, `IUsdcContract`) as interfaces. Adapters live at the edges and implement those ports. Domain code NEVER imports infrastructure — only the interface.
- Repository pattern for persistence: domain entities are plain TypeScript, repositories live in adapters. The duel state machine works against `IDuelRepository`, not against Redis or Postgres directly. Mocking the repo in tests is trivial because the port is an interface.
- Domain events as first-class artifacts: `DuelResolvedEvent`, `MatchmadeEvent`, `DepositCompletedEvent`. Domain code emits the event, infrastructure dispatches (WS broadcast, on-chain emit, analytics). Decouples write-side from read-side, enables CQRS later if needed.
- Enforce boundaries with tooling: TypeScript Project References between workspace packages (each `tsconfig.json` references its dependencies explicitly, build fails on cycles); ESLint `boundaries` plugin or `import/no-restricted-paths` blocks cross-layer imports (`apps/web` cannot import from `apps/worker/src`).
- Liskov: subtypes are behaviorally substitutable. `PongGamePlugin` MUST honor the `GamePlugin` contract (same resolve signature, same exception semantics) — surprising the resolver from a subclass is a Liskov violation and a source of production bugs.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/hexagonal-architecture.md` — load only when implementing ports and adapters or planning the hexagonal architecture layers
> - `examples/nextjs-clean-architecture.md` — load only when the user asks for a concrete Next.js clean architecture example (domain layer, entities, ports)
> - `examples/nextjs-clean-architecture-infra-and-tests.md` — load only when the user needs infrastructure adapters, DI container, application services, or test examples
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

> Verificado: 2026-05-29. Sin delta conceptual — SOLID/hexagonal/DDD son evergreen. Corrección de consistencia: eliminado `ports/index.ts # Barrel re-exports` del árbol en `examples/nextjs-clean-architecture.md` (contradecía la Critical Rule no-barrel); rutas `from '../errors'` reemplazadas por `from '../errors/DomainError'` (explícitas, sin barrel).

# Clean Architecture Patterns

Build maintainable, testable backends with SOLID principles and hexagonal architecture.

## SOLID Principles (TypeScript / Next.js)

### S - Single Responsibility (The Actor Rule)

> "A module should be responsible to one, and only one, actor." (Uncle Bob)

```typescript
// BAD: Responsible to game logic AND persistence
class DuelManager {
    resolve(seed: bigint): Address { /* ... */ }  // Game logic
    save(): void { /* ... */ }                     // Persistence
}

// GOOD: Split by Actor
class GameResolver {  // Actor: Game rules
    resolve(gameType: GameType, seed: bigint, p1: Address, p2: Address): Address { /* ... */ }
}

class DuelRepository {  // Actor: Infrastructure
    save(duel: Duel): Promise<void> { /* ... */ }
}
```

### O - Open/Closed (Extension vs Modification)

```typescript
// BAD: Modifying class for new game types
class GameResolver {
    resolve(type: number, seed: bigint) {
        if (type === 0) { /* CoinFlip */ }
        else if (type === 1) { /* Dice */ }
    }
}

// GOOD: Extensible via Interface
interface GamePlugin {
    resolve(seed: bigint, p1: Address, p2: Address): Address
}

class CoinFlipPlugin implements GamePlugin { /* ... */ }
class DicePlugin implements GamePlugin { /* ... */ }
```

### L - Liskov Substitution (Behavioral Subtyping)

> Subtypes must be substitutable for their base types.

### I - Interface Segregation (No Fat Interfaces)

```typescript
// BAD: Fat Interface
interface IVault {
    deposit(): void
    withdraw(): void
    createDuel(): void
    resolveDuel(): void
    setFees(): void  // admin only
}

// GOOD: Role Interfaces
interface IPlayerVault { deposit(): void; withdraw(): void }
interface IOperatorVault { createDuel(): void }
interface IAdminVault { setFees(): void }
```

### D - Dependency Inversion (Abstractions First)

```typescript
// BAD: High-level depends on Low-level
class MatchmakingService {
    private redis = new Redis()  // Direct coupling!
}

// GOOD: Both depend on Abstraction
interface IMatchmaker {
    enqueue(player: Address, gameType: GameType, tierId: number): Promise<void>
    dequeue(gameType: GameType, tierId: number): Promise<Address | null>
}

class RedisMatchmaker implements IMatchmaker { /* ... */ }
class InMemoryMatchmaker implements IMatchmaker { /* for tests */ }
```

## Official Rules (Uncle Bob)

### 1. The Dependency Rule
Source code dependencies must point only **INWARD**, toward higher-level policies.

### 2. Screaming Architecture
Your architecture should tell readers what the system *does*: `create-duel`, `resolve-duel`, not `controllers`, `models`.

**CryptoDuels uses Screaming Architecture throughout.** Folders are named by business domain, never by technical layer:

```
# WRONG — technical layers (forbidden in CryptoDuels)
apps/worker/src/
├── controllers/
├── services/
├── models/
└── adapters/

# CORRECT — business domains (actual project structure)
apps/worker/src/
├── matchmaking/      # domain: pair players
├── duels/            # domain: duel lifecycle
├── operator/         # domain: operator wallet
├── events/           # domain: on-chain event bridge
├── auth/             # domain: SIWE
└── ws/               # domain: WebSocket server

apps/web/src/
├── duels/            # domain: duel lifecycle UI
├── games/            # domain: game plugins (CoinFlip, Dice, HigherLower)
├── wallet/           # domain: deposit/withdraw flows
├── lobby/            # domain: matchmaking UI
└── auth/             # domain: SIWE auth
```

Rules:
- Each domain folder is self-contained (its own `components/`, `hooks/`, `types.ts`)
- `shared/` only for truly cross-domain utilities
- `app/` (Next.js App Router) holds route groups that import from domains — it is NOT a domain itself
- Tests live alongside domain code (`duels/__tests__/` or `duels/hooks/useDuelStatus.test.ts`)

### 3. Humble Object
Separate logic that is hard to test (blockchain, WebSocket) from logic that is easy to test (game resolution, fee calculation).

## Hexagonal Architecture (Ports & Adapters)

Capas de afuera hacia adentro:
- **Driving adapters**: Next.js routes, WebSocket handlers, cron jobs, test mocks
- **Input ports**: use cases / application services (`DuelService`, `MatchmakingService`)
- **Domain**: modelos puros, errores, interfaces de puerto (`IVaultContract`, `IMatchmaker`)
- **Output ports**: interfaces que el dominio necesita del exterior
- **Driven adapters**: `RoninVaultAdapter` (viem), `RedisMatchmaker` (ioredis)

> Diagrama detallado en [`references/hexagonal-architecture.md`](references/hexagonal-architecture.md)

## DDD Tactical Patterns

### Entity (Identity-based)

```typescript
interface Duel {
    id: bigint
    player1: Address
    player2: Address
    amount: bigint          // USDC in 6 decimals (uint256)
    fee: bigint
    gameType: GameType
    status: DuelStatus
    winner: Address | null
    createdBlock: bigint
}
```

### Value Object (Structural equality, immutable)

```typescript
class TierConfig {
    private constructor(
        readonly amount: bigint,    // USDC entry amount (6 decimals)
        readonly feeBps: number,    // basis points (e.g., 500 = 5%)
        readonly active: boolean
    ) {
        if (feeBps < 0 || feeBps > 10000) {
            throw new Error("feeBps must be 0-10000")
        }
    }

    static create(amount: bigint, feeBps: number, active: boolean): TierConfig {
        return new TierConfig(amount, feeBps, active)
    }

    calculateFee(): bigint {
        return (this.amount * 2n * BigInt(this.feeBps)) / 10000n
    }
}
```

### Domain Model (Business Logic)

```typescript
export const GameResolver = {
    resolve(gameType: GameType, seed: bigint, p1: Address, p2: Address): Address {
        switch (gameType) {
            case GameType.CoinFlip:
                return seed % 2n === 0n ? p1 : p2
            case GameType.Dice: {
                const d1 = (seed % 6n) + 1n
                const d2 = ((seed >> 8n) % 6n) + 1n
                if (d1 !== d2) return d1 > d2 ? p1 : p2
                return (seed >> 16n) % 2n === 0n ? p1 : p2
            }
            case GameType.HigherLower: {
                const v1 = (seed % 100n) + 1n
                const v2 = ((seed >> 8n) % 100n) + 1n
                if (v1 !== v2) return v1 > v2 ? p1 : p2
                return (seed >> 16n) % 2n === 0n ? p1 : p2
            }
            default:
                throw new Error(`Unknown game type: ${gameType}`)
        }
    },
}
```

## Directory Structure

The actual CryptoDuels project layout (Screaming Architecture — domain-first, not layer-first):

```
contracts/                          # On-chain (Solidity)
├── contracts/
│   ├── CryptoDuelsVault.sol       # Escrow, VRF, fees (UUPS)
│   └── GameResolver.sol           # Pure: seed → winner
├── test/
└── deploy/

apps/worker/src/                    # Backend (Node.js) — domain folders
├── matchmaking/                   # DOMAIN: pair players
│   ├── queue.ts                   # In-memory queue per game+tier
│   ├── matcher.ts                 # Match algorithm
│   └── types.ts
├── duels/                         # DOMAIN: duel lifecycle
│   ├── creator.ts                 # Send createDuel to contract
│   ├── resolver.ts                # Listen DuelResolved
│   ├── canceller.ts               # Cancel expired duels
│   └── state.ts                   # DuelStateMachine
├── operator/                      # DOMAIN: operator wallet
│   ├── signer.ts                  # Nonce queue + signing
│   ├── gas.ts                     # EIP-1559 estimation
│   └── retry.ts                   # Tx retry logic
├── events/                        # DOMAIN: on-chain event bridge
│   ├── listener.ts                # Subscribe to Vault events
│   ├── processor.ts               # DuelResolved → domain events
│   └── recovery.ts                # Rebuild state on startup
├── auth/                          # DOMAIN: SIWE verification
│   └── siwe.ts
└── ws/                            # DOMAIN: WebSocket server
    ├── server.ts                  # ws + heartbeat
    ├── handlers.ts                # Message routing
    └── sessions.ts                # Player session map

apps/web/src/                       # Frontend (Next.js) — domain folders
├── app/                           # Route groups ONLY (minimal)
│   ├── (lobby)/
│   ├── (games)/
│   └── (wallet)/
├── duels/                         # DOMAIN: duel lifecycle UI
├── games/                         # DOMAIN: game plugins
│   ├── coin-flip/
│   ├── dice/
│   ├── higher-lower/
│   └── registry.ts                # Plugin registry (Open/Closed)
├── wallet/                        # DOMAIN: deposit/withdraw
├── lobby/                         # DOMAIN: matchmaking UI
├── auth/                          # DOMAIN: SIWE
└── shared/                        # Truly cross-domain utilities only

packages/shared/src/                # Types + constants cross-app
├── types/                         # Duel, GameType, TierConfig, DuelStatus, Player
├── constants/                     # addresses, games, tiers
├── validation/                    # Zod schemas (normalize-address, etc.)
└── testing/                       # Test helpers (find-message, etc.)
```

## No Barrel Imports (RULE — enforce in code review)

Barrel files (`index.ts` que re-exporta todo un módulo) están **prohibidos** en CryptoDuels.
Siempre importar desde el archivo fuente directo.

**¿Por qué es dañino un barrel?**
- Bundle size: un barrel de componentes UI medido en producción pesó 210 KB vs 47 KB importando directo.
- Tree-shaking: los bundlers no pueden determinar qué exports están en uso; incluyen todo.
- Tests lentos: Jest carga el grafo entero de dependencias del barrel aunque solo necesite una función.
- Dependencias circulares: los barrels las ocultan hasta que explotan en runtime.

```typescript
// NEVER — barrel import
import { DuelStateMachine, FeeCalculator } from '@cryptoduels/shared/domain/models'
import { IVaultContract, IMatchmaker } from '@cryptoduels/shared/domain/ports'

// CORRECT — explicit source import
import { DuelStateMachine } from '@cryptoduels/shared/domain/models/DuelStateMachine'
import { FeeCalculator } from '@cryptoduels/shared/domain/models/FeeCalculator'
import type { IVaultContract } from '@cryptoduels/shared/domain/ports/IVaultContract'
import type { IMatchmaker } from '@cryptoduels/shared/domain/ports/IMatchmaker'

// NEVER in apps/web/ — barrel de dominio
import { DuelCard, useDuelStatus } from '@/duels'

// CORRECT
import { DuelCard } from '@/duels/components/DuelCard'
import { useDuelStatus } from '@/duels/hooks/useDuelStatus'
```

**Excepción aceptada**: `packages/shared/` puede tener un `index.ts` de package entry point
(lo que `package.json#exports` apunta), NO uno por subcarpeta interna.

## Domain Events (DDD Táctico)

Los domain events representan hechos del negocio que ya ocurrieron. Son la forma principal
de coordinar trabajo entre dominios sin acoplar servicios directamente.

```typescript
// packages/shared/domain/events/DuelEvents.ts
interface DomainEvent {
    readonly type: string
    readonly occurredAt: Date
}

// Nomenclatura: PastTense (algo que YA ocurrió)
interface DuelCreatedEvent extends DomainEvent {
    readonly type: 'duel.created'
    readonly duelId: bigint
    readonly player1: string
    readonly player2: string
    readonly gameType: GameType
    readonly amount: bigint
}

interface DuelResolvedEvent extends DomainEvent {
    readonly type: 'duel.resolved'
    readonly duelId: bigint
    readonly winner: string
    readonly seed: bigint
}

interface DuelCancelledEvent extends DomainEvent {
    readonly type: 'duel.cancelled'
    readonly duelId: bigint
    readonly reason: 'timeout' | 'participant_request'
}

type DuelEvent = DuelCreatedEvent | DuelResolvedEvent | DuelCancelledEvent
```

**Regla**: domain events NO cruzan bounded contexts via llamada directa.
El worker emite eventos internos (EventEmitter tipado); el adaptador WS los transforma
en mensajes de protocolo. Los eventos on-chain (logs de Vault) son integration events
procesados en `apps/worker/src/events/processor.ts`.

## Boundary Enforcement (TypeScript Project References + ESLint)

Estructura sin enforcement decae. Dos herramientas complementarias:

### TypeScript Project References

Declarar referencias explícitas en `tsconfig.json` de cada app/package:

```jsonc
// packages/shared/tsconfig.json — domain puro, sin dependencias externas
{
  "compilerOptions": { "composite": true },
  "references": []  // shared NO depende de nadie
}

// apps/worker/tsconfig.json — puede importar shared, no puede importar web
{
  "compilerOptions": { "composite": true },
  "references": [{ "path": "../../packages/shared" }]
}

// apps/web/tsconfig.json — puede importar shared, no puede importar worker
{
  "compilerOptions": { "composite": true },
  "references": [{ "path": "../../packages/shared" }]
}
```

El compilador rechaza cualquier import que viole las referencias declaradas → fronteras
arquitectónicas verificadas en build time, no solo en code review.

### ESLint import/no-restricted-paths

```js
// .eslintrc para apps/worker/
rules: {
  'no-restricted-imports': ['error', {
    patterns: [
      { group: ['next', 'next/*'], message: 'worker cannot import Next.js' },
      { group: ['../web/*', '../../apps/web/*'], message: 'worker cannot import web app' },
    ]
  }]
}
```

## Anti-Patterns (FORBIDDEN)

```typescript
// NEVER import infrastructure in domain
import { publicClient } from '../adapters/ronin'  // In domain layer!

// NEVER leak BigInt to JSON without conversion
export async function GET() {
    const balance = await vault.read.balances([address])
    return Response.json({ balance })  // BigInt not serializable!
}
// GOOD: balance.toString()

// NEVER have domain depend on framework
import { NextResponse } from 'next/server'
class DuelService {
    static async get(id: bigint) {
        if (!duel) return NextResponse.json({ error: 'Not found' }) // Framework in domain!
    }
}

// NEVER let worker resolve duels without on-chain confirmation
// The contract is the source of truth, not the worker
```

## Key Decisions

| Decision | Recommendation |
|----------|----------------|
| Interface vs Abstract Class | Use `interface` (structural typing) for ports |
| Domain entities | Use `interface` for data, objects for logic (e.g., `GameResolver`) |
| Validation | Zod schemas for API input, Solidity require/custom errors on-chain |
| Repository granularity | One per aggregate root (Vault for duels, Redis for matchmaking) |
| Error handling | Solidity custom errors on-chain, typed errors off-chain |
| DI Container | Simple object container for tests |
| Amount handling | BigInt throughout, formatUnits/parseUnits at display boundary |

## References

- **[references/hexagonal-architecture.md](references/hexagonal-architecture.md)** — Ports & adapters detallado, layer structure, testing strategy
- **[examples/nextjs-clean-architecture.md](examples/nextjs-clean-architecture.md)** — Domain layer: entities, ports, state machine, fee calculator (inner layers)
- **[examples/nextjs-clean-architecture-infra-and-tests.md](examples/nextjs-clean-architecture-infra-and-tests.md)** — Infrastructure adapters, DI container, application services, WebSocket adapter, and test suite (outer layers)

## Related Skills

| Skill | Relationship |
|-------|-------------|
| `dependency-injection-node` | DI without frameworks — constructor injection and composition root. Directly implements the Dependency Inversion principle used here. Worker's `index.ts` is the composition root that wires all port implementations. |
| `event-driven-architecture` | Internal event bus, domain events (`duel:resolved`, `matchmaking:paired`), CQRS lite, and event sourcing lite for startup recovery. Handlers implement SRP — one side effect per handler. |
| `state-machine-patterns` | `DuelStateMachine` is the canonical domain model for state transitions — pure logic, no infrastructure. |
| `resilience-patterns` | Retry and circuit-breaker wrappers implement the same port interfaces — transparent to domain code. |
| `testing-patterns` | Unit tests for pure domain models (no mocks), integration tests mock port interfaces via DI. |
