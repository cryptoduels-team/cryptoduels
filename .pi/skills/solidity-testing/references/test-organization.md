# Test Organization, Naming & CI

## File Structure

```
contracts/
├── contracts/
│   ├── CryptoDuelsVault.sol
│   ├── GameResolver.sol
│   └── test/                     -- Mock contracts (solo para tests)
│       ├── MockERC20.sol
│       ├── MockVRFCoordinator.sol
│       └── ReentrancyAttacker.sol
├── test/
│   ├── CryptoDuelsVault.test.ts          -- Core: deposit, withdraw, createDuel, VRF resolution, cancel
│   ├── CryptoDuelsVault.fees.test.ts     -- Fee math: calculation, distribution 20/20/60, edge cases
│   ├── CryptoDuelsVault.security.test.ts -- Access control, reentrancy, pause scope, invariants
│   ├── CryptoDuelsVault.upgrade.test.ts  -- UUPS V1→V2, storage preservation, authorization
│   ├── GameResolver.test.ts              -- Game logic: CoinFlip, Dice, HigherLower con known seeds
│   └── helpers/
│       ├── fixtures.ts                   -- deployFixture, withDepositsFixture, withActiveDuelFixture
│       ├── constants.ts                  -- TIER_1_AMOUNT, FEE_BPS, CANCEL_DELAY, known seeds
│       └── assertions.ts                 -- checkInvariant(), expectFeeDistribution()
├── hardhat.config.ts
└── package.json
```

## Naming Conventions

### Archivos

| Patrón | Ejemplo | Contenido |
|--------|---------|-----------|
| `Contract.test.ts` | `CryptoDuelsVault.test.ts` | Core functionality |
| `Contract.domain.test.ts` | `CryptoDuelsVault.fees.test.ts` | Domain-specific tests |
| `Contract.t.sol` | `GameResolver.t.sol` | Solidity tests (HH3) |
| `helpers/*.ts` | `helpers/fixtures.ts` | Shared test utilities |

### describe/it Blocks

```typescript
describe("CryptoDuelsVault", function () {
  describe("deposit", function () {
    it("should credit player balance", ...);
    it("should emit Deposited event", ...);
    it("should revert when paused", ...);
    it("should revert with zero amount", ...);
  });

  describe("withdraw", function () {
    it("should transfer USDC to player", ...);
    it("should work when contract is paused", ...);  // withdraw NUNCA se pausa
    it("should revert when insufficient balance", ...);
    it("should revert when player has active duel", ...);
  });
});
```

**Reglas de naming**:
- `describe`: nombre del contrato o función
- `it`: empieza con `should` + comportamiento esperado
- Para reverts: `should revert when <condición>`
- Para events: `should emit <EventName>`

## Constants File

```typescript
// test/helpers/constants.ts
import { ethers } from "hardhat";

// Amounts (USDC = 6 decimals)
export const USDC_DECIMALS = 6;
export const MINT_AMOUNT = ethers.parseUnits("1000", USDC_DECIMALS);
export const TIER_1_AMOUNT = ethers.parseUnits("5", USDC_DECIMALS);
export const TIER_2_AMOUNT = ethers.parseUnits("25", USDC_DECIMALS);
export const TIER_3_AMOUNT = ethers.parseUnits("100", USDC_DECIMALS);

// Fees
export const TIER_1_FEE_BPS = 400n;  // 4%
export const TIER_2_FEE_BPS = 300n;  // 3%
export const TIER_3_FEE_BPS = 200n;  // 2%
export const FEE_RON_BPS = 2000n;    // 20% of fee
export const FEE_TREASURY_BPS = 2000n; // 20% of fee
// feeOps = remainder (60%)

// Delays
export const CANCEL_DELAY = 100; // blocks

// VRF
export const VRF_FEE = ethers.parseEther("0.02");

// Game types
export const GAME_COIN_FLIP = 0;
export const GAME_DICE = 1;
export const GAME_HIGHER_LOWER = 2;

// Known seeds for deterministic tests
export const SEEDS = {
  COIN_FLIP_P1_WINS: 42n,    // 42 % 2 == 0 → player 1
  COIN_FLIP_P2_WINS: 7n,     // 7 % 2 == 1 → player 2
  DICE_P1_WINS: 5n,          // p1Roll=6, p2Roll=1
  HIGHER_LOWER_P1_WINS: 99n, // p1Value=100, p2Value=1
  ZERO: 0n,
  ONE: 1n,
  MAX: ethers.MaxUint256,
};
```

## Coverage Configuration

### Hardhat 2 (solidity-coverage plugin)

```typescript
// hardhat.config.ts
import "solidity-coverage";

const config: HardhatUserConfig = {
  // solidity-coverage auto-configura
};
```

```bash
npx hardhat coverage
```

### Hardhat 3 (built-in)

```bash
npx hardhat test --coverage
```

### Coverage Targets

| Contrato | Target | Notas |
|----------|--------|-------|
| `CryptoDuelsVault` | > 95% | Contrato principal, maneja fondos |
| `GameResolver` | > 90% | Lógica pura, todas las ramas |
| Mocks | No medir | Excluir de coverage |

### Excluir mocks de coverage

```javascript
// .solcover.js (HH2)
module.exports = {
  skipFiles: ["test/MockERC20.sol", "test/MockVRFCoordinator.sol", "test/ReentrancyAttacker.sol"],
};
```

## CI Configuration

### GitHub Actions — Tests

```yaml
# .github/workflows/contracts-test.yml
name: Contracts Tests

on:
  push:
    paths: ['contracts/**']
    branches: [main, 'feature/**', 'fix/**']
  pull_request:
    paths: ['contracts/**']

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: contracts/package-lock.json

      - name: Install
        working-directory: contracts
        run: npm ci

      - name: Compile
        working-directory: contracts
        run: npx hardhat compile

      - name: Test
        working-directory: contracts
        run: npx hardhat test

      - name: Coverage
        working-directory: contracts
        run: npx hardhat coverage
        # O: npx hardhat test --coverage (HH3)

      - name: Gas Report
        working-directory: contracts
        env:
          REPORT_GAS: 'true'
        run: npx hardhat test
```

### Separación CI: Tests vs Security

| Workflow | Trigger | Contenido |
|----------|---------|-----------|
| `contracts-test.yml` | Push/PR en `contracts/` | compile, test, coverage, gas |
| `contracts-security.yml` | PR en `contracts/` | Slither, Mythril, Echidna |

> **Security CI**: definido en `defi-security` skill — no duplicar aquí.

## Test Execution Order

Los tests de Mocha/Hardhat se ejecutan en orden de archivo, pero **NUNCA** depender del orden entre `it()` blocks. Cada test debe ser independiente via `loadFixture`.

```bash
# Ejecutar todo
npx hardhat test

# Ejecutar archivo específico
npx hardhat test test/CryptoDuelsVault.fees.test.ts

# Ejecutar con grep
npx hardhat test --grep "fee distribution"

# Solidity tests (HH3)
npx hardhat test solidity

# Solo TypeScript tests (HH3)
npx hardhat test mocha  # o: npx hardhat test node
```
