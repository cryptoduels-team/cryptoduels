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

CryptoDuels uses **Screaming Architecture** — domain folders, not layer folders. The hexagonal layers (ports/adapters/domain) exist conceptually within each domain folder, not as top-level directories.

```
packages/shared/                    # Cross-app domain types (pure TypeScript)
├── types/                          # Duel, GameType, TierConfig, DuelStatus
├── constants/                      # Addresses, chainIds, tiers
└── validation/                     # Zod schemas (cross-app)

apps/worker/src/                    # Screaming Architecture — domain folders
├── index.ts                        # Composition root (DI wiring — see dependency-injection-node)
│
├── matchmaking/                    # DOMAIN: pair players
│   ├── queue.ts                    # In-memory queue per game+tier (port implementation)
│   ├── matcher.ts                  # Match algorithm (domain logic)
│   └── types.ts                    # IMatchmaker port + types
│
├── duels/                          # DOMAIN: duel lifecycle
│   ├── creator.ts                  # Driving adapter: sends createDuel tx via operator
│   ├── resolver.ts                 # Driven adapter: listens DuelResolved on-chain
│   ├── canceller.ts                # Cancels expired duels
│   └── state.ts                    # DuelStateMachine (pure domain model)
│
├── operator/                       # DOMAIN: operator wallet
│   ├── signer.ts                   # Nonce queue + EIP-1559 signing (infrastructure)
│   ├── gas.ts                      # Gas estimation (infrastructure)
│   └── retry.ts                    # Tx retry (resilience adapter)
│
├── events/                         # DOMAIN: blockchain event bridge
│   ├── listener.ts                 # Driven adapter: subscribes to Vault events (viem)
│   ├── processor.ts                # Bridge: raw log → typed domain event → event bus
│   └── recovery.ts                 # Startup: replay on-chain logs → rebuild activeDuels
│
├── auth/                           # DOMAIN: authentication
│   └── siwe.ts                     # SIWE verification (EIP-4361)
│
└── ws/                             # DOMAIN: WebSocket server
    ├── server.ts                   # Driving adapter: ws + heartbeat
    ├── handlers.ts                 # Message routing → domain commands
    └── sessions.ts                 # Player session map

apps/web/src/                       # Screaming Architecture — domain folders
├── app/                            # Route groups only (minimal Next.js wiring)
│   ├── (lobby)/
│   ├── (games)/
│   └── (wallet)/
├── duels/                          # DOMAIN: duel lifecycle UI
├── games/                          # DOMAIN: game plugins (OCP extension point)
│   ├── coin-flip/
│   ├── dice/
│   ├── higher-lower/
│   └── registry.ts                 # Plugin registry
├── wallet/                         # DOMAIN: deposit/withdraw flows
├── lobby/                          # DOMAIN: matchmaking UI
├── auth/                           # DOMAIN: SIWE
└── shared/                         # Cross-domain utilities only (ui/, hooks/, lib/)
```

**Mapping hexagonal layers to Screaming folders:**

| Hexagonal concept | Where it lives in CryptoDuels |
|-------------------|-------------------------------|
| Domain model | `duels/state.ts`, `matchmaking/matcher.ts`, pure functions in domain folders |
| Input ports (driving) | `ws/handlers.ts` (WebSocket), `app/api/` (Next.js routes) |
| Output ports (driven) | `types.ts` interfaces within each domain folder |
| Driven adapters | `operator/signer.ts` (viem), `events/listener.ts` (viem), `matchmaking/queue.ts` (in-memory/Redis) |
| Composition root | `apps/worker/src/index.ts` — the single wiring point |

## Dependency Rule

**Dependencies point inward**. Outer layers depend on inner layers, never the reverse.

```
Infrastructure → Application → Domain
      ↓               ↓           ↓
  (knows)        (knows)    (knows nothing)
```

### Import Rules

```typescript
// ALLOWED: Infrastructure imports from Domain (ports) — explicit source import, no barrel
// adapters/ronin/RoninVaultAdapter.ts
import type { IVaultContract } from '@cryptoduels/shared/domain/ports/IVaultContract'
import type { DuelOnChain } from '@cryptoduels/shared/domain/entities/Duel'

// ALLOWED: Application (services) imports from Domain — explicit source import
// duels/duel.service.ts
import { GameResolver } from '@cryptoduels/shared/domain/models/GameResolver'
import { NotFoundError } from '@cryptoduels/shared/domain/errors/DomainError'
import { ForbiddenError } from '@cryptoduels/shared/domain/errors/DomainError'

// FORBIDDEN: Domain imports from Application or Infrastructure
// domain/models/GameResolver.ts
import { vaultContract } from '@/adapters/ronin'       // NEVER!
import { DuelService } from '@/services/duel.service'   // NEVER!

// FORBIDDEN: Barrel import (no index.ts re-exports within subfolders)
import type { IVaultContract } from '@cryptoduels/shared/domain/ports'  // NEVER barrel!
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
