# TDD por Layer en CryptoDuels

> Verificado: 2026-10-21
> Stack: Hardhat 3 + node:test (contracts), Vitest 5.0.1+ (resuelto en pnpm-lock.yaml; última estable npm 5.0.5) (worker + frontend), Biome 2.5.15 (lint)

## Overview

Cada layer del stack tiene su test runner, mock pattern y fixture convention. TDD se aplica IGUAL en todas, pero las herramientas cambian.

| Layer | Runner | Mocks | Key Pattern |
|---|---|---|---|
| Worker (`apps/worker/`) | Vitest 5.0+ `pool:forks` | `vi.fn()` en I/O, real queues | `createMockDeps()` factory |
| Contracts (`contracts/`) | `node:test` + Hardhat EDR | Solidity mock contracts | `loadFixture()` 3-tier chain |
| Frontend (`apps/web/`) | Vitest 5.0+ + jsdom | Almost none (pure functions) | Message builder helpers |

**Reglas por layer**:
- **Worker**: real `MatchmakingQueue`/`DuelStateManager`, mock `duelCreator`/`sessions`/`publicClient`
- **Contract**: real EVM siempre. Mock contracts en Solidity, NUNCA en JS
- **Frontend**: testea reducers y resolvers como pure functions. Component render tests opcional vía React Testing Library

## Worker Layer

### Setup

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'forks',          // procesos aislados — evita state leak entre suites
    poolOptions: { forks: { singleFork: false } },
    isolate: true,
    setupFiles: ['./test/setup.ts'],
  },
});
```

### Mock Factory Pattern

```typescript
// test/factories/mock-deps.ts
import { vi } from 'vitest';
import type { HandlerDeps } from '../../src/types';

export function createMockDeps(overrides?: Partial<HandlerDeps>): HandlerDeps {
  return {
    sessions: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
    duelCreator: { create: vi.fn().mockResolvedValue({ id: 'duel-1' }) },
    publicClient: { readContract: vi.fn(), watchContractEvent: vi.fn() },
    walletClient: { writeContract: vi.fn() },
    matchmakingQueue: new MatchmakingQueue(),  // REAL — no mock
    duelStateManager: new DuelStateManager(),  // REAL — no mock
    ...overrides,
  } as unknown as HandlerDeps;
}
```

### Run

```bash
cd apps/worker && npx vitest run
cd apps/worker && npx vitest --reporter=agent  # output structured for AI
cd apps/worker && npx vitest run src/auth/origin-validator.test.ts
```

### Gaps actuales (2026-08)

- Mutation testing diff-scoped en `matchmaking/queue.ts` (Stryker `--testFiles`)
- WebSocket handlers tests incompletos (reconnect race)
- Saga `match→createDuel→VRF→resolve` solo happy path

## Contracts Layer

### Setup

```typescript
// hardhat.config.ts ya configurado para Hardhat 3 + viem + node:test
// network "saigon" para testnet, "hardhat" para EDR local
```

### Test pattern

```typescript
// test/CryptoDuelsVault.test.ts
import { test } from 'node:test';
import { loadFixture } from '@nomicfoundation/hardhat-toolbox-viem/network-helpers';
import assert from 'node:assert/strict';

async function deployVault() {
  // 3-tier fixture chain:
  // 1. Deploy infrastructure (USDC mock, VRF mock)
  // 2. Deploy contracts (Vault, Resolver)
  // 3. Setup state (tiers, depósitos iniciales)
  // ...
}

test('rejects deposit below minimum', async () => {
  const { vault, alice, usdc } = await loadFixture(deployVault);
  await usdc.write.approve([vault.address, 500_000n]);
  await assert.rejects(
    () => vault.write.deposit([500_000n], { account: alice.address }),
    /MinAmountNotMet/,
  );
});
```

### Run

```bash
cd contracts && npx hardhat compile
cd contracts && npx hardhat test
cd contracts && npx hardhat test test/CryptoDuelsVault.test.ts
cd contracts && npx hardhat coverage  # si configurado
```

### Mock contracts (Solidity)

NUNCA mockees contratos en JS. Crea mocks en Solidity:

```solidity
// test/mocks/MockVRF.sol
contract MockVRF {
    function requestRandomSeed() external payable returns (bytes32) { ... }
    function fulfill(bytes32 reqId, uint256 seed) external { ... }
}
```

### Gaps actuales (2026-05)

- `_fulfillRandomSeed` late callbacks no testeados (status != ACTIVE)
- Storage gaps en bases — falta test de upgrade que detecte slot collision
- Foundry invariant tests pendientes (ver `contract-invariant-testing`)

## Frontend Layer

### Setup

```typescript
// vitest.config.ts (apps/web)
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    globals: true,
  },
});
```

### Test pattern (preferido: pure functions)

```typescript
// src/games/coin-flip/reducer.test.ts
import { describe, test, expect } from 'vitest';
import { coinFlipReducer, initialState } from './reducer';

test('FLIP_REQUESTED transitions to FLIPPING', () => {
  const next = coinFlipReducer(initialState, { type: 'FLIP_REQUESTED' });
  expect(next.status).toBe('FLIPPING');
});
```

### Component testing (cuando aplique)

Ver skill `react-component-testing` para Vitest + React Testing Library + TanStack Query.

### Run

```bash
cd apps/web && pnpm vitest run
cd apps/web && pnpm vitest run src/games/coin-flip/
```

### Gaps actuales (2026-05)

- Component tests no implementados (solo reducers/resolvers)
- WebSocket hook (`useWebSocket`) sin tests de reconnect strategy
- Game animation flows no tienen tests E2E (ver `e2e-testing-patterns`)

## Cross-Layer Conventions

1. **Test files al lado del código**: `foo.ts` + `foo.test.ts` mismo directorio
2. **Naming**: `describe('FeatureName', ...)` + `test('does X when Y', ...)` (no `it`)
3. **Async**: `await` siempre, no `.then()` en tests
4. **Cleanup**: `afterEach` para reset state, NUNCA test-only methods en producción
5. **Determinismo**: nunca `Math.random` o `Date.now()` directo — inyectar fakeable clock/seed

## TDD Cycle por Layer

| Layer | RED command | GREEN command |
|---|---|---|
| Worker | `pnpm vitest run path/to/test.test.ts` | misma |
| Contracts | `npx hardhat test path/to/test.ts` | misma |
| Frontend | `pnpm vitest run src/path/to/test.test.tsx` | misma |

Verificar siempre el reporter: si dice `PASS` antes de implementar, el test no testeaba lo que pensabas.
