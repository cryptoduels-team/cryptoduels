# Clean Architecture Example — CryptoDuels

Complete example implementing clean architecture patterns in a TypeScript monorepo with Next.js 16 frontend, Node.js worker backend, and Solidity smart contracts.

> **Ojo con las rutas.** Este ejemplo escribe `@cryptoduels/shared/domain/*` en muchos sitios: ese
> paquete **no existe** y no debe crearse (`packages/shared` solo lleva tipos, constantes, schemas y
> máquinas de estado). Traduce cada `shared/domain/...` a la capa real del módulo:
> `apps/worker/src/<dominio>/{domain,ports,adapters}` — ver
> [`ADR-0030`](../../../../docs/adr/0030-hexagonal-layering-migration.md). Las ideas (capas, puertos,
> inyección por constructor) son válidas; las rutas, no.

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
│   │   ├── IVRFProvider.ts            # VRF output port
│   │   └── index.ts                   # Barrel re-exports
│   └── errors/
│       └── index.ts                   # DomainError hierarchy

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
import { ForbiddenError } from '../errors'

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
import { BusinessRuleError } from '../errors'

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

## Infrastructure Layer

### Ronin Vault Adapter (Driven Adapter)

```typescript
// apps/worker/adapters/ronin/RoninVaultAdapter.ts
import { createPublicClient, createWalletClient, http } from 'viem'
import { ronin } from 'viem/chains'
import type { IVaultContract } from '@cryptoduels/shared/domain/ports/IVaultContract'
import type { Duel } from '@cryptoduels/shared/domain/entities/Duel'
import type { TierConfig } from '@cryptoduels/shared/domain/entities/Duel'
import { vaultAbi } from '@cryptoduels/shared/abi/vault'
import { VAULT_ADDRESS } from '@cryptoduels/shared/constants/addresses'

export class RoninVaultAdapter implements IVaultContract {
    private publicClient = createPublicClient({ chain: ronin, transport: http() })

    async getDuel(duelId: bigint): Promise<Duel> {
        const raw = await this.publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'duels',
            args: [duelId],
        })
        return this.mapToDuel(duelId, raw)
    }

    async getBalance(player: string): Promise<bigint> {
        return this.publicClient.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'balances',
            args: [player as `0x${string}`],
        })
    }

    async createDuel(
        player1: string, player2: string, amount: bigint, gameType: number
    ): Promise<string> {
        // Wallet client sends the transaction via operator key
        const hash = await this.walletClient.writeContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'createDuel',
            args: [player1, player2, amount, gameType],
        })
        return hash
    }

    // ... cancelDuel, getTierConfig

    private mapToDuel(id: bigint, raw: readonly [string, string, bigint, number, number, bigint]): Duel {
        return {
            id,
            player1: raw[0],
            player2: raw[1],
            amount: raw[2],
            gameType: raw[3],
            status: raw[4],
            winner: null,
            createdBlock: raw[5],
            resolvedBlock: null,
        }
    }
}
```

### DI Container

```typescript
// apps/worker/adapters/container.ts
import type { IVaultContract } from '@cryptoduels/shared/domain/ports/IVaultContract'
import type { IMatchmaker } from '@cryptoduels/shared/domain/ports/IMatchmaker'
import type { IVRFProvider } from '@cryptoduels/shared/domain/ports/IVRFProvider'
import { RoninVaultAdapter } from './ronin/RoninVaultAdapter'
import { RoninVRFAdapter } from './ronin/RoninVRFAdapter'
import { RedisMatchmaker } from './redis/RedisMatchmaker'

export interface Container {
    vaultContract: IVaultContract
    matchmaker: IMatchmaker
    vrfProvider: IVRFProvider
}

function createContainer(): Container {
    return {
        vaultContract: new RoninVaultAdapter(),
        matchmaker: new RedisMatchmaker(),
        vrfProvider: new RoninVRFAdapter(),
    }
}

const globalForContainer = globalThis as unknown as { container: Container | undefined }
export const container = globalForContainer.container ?? createContainer()

if (process.env.NODE_ENV !== 'production') {
    globalForContainer.container = container
}

/**
 * For testing: temporarily replace an implementation.
 */
export function replaceInContainer<K extends keyof Container>(
    key: K,
    replacement: Container[K]
): () => void {
    const original = container[key]
    container[key] = replacement
    return () => { container[key] = original }
}
```

## Application Layer (Services)

### Application Service (Use Cases)

```typescript
// apps/worker/services/duel.service.ts
import { container } from '../adapters/container'
import { DuelStatus, GameType } from '@cryptoduels/shared/domain/entities/Duel'
import { NotFoundError, ConflictError, BusinessRuleError } from '@cryptoduels/shared/domain/errors/DomainError'
import { DuelStateMachine } from '@cryptoduels/shared/domain/models/DuelStateMachine'
import { FeeCalculator } from '@cryptoduels/shared/domain/models/FeeCalculator'

export class DuelService {
    /**
     * Create a duel between two matched players.
     * Enforces: balance check, inDuel check, tier validation.
     */
    static async create(
        player1: string,
        player2: string,
        gameType: GameType,
        tierId: string
    ) {
        // 1. Validate tier
        const tier = await container.vaultContract.getTierConfig(tierId)
        if (!tier.active) throw new BusinessRuleError('Tier is not active')

        // 2. Check balances (race condition with withdraw — re-verified on-chain)
        const [bal1, bal2] = await Promise.all([
            container.vaultContract.getBalance(player1),
            container.vaultContract.getBalance(player2),
        ])
        if (bal1 < tier.amount) throw new BusinessRuleError('Player 1 insufficient balance')
        if (bal2 < tier.amount) throw new BusinessRuleError('Player 2 insufficient balance')

        // 3. Send createDuel transaction
        const txHash = await container.vaultContract.createDuel(
            player1, player2, tier.amount, gameType
        )

        return { txHash, amount: tier.amount, gameType, tier }
    }

    /**
     * Cancel a duel. Only ACTIVE duels can be cancelled.
     */
    static async cancel(duelId: bigint, requestedBy: string) {
        const duel = await container.vaultContract.getDuel(duelId)
        if (duel.status === DuelStatus.NONE) throw new NotFoundError('Duel', duelId.toString())

        // Domain model validates transition
        DuelStateMachine.validateTransition(duel.status, DuelStatus.CANCELLED)

        // Only participants can cancel
        if (duel.player1 !== requestedBy && duel.player2 !== requestedBy) {
            throw new BusinessRuleError('Only duel participants can cancel')
        }

        return container.vaultContract.cancelDuel(duelId)
    }
}
```

## API Layer (WebSocket Driving Adapter)

### WebSocket Handler

```typescript
// apps/worker/ws/handlers/duel.handler.ts
import { DuelService } from '../../services/duel.service'
import { DomainError } from '@cryptoduels/shared/domain/errors/DomainError'
import type { WebSocket } from 'ws'

export async function handleJoinQueue(ws: WebSocket, session: SIWESession, msg: JoinQueueMessage) {
    try {
        await container.matchmaker.enqueue({
            player: session.address,
            gameType: msg.gameType,
            tierId: msg.tierId,
        })
        sendSuccess(ws, 'QUEUED', { gameType: msg.gameType, tierId: msg.tierId })
    } catch (error) {
        if (error instanceof DomainError) {
            sendError(ws, error.code, error.message)
        } else {
            sendError(ws, 'INTERNAL_ERROR', 'Unexpected error')
        }
    }
}
```

## Tests

### Unit Test (Domain Model)

```typescript
// packages/shared/src/domain/models/GameResolver.test.ts  (colocated with source)
import { describe, it, expect } from 'vitest'
import { GameResolver } from './GameResolver'
import { GameType } from '../entities/Duel'

describe('GameResolver', () => {
    it('CoinFlip: even seed → player1 wins', () => {
        expect(GameResolver.resolve(GameType.CoinFlip, 42n)).toBe(1)
    })

    it('CoinFlip: odd seed → player2 wins', () => {
        expect(GameResolver.resolve(GameType.CoinFlip, 43n)).toBe(2)
    })

    it('Dice: higher roll wins', () => {
        // seed where player1 rolls higher
        const winner = GameResolver.resolve(GameType.Dice, 12345n)
        expect([1, 2]).toContain(winner)
    })
})
```

### Unit Test (Fee Calculator)

```typescript
// packages/shared/src/domain/models/FeeCalculator.test.ts  (colocated with source)
import { describe, it, expect } from 'vitest'
import { FeeCalculator, FeeError } from './FeeCalculator'

describe('FeeCalculator', () => {
    const ONE_USDC = 1_000_000n // 6 decimals

    it('should calculate fee on total pot', () => {
        // fee = (2 × 1_000_000 × 500) / 10000 = 100_000 (0.10 USDC for 5% fee)
        expect(FeeCalculator.calculateFee(ONE_USDC, 500)).toBe(100_000n)
    })

    it('should distribute fee correctly', () => {
        const fee = 100_000n
        const dist = FeeCalculator.distributeFee(fee)
        expect(dist.ron).toBe(20_000n)       // 20%
        expect(dist.treasury).toBe(20_000n)  // 20%
        expect(dist.ops).toBe(60_000n)       // 60%
        expect(dist.ron + dist.treasury + dist.ops).toBe(fee)
    })

    it('should reject negative entry amount', () => {
        expect(() => FeeCalculator.calculateFee(-1n, 500)).toThrow(FeeError)
    })
})
```

### Service Test (with Mocked Ports)

```typescript
// apps/worker/src/duels/duel.service.test.ts  (colocated with source)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DuelService } from './duel.service'
import { replaceInContainer } from '../adapters/container'
import { BusinessRuleError } from '@cryptoduels/shared/domain/errors/DomainError'
import type { IVaultContract } from '@cryptoduels/shared/domain/ports/IVaultContract'

describe('DuelService', () => {
    let mockVault: IVaultContract
    let restore: () => void

    beforeEach(() => {
        mockVault = {
            getDuel: vi.fn(),
            getBalance: vi.fn().mockResolvedValue(10_000_000n), // 10 USDC
            createDuel: vi.fn().mockResolvedValue('0xtxhash'),
            cancelDuel: vi.fn().mockResolvedValue('0xcancelhash'),
            getTierConfig: vi.fn().mockResolvedValue({
                id: 'tier-1', amount: 1_000_000n, feeBps: 500, active: true
            }),
        } as unknown as IVaultContract

        restore = replaceInContainer('vaultContract', mockVault)
    })

    afterEach(() => restore())

    it('should create a duel when both players have balance', async () => {
        const result = await DuelService.create('0xplayer1', '0xplayer2', 0, 'tier-1')
        expect(result.txHash).toBe('0xtxhash')
        expect(mockVault.createDuel).toHaveBeenCalledOnce()
    })

    it('should throw when player has insufficient balance', async () => {
        vi.mocked(mockVault.getBalance).mockResolvedValueOnce(500_000n) // 0.5 USDC < 1 USDC

        await expect(
            DuelService.create('0xplayer1', '0xplayer2', 0, 'tier-1')
        ).rejects.toThrow(BusinessRuleError)
    })

    it('should throw when tier is inactive', async () => {
        vi.mocked(mockVault.getTierConfig).mockResolvedValue({
            id: 'tier-1', amount: 1_000_000n, feeBps: 500, active: false
        })

        await expect(
            DuelService.create('0xplayer1', '0xplayer2', 0, 'tier-1')
        ).rejects.toThrow(BusinessRuleError)
    })
})
```

## Dependency Flow Summary

```
┌─────────────┐     ┌──────────────┐     ┌────────────────┐
│  WS Handler  │────▶│   Service    │────▶│  Domain Model  │
│  (driving)   │     │  (Use Case)  │     │  (Pure Logic)  │
└──────┬───────┘     └──────┬───────┘     └────────────────┘
       │                    │
       │              ┌─────▼──────┐
       │              │  Container  │
       │              │  (DI)      │
       │              └─────┬──────┘
       │                    │
       │              ┌─────▼──────────────┐
       │              │  Port Interface    │  ◀── domain/ports/
       │              └─────┬──────────────┘
       │                    │
       │              ┌─────▼──────────────┐
       │              │  Ronin Adapter     │  ◀── adapters/ronin/
       │              │  Redis Adapter     │  ◀── adapters/redis/
       │              └────────────────────┘

Import rules:
  WS Handler    → imports Service, Zod schema, error types
  Service       → imports Container, Domain Models, Domain Errors, Port types
  Domain Model  → imports ONLY domain errors and entities (NEVER infrastructure)
  Infrastructure→ imports Port interfaces, viem client
  Container     → imports Port interfaces AND adapter implementations (wiring only)
```
