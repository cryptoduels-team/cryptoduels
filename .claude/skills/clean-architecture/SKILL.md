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

### 3. Humble Object
Separate logic that is hard to test (blockchain, WebSocket) from logic that is easy to test (game resolution, fee calculation).

## Hexagonal Architecture (Ports & Adapters)

```
┌─────────────────────────────────────────────────────────────┐
│                      DRIVING ADAPTERS                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐    │
│  │ Next.js  │  │ WebSocket│  │  Cron    │  │  Tests   │    │
│  │ Routes   │  │ Handlers │  │  Jobs    │  │  Mocks   │    │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘    │
│       │             │             │             │           │
│       ▼             ▼             ▼             ▼           │
│  ╔═══════════════════════════════════════════════════════╗  │
│  ║                    INPUT PORTS                        ║  │
│  ║  ┌─────────────────┐  ┌─────────────────────────────┐ ║  │
│  ║  │ DuelService     │  │ MatchmakingService          │ ║  │
│  ║  │ (Use Cases)     │  │ (Use Cases)                 │ ║  │
│  ║  └────────┬────────┘  └──────────────┬──────────────┘ ║  │
│  ╠═══════════╪══════════════════════════╪════════════════╣  │
│  ║           ▼          DOMAIN          ▼                ║  │
│  ║  ┌─────────────────────────────────────────────────┐  ║  │
│  ║  │  Models          │  Errors        │  Ports      │  ║  │
│  ║  │  GameResolver    │  DuelError     │  Interfaces │  ║  │
│  ║  │  FeeCalculator   │  InvalidTier   │             │  ║  │
│  ║  │  DuelStateMachine│                │             │  ║  │
│  ║  └─────────────────────────────────────────────────┘  ║  │
│  ╠═══════════════════════════════════════════════════════╣  │
│  ║                   OUTPUT PORTS                        ║  │
│  ║  ┌──────────────────┐  ┌────────────────────────────┐ ║  │
│  ║  │ IVaultContract   │  │ IMatchmaker                │ ║  │
│  ║  │ (Interface)      │  │ (Interface)                │ ║  │
│  ║  │ IVRFProvider     │  │ INotificationService       │ ║  │
│  ║  └────────┬─────────┘  └──────────────┬─────────────┘ ║  │
│  ╚═══════════╪══════════════════════════╪════════════════╝  │
│              ▼                          ▼                   │
│  ┌───────────────────┐  ┌────────────────────────────────┐ │
│  │ RoninVaultAdapter │  │ RedisMatchmaker                │ │
│  │ (viem + Ronin)    │  │ (ioredis)                      │ │
│  │ RoninVRFAdapter   │  │ WebSocketNotifier              │ │
│  └───────────────────┘  └────────────────────────────────┘ │
│                      DRIVEN ADAPTERS                        │
└─────────────────────────────────────────────────────────────┘
```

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

```
contracts/                          # On-chain (Solidity)
├── src/
│   ├── CryptoDuelsVault.sol       # Escrow, VRF, fees (UUPS)
│   └── GameResolver.sol           # Pure: seed → winner
├── test/
│   └── CryptoDuelsVault.test.ts
└── deploy/

apps/worker/                        # Backend (Node.js)
├── src/
│   ├── handlers/                  # Driving adapters (WS handlers)
│   ├── services/                  # Application services
│   ├── domain/                    # Domain models (pure logic)
│   │   ├── game-resolver.ts
│   │   └── fee-calculator.ts
│   ├── adapters/                  # Driven adapters
│   │   ├── ronin-vault.ts         # viem contract interactions
│   │   └── redis-matchmaker.ts
│   └── ports/                     # Interfaces
│       ├── vault-contract.ts
│       └── matchmaker.ts

apps/web/                           # Frontend (Next.js)
├── src/app/                       # App Router pages
├── src/components/                # UI components
└── src/hooks/                     # Wallet, contract hooks

packages/shared/                    # Shared between apps
├── src/
│   ├── types.ts                   # Duel, GameType, DuelStatus
│   ├── duel-status.ts             # Transition map
│   └── constants.ts               # Addresses, ABIs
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
- **[examples/nextjs-clean-architecture.md](examples/nextjs-clean-architecture.md)** — Complete example (needs CryptoDuels adaptation)
