# TDD por Layer en CryptoDuels

> Verificado: 2026-11-17
> Stack: Hardhat 3 + mocha (`pnpm --filter contracts test`) y Foundry (`forge test`) para contracts, Vitest 5.1.0 (worker + frontend), Biome 2.6.6 (lint), Cucumber 13.3.0 (`specs/`)

## Overview

Cada layer del stack tiene su test runner, mock pattern y fixture convention. TDD se aplica IGUAL en todas, pero las herramientas cambian.

| Layer | Runner | Mocks | Key Pattern |
|---|---|---|---|
| Worker (`apps/worker/`) | Vitest 5.1 `pool:forks` | doble de transporte o Redis real (`*.wire.test.ts`); nunca `vi.mock` de `src` propio (T1) | harness en `apps/worker/test-support/` |
| Contracts (`contracts/`) | `hardhat test` (node:test y mocha conviven) + `forge test` | Solidity mock contracts; cero mocks de EVM | `loadFixture()` (REQUIRE en GGA) |
| Frontend (`apps/web/`) | Vitest 5.1 + jsdom | provider tree real; MSW solo HTTP | `renderWithProviders` |
| BDD (`specs/`) | Cucumber 13 (`pnpm test:bdd`) | stack real o Saigon | `BDDWorld` + step definitions |

**Reglas por layer**:
- **Worker**: `MatchmakingQueue`/`DuelStateManager` reales; el límite se cruza en el transporte (EIP-1193 fake, `undici` MockAgent)
- **Contract**: real EVM siempre. Mocks de Solidity solo como contrato adversario, NUNCA `vi.mock` de viem
- **Frontend**: reducers y resolvers como pure functions; render tests con RTL y provider tree real
- **BDD**: escenarios en español (RAE), un escenario = un comportamiento; el step no implementa lógica de negocio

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
pnpm --filter worker exec vitest run
pnpm --filter worker exec vitest run --reporter=agent  # output structured for AI
pnpm --filter worker exec vitest run src/auth/origin-validator.test.ts
```

### Gaps actuales (2026-08)

- Mutation testing diff-scoped en `matchmaking/queue.ts` (Stryker `--testFiles`)
- WebSocket handlers tests incompletos (reconnect race)
- Saga `match→createDuel→VRF→resolve` solo happy path

## Contracts Layer

### Setup

```typescript
// hardhat.config.ts ya configurado para Hardhat 3 + viem; `hardhat test` ejecuta ambos runners
// network "saigon" para testnet, "hardhat" para EDR local
```

### Test pattern

```typescript
// test/CryptoDuelsVault.test.ts — familia node:test (62 de los ~86 test files de contracts/*.ts)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadFixture } from '@nomicfoundation/hardhat-toolbox-viem/network-helpers';

async function deployVault() {
  // 3-tier fixture chain:
  // 1. Deploy infrastructure (USDC mock, VRF mock)
  // 2. Deploy contracts (Vault, Resolver)
  // 3. Setup state (tiers, depósitos iniciales)
  // ...
}

it('rejects deposit below minimum', async () => {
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
pnpm --filter contracts exec hardhat compile
pnpm --filter contracts test          # hardhat test (mocha)
pnpm --filter contracts exec hardhat test test/CryptoDuelsVault.test.ts
pnpm --filter contracts exec forge test
pnpm --filter contracts test:coverage # forge coverage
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
pnpm --filter web exec vitest run
pnpm --filter web exec vitest run src/games/coin-flip/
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
| Worker | `pnpm --filter worker exec vitest run src/path/to/test.ts` | misma |
| Contracts (Hardhat) | `pnpm --filter contracts exec hardhat test test/X.test.ts` (node:test: `--test-name-pattern`; mocha: `--grep`) | misma |
| Contracts (Foundry) | `pnpm --filter contracts exec forge test --match-path 'test/X.t.sol' -vvv` | misma |
| Frontend | `pnpm --filter web exec vitest run src/path/to/test.tsx` | misma |
| BDD | `pnpm test:bdd -- --tags @<tag>` (el runner filtra por tag o `--module`) | misma |

Verificar siempre el reporter: si dice `PASS` antes de implementar, el test no testeaba lo que pensabas.
