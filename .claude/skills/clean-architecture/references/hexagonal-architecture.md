# Hexagonal Architecture (Ports & Adapters)

Comprehensive guide to implementing hexagonal architecture in TypeScript backends.

## Core Concepts

### Ports
Interfaces that define how the application core communicates with the outside world.

**Driving Ports (Primary)**: How the outside world calls the application
```typescript
// Input port — what the application offers (service interface)
interface DuelServicePort {
    create(player1: string, player2: string, gameType: GameType, tierId: string): Promise<Duel>
    resolve(duelId: string, vrfSeed: bigint): Promise<DuelResult>
    cancel(duelId: string, requestedBy: string): Promise<void>
}
```

**Driven Ports (Secondary)**: How the application calls external systems
```typescript
// Output port — what the application needs from the blockchain
interface IVaultContract {
    getDuel(duelId: bigint): Promise<DuelOnChain>
    createDuel(player1: string, player2: string, amount: bigint, gameType: number): Promise<string>
    getBalance(player: string): Promise<bigint>
}

interface IMatchmaker {
    enqueue(player: string, gameType: GameType, tierId: string): Promise<void>
    dequeue(gameType: GameType, tierId: string): Promise<string | null>
}
```

### Adapters
Concrete implementations that connect ports to external systems.

**Driving Adapters (Primary)**: Translate external requests into application calls
```typescript
// WebSocket message handler adapter
async function handleCreateDuel(ws: WebSocket, msg: CreateDuelMessage) {
    const session = await verifySIWEToken(msg.token)
    if (!session) return sendError(ws, 'UNAUTHORIZED')

    const validation = createDuelSchema.safeParse(msg.payload)
    if (!validation.success) return sendError(ws, 'VALIDATION_ERROR', validation.error)

    try {
        const duel = await DuelService.create(
            session.address, msg.payload.opponent, msg.payload.gameType, msg.payload.tierId
        )
        sendSuccess(ws, 'DUEL_CREATED', duel)
    } catch (error) {
        handleServiceError(ws, error)
    }
}
```

**Driven Adapters (Secondary)**: Implement ports using external technologies
```typescript
// Ronin blockchain adapter
export class RoninVaultAdapter implements IVaultContract {
    private client: PublicClient
    private wallet: WalletClient

    async getDuel(duelId: bigint): Promise<DuelOnChain> {
        const duel = await this.client.readContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'duels',
            args: [duelId],
        })
        return this.mapToDuelOnChain(duel)
    }

    async createDuel(player1: string, player2: string, amount: bigint, gameType: number): Promise<string> {
        const hash = await this.wallet.writeContract({
            address: VAULT_ADDRESS,
            abi: vaultAbi,
            functionName: 'createDuel',
            args: [player1, player2, amount, gameType],
        })
        return hash
    }
}
```

## Layer Structure

```
┌──────────────────────────────────────────────────────────────────┐
│                         INFRASTRUCTURE                            │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐              │
│  │  WebSocket  │  │   Ronin     │  │   Redis     │              │
│  │  Server     │  │  Contracts  │  │  Matchmaker │              │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘              │
│         │                │                │                      │
│         ▼                ▼                ▼                      │
│  ┌──────────────────────────────────────────────────────────────┐│
│  │                     APPLICATION LAYER                        ││
│  │  ┌────────────────────────────────────────────────────────┐  ││
│  │  │              Use Cases / Application Services          │  ││
│  │  │  ┌──────────────────┐  ┌──────────────────────────┐   │  ││
│  │  │  │ DuelService      │  │ MatchmakingService       │   │  ││
│  │  │  │ - create()       │  │ - enqueue()              │   │  ││
│  │  │  │ - resolve()      │  │ - findMatch()            │   │  ││
│  │  │  │ - cancel()       │  │ - cancel()               │   │  ││
│  │  │  └──────────────────┘  └──────────────────────────┘   │  ││
│  │  └────────────────────────────────────────────────────────┘  ││
│  │                                                              ││
│  │  ┌────────────────────────────────────────────────────────┐  ││
│  │  │                    DOMAIN LAYER                        │  ││
│  │  │  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │  ││
│  │  │  │   Entities   │  │   Models     │  │   Errors    │  │  ││
│  │  │  │ Duel, Player │  │ GameResolver │  │ DomainError │  │  ││
│  │  │  └──────────────┘  └──────────────┘  └─────────────┘  │  ││
│  │  │                                                        │  ││
│  │  │  ┌──────────────────────────────────────────────────┐  │  ││
│  │  │  │              Port Interfaces                     │  │  ││
│  │  │  │  IVaultContract, IMatchmaker, IVRFProvider       │  │  ││
│  │  │  └──────────────────────────────────────────────────┘  │  ││
│  │  └────────────────────────────────────────────────────────┘  ││
│  └──────────────────────────────────────────────────────────────┘│
└──────────────────────────────────────────────────────────────────┘
```

## Directory Mapping

```
packages/shared/
├── domain/                         # Domain layer (pure TypeScript)
│   ├── models/
│   │   ├── GameResolver.ts         # seed → winner (pure logic)
│   │   ├── DuelStateMachine.ts     # Status transitions
│   │   └── FeeCalculator.ts        # Fee calculation logic
│   ├── ports/                      # Port definitions
│   │   ├── IVaultContract.ts       # Blockchain output port
│   │   ├── IMatchmaker.ts          # Matchmaking output port
│   │   ├── IVRFProvider.ts         # VRF output port
│   │   └── index.ts                # Barrel re-exports
│   ├── entities/
│   │   ├── Duel.ts
│   │   ├── Player.ts
│   │   └── TierConfig.ts
│   └── errors/
│       └── index.ts                # DomainError, NotFoundError, etc.

apps/worker/
├── services/                       # Application layer (use cases)
│   ├── duel.service.ts
│   ├── matchmaking.service.ts
│   └── vrf.service.ts
├── adapters/                       # Driven adapters
│   ├── ronin/
│   │   ├── RoninVaultAdapter.ts    # IVaultContract implementation
│   │   └── RoninVRFAdapter.ts      # IVRFProvider implementation
│   ├── redis/
│   │   └── RedisMatchmaker.ts      # IMatchmaker implementation
│   └── container.ts                # DI container (wiring)
└── ws/                             # Driving adapters
    ├── handlers/
    │   ├── duel.handler.ts
    │   └── matchmaking.handler.ts
    └── server.ts

apps/web/
├── app/                            # Next.js driving adapters
│   ├── api/
│   │   └── auth/                   # SIWE auth endpoints
│   └── (lobby)/                    # UI pages
└── lib/
    └── api-response.ts             # Response envelope helpers
```

## Dependency Rule

**Dependencies point inward**. Outer layers depend on inner layers, never the reverse.

```
Infrastructure → Application → Domain
      ↓               ↓           ↓
  (knows)        (knows)    (knows nothing)
```

### Import Rules

```typescript
// ALLOWED: Infrastructure imports from Domain (ports)
// adapters/ronin/RoninVaultAdapter.ts
import type { IVaultContract, DuelOnChain } from '@cryptoduels/shared/domain/ports'

// ALLOWED: Application (services) imports from Domain
// services/duel.service.ts
import { GameResolver } from '@cryptoduels/shared/domain/models/GameResolver'
import { NotFoundError, ForbiddenError } from '@cryptoduels/shared/domain/errors'

// FORBIDDEN: Domain imports from Application or Infrastructure
// domain/models/GameResolver.ts
import { vaultContract } from '@/adapters/ronin'       // NEVER!
import { DuelService } from '@/services/duel.service'   // NEVER!
```

## Testing Strategy

### Unit Tests (Domain Layer)
```typescript
// No mocks needed — pure TypeScript logic
import { describe, it, expect } from 'vitest'
import { GameResolver } from '@cryptoduels/shared/domain/models/GameResolver'

it('CoinFlip: seed % 2 == 0 → player1 wins', () => {
    const winner = GameResolver.resolve(0, 42n) // GameType.CoinFlip, even seed
    expect(winner).toBe(1) // player1
})

it('should allow valid transition ACTIVE → RESOLVED', () => {
    expect(() => {
        DuelStateMachine.validateTransition('ACTIVE', 'RESOLVED')
    }).not.toThrow()
})
```

### Integration Tests (Application Layer)
```typescript
// Mock driven ports only via DI container
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { DuelService } from '@/services/duel.service'
import { replaceInContainer } from '@/adapters/container'

let restore: () => void

beforeEach(() => {
    const mockVault = {
        getDuel: vi.fn().mockResolvedValue({ status: 1, player1: '0xabc' }),
        createDuel: vi.fn().mockResolvedValue('0xhash'),
    }
    restore = replaceInContainer('vaultContract', mockVault as any)
})

afterEach(() => restore())

it('should create a duel', async () => {
    const result = await DuelService.create('0xplayer1', '0xplayer2', 0, 'tier-1')
    expect(result.txHash).toBe('0xhash')
})
```

### E2E Tests (Driving Adapters)
```typescript
// Full stack with test contracts on Saigon testnet
import { test, expect } from '@playwright/test'

test('should create a duel via WebSocket', async ({ page }) => {
    // Connect wallet, deposit USDC, join lobby
    await page.goto('/lobby')
    await page.getByRole('button', { name: 'Coin Flip' }).click()
    await page.getByRole('button', { name: '$1 USDC' }).click()

    // Verify duel created
    await expect(page.getByText('Waiting for opponent')).toBeVisible()
})
```

## Related

- See SKILL.md for SOLID principles and DDD patterns
