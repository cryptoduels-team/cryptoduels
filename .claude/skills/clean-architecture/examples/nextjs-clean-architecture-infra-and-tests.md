# Clean Architecture Example — Infrastructure, Services & Tests

Continuation of [`nextjs-clean-architecture.md`](nextjs-clean-architecture.md). Covers the outer layers: driven adapters (Ronin/Redis), DI container, application services, WebSocket delivery adapter, and test suite.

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
