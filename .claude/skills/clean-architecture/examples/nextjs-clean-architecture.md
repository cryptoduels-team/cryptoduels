# Clean Architecture Example — CryptoDuels

Complete example implementing clean architecture patterns in a TypeScript monorepo with Next.js 16 frontend, Node.js worker backend, and Solidity smart contracts.

## Project Structure

```
packages/shared/
├── domain/
│   ├── entities/
│   │   ├── Duel.ts                    # Duel entity (plain data)
│   │   ├── Player.ts                  # Player entity
│   │   └── TierConfig.ts             # Tier configuration
│   ├── models/
│   │   ├── GameResolver.ts            # seed → winner (pure logic)
│   │   ├── DuelStateMachine.ts        # Status transitions
│   │   └── FeeCalculator.ts           # Fee calculation (bps)
│   ├── ports/
│   │   ├── IVaultContract.ts          # Blockchain output port
│   │   ├── IMatchmaker.ts             # Matchmaking output port
│   │   └── IVRFProvider.ts            # VRF output port
│   └── errors/
│       └── DomainError.ts             # DomainError hierarchy (no barrel)

apps/worker/src/                        # Screaming Architecture — domain folders
├── index.ts                           # Composition root (DI wiring)
├── matchmaking/                       # DOMAIN: pair players
│   ├── queue.ts
│   ├── matcher.ts
│   └── types.ts
├── duels/                             # DOMAIN: duel lifecycle
│   ├── creator.ts                     # Sends createDuel tx
│   ├── resolver.ts                    # Listens DuelResolved
│   ├── canceller.ts
│   └── state.ts                       # DuelStateMachine (pure domain)
├── operator/                          # DOMAIN: operator wallet
│   ├── signer.ts                      # Nonce queue + signing
│   ├── gas.ts
│   └── retry.ts
├── events/                            # DOMAIN: blockchain event bridge
│   ├── listener.ts                    # viem subscription
│   ├── processor.ts                   # raw log → domain event
│   └── recovery.ts                    # Startup state rebuild
├── auth/                              # DOMAIN: SIWE
│   └── siwe.ts
└── ws/                                # DOMAIN: WebSocket server
    ├── server.ts
    ├── handlers.ts
    └── sessions.ts

apps/web/src/
├── app/                               # Route groups ONLY — minimal wiring
│   ├── (lobby)/
│   │   └── page.tsx                   # Imports from lobby/ domain
│   ├── (games)/
│   ├── (wallet)/
│   └── layout.tsx
├── duels/                             # DOMAIN: duel lifecycle UI
│   ├── components/                    # DuelCard, DuelResult, DuelHistory
│   ├── hooks/                         # useDuelStatus, useDuelHistory
│   └── types.ts
├── games/                             # DOMAIN: game plugins (OCP extension)
│   ├── coin-flip/
│   ├── dice/
│   ├── higher-lower/
│   └── registry.ts
├── wallet/                            # DOMAIN: deposit/withdraw flows
│   ├── deposit/
│   ├── withdraw/
│   └── hooks/                         # useBalance, useDeposit, useWithdraw
├── lobby/                             # DOMAIN: matchmaking UI
│   ├── queue/
│   ├── tier-select/
│   └── hooks/                         # useQueue, useMatchmaking
├── auth/                              # DOMAIN: SIWE authentication
│   ├── siwe/
│   └── hooks/                         # useAuth, useSession
└── shared/                            # Cross-domain utilities ONLY
    ├── ui/                            # shadcn wrappers
    ├── hooks/                         # useWebSocket, useOnChainEvent
    └── lib/                           # cn(), formatUSDC(), constants
```

## Domain Layer

### Domain Errors (Error Hierarchy)

```typescript
// packages/shared/domain/errors/index.ts

export abstract class DomainError extends Error {
    abstract readonly code: string
    abstract readonly statusCode: number

    constructor(message: string, public readonly details?: unknown) {
        super(message)
        this.name = this.constructor.name
    }
}

export class NotFoundError extends DomainError {
    readonly code = 'NOT_FOUND'
    readonly statusCode = 404

    constructor(public readonly resource: string, id?: string) {
        super(`${resource} not found${id ? `: ${id}` : ''}`)
    }
}

export class ForbiddenError extends DomainError {
    readonly code = 'FORBIDDEN'
    readonly statusCode = 403

    constructor(action: string, reason?: string) {
        super(`Access denied: ${action}${reason ? `. ${reason}` : ''}`)
    }
}

export class ConflictError extends DomainError {
    readonly code = 'CONFLICT'
    readonly statusCode = 409

    constructor(resource: string, field?: string) {
        super(`${resource} already exists${field ? ` (${field})` : ''}`)
    }
}

export class BusinessRuleError extends DomainError {
    readonly code = 'UNPROCESSABLE'
    readonly statusCode = 422

    constructor(message: string) {
        super(message)
    }
}
```

### Entity (Domain Types)

```typescript
// packages/shared/domain/entities/Duel.ts

export enum DuelStatus {
    NONE = 0,
    ACTIVE = 1,
    RESOLVED = 2,
    CANCELLED = 3,
}

export enum GameType {
    CoinFlip = 0,
    Dice = 1,
    HigherLower = 2,
}

export interface Duel {
    id: bigint
    player1: string      // address
    player2: string      // address
    amount: bigint       // USDC in 6 decimals
    gameType: GameType
    status: DuelStatus
    winner: string | null
    createdBlock: bigint
    resolvedBlock: bigint | null
}

export interface TierConfig {
    id: string
    amount: bigint       // USDC entry amount (6 decimals)
    feeBps: number       // fee in basis points
    active: boolean
}
```

### Domain Model (Business Logic)

```typescript
// packages/shared/domain/models/DuelStateMachine.ts
import { DuelStatus } from '../entities/Duel'
import { ForbiddenError } from '../errors/DomainError'

const VALID_TRANSITIONS: Record<DuelStatus, DuelStatus[]> = {
    [DuelStatus.NONE]: [DuelStatus.ACTIVE],
    [DuelStatus.ACTIVE]: [DuelStatus.RESOLVED, DuelStatus.CANCELLED],
    [DuelStatus.RESOLVED]: [],
    [DuelStatus.CANCELLED]: [],
}

export class InvalidTransitionError extends ForbiddenError {
    constructor(
        public currentStatus: DuelStatus,
        public targetStatus: DuelStatus,
    ) {
        const available = VALID_TRANSITIONS[currentStatus]
        super('change duel status', `Valid transitions: ${available.join(', ')}`)
        this.name = 'InvalidTransitionError'
    }
}

export const DuelStateMachine = {
    validateTransition(current: DuelStatus, target: DuelStatus): void {
        const allowed = VALID_TRANSITIONS[current]
        if (!allowed.includes(target)) {
            throw new InvalidTransitionError(current, target)
        }
    },

    isTerminal(status: DuelStatus): boolean {
        return status === DuelStatus.RESOLVED || status === DuelStatus.CANCELLED
    },

    canCancel(status: DuelStatus): boolean {
        return status === DuelStatus.ACTIVE
    },
}
```

### Domain Model (Value Calculations)

```typescript
// packages/shared/domain/models/FeeCalculator.ts
import { BusinessRuleError } from '../errors/DomainError'

export class FeeError extends BusinessRuleError {
    constructor(message: string) {
        super(message)
        this.name = 'FeeError'
    }
}

export const FeeCalculator = {
    /**
     * fee = (2 × entryAmount × feeBps) / 10000
     * All values in USDC base units (6 decimals).
     */
    calculateFee(entryAmount: bigint, feeBps: number): bigint {
        if (entryAmount <= 0n) {
            throw new FeeError('Entry amount must be positive')
        }
        if (feeBps < 0 || feeBps > 10000) {
            throw new FeeError('Fee basis points must be between 0 and 10000')
        }
        return (2n * entryAmount * BigInt(feeBps)) / 10000n
    },

    /**
     * Distribute fee: 20% RON holder + 20% treasury + 60% ops
     */
    distributeFee(totalFee: bigint): { ron: bigint; treasury: bigint; ops: bigint } {
        const ron = (totalFee * 20n) / 100n
        const treasury = (totalFee * 20n) / 100n
        const ops = totalFee - ron - treasury // remainder goes to ops
        return { ron, treasury, ops }
    },

    /**
     * Prize = 2 × entryAmount - fee
     */
    calculatePrize(entryAmount: bigint, feeBps: number): bigint {
        const fee = this.calculateFee(entryAmount, feeBps)
        return 2n * entryAmount - fee
    },
}
```

## Port Layer (Output Ports)

### Repository/Contract Interfaces

```typescript
// packages/shared/domain/ports/IVaultContract.ts

export interface IVaultContract {
    getDuel(duelId: bigint): Promise<Duel>
    getBalance(player: string): Promise<bigint>
    createDuel(player1: string, player2: string, amount: bigint, gameType: number): Promise<string>
    cancelDuel(duelId: bigint): Promise<string>
    getTierConfig(tierId: string): Promise<TierConfig>
}

// packages/shared/domain/ports/IMatchmaker.ts

export interface MatchRequest {
    player: string
    gameType: GameType
    tierId: string
}

export interface IMatchmaker {
    enqueue(request: MatchRequest): Promise<void>
    dequeue(gameType: GameType, tierId: string): Promise<string | null>
    remove(player: string): Promise<void>
    isQueued(player: string): Promise<boolean>
}

// packages/shared/domain/ports/IVRFProvider.ts

export interface IVRFProvider {
    requestRandomSeed(duelId: bigint): Promise<string> // tx hash
    getVRFCost(): Promise<bigint> // cost in RON
}
```

### Direct Imports (No Barrel)

Do NOT create `packages/shared/domain/ports/index.ts`. Import from the source file directly:

```typescript
// CORRECT — explicit source imports (no barrel)
import type { IVaultContract } from '@cryptoduels/shared/domain/ports/IVaultContract'
import type { IMatchmaker, MatchRequest } from '@cryptoduels/shared/domain/ports/IMatchmaker'
import type { IVRFProvider } from '@cryptoduels/shared/domain/ports/IVRFProvider'
import { DuelStatus, GameType } from '@cryptoduels/shared/domain/entities/Duel'
import type { Duel, TierConfig } from '@cryptoduels/shared/domain/entities/Duel'

// NEVER — barrel import that defeats tree-shaking and slows Jest
// import type { IVaultContract, IMatchmaker } from '@cryptoduels/shared/domain/ports'
```

The only acceptable `index.ts` is the package entry point declared in `package.json#exports`
for `packages/shared` itself — not one per subfolder.

> **Continúa en** [`nextjs-clean-architecture-infra-and-tests.md`](nextjs-clean-architecture-infra-and-tests.md) — Infrastructure adapters (Ronin/Redis), DI container, application services, WebSocket delivery adapter, and full test suite.
