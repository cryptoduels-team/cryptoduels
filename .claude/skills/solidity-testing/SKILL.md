---
name: solidity-testing
description: >-
  Hardhat testing patterns for CryptoDuels Solidity contracts: loadFixture, assertions,
  network helpers (time, mine, snapshots), UUPS upgrade testing, coverage, gas reporting,
  mock patterns, security test mapping, CI pipeline, property-based/fuzz testing, anti-patterns.
  Triggers on test, testing, Hardhat test, loadFixture, coverage, gas report, upgrade test,
  mock, fixture, describe, it, expect, revertedWithCustomError, emit, mine, time, snapshot,
  CI, property-based, fuzz, .test.ts, .t.sol, hardhat-network-helpers, changeTokenBalance.
trigger: "cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades"
scope: contracts
auto_invoke:
  - "escribir tests de contratos"
  - "configurar coverage/gas report"
  - "testear upgrades UUPS"
  - "crear fixtures y mocks"
  - "ejecutar hardhat test"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "contracts/test/**"
    - "**/*.test.ts"
    - "**/hardhat.config.*"
  bashPattern:
    - "hardhat test"
    - "hardhat coverage"
    - "hardhat gas"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/hardhat-helpers.md` — load only when using network helpers (time, mine, snapshots)
> - `references/solidity-fuzz-testing.md` — load only when setting up fuzz/property-based tests
> - `references/test-organization.md` — load only when structuring the test suite or CI pipeline
> - `references/upgrade-testing.md` — load only when writing UUPS upgrade tests
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Solidity Testing — CryptoDuels

## Testing Stack

| Component | Package | Version |
|-----------|---------|---------|
| Framework | Hardhat | 3.x (production-ready, beta status) |
| Toolbox | `@nomicfoundation/hardhat-toolbox` | Latest |
| Deploy | `hardhat-deploy` | v1.x (HH2) — v2 rewrite (rocketh-based) released but HH3 port in-progress |
| Assertions | Chai + `@nomicfoundation/hardhat-chai-matchers` | Via toolbox |
| Network Helpers | `@nomicfoundation/hardhat-network-helpers` | Via toolbox |
| Upgrade Testing | `@openzeppelin/hardhat-upgrades` | Solo tests locales — NO usar para deploy en Ronin |
| Coverage | Built-in (HH3 `--coverage`) o `solidity-coverage` (HH2) | — |
| Gas Reporter | `hardhat-gas-reporter` v2.3+ | Etherscan V2 API — nueva config `etherscan` key |
| Language | TypeScript (strict) | 5.x (5.7.3+ si usando Wagmi v3) |

> **Hardhat 3 status (April 2026)**: v3.3.0 stable. Built-in gas reporting now available: `--gas-stats` (console table), `--gas-stats-json <path>` (JSON export), `--snapshot`/`--snapshot-check` (function gas snapshots). Aggregated stats (min/avg/median/max/count) replace single-value reports. OP Stack simulation, Rust-powered EDR core, first-class Solidity tests. `hardhat-deploy` HH3 port still in progress — use HH2 for deploy scripts until ported.
> **hardhat-deploy v2**: Full rewrite using rocketh (modular). v1 API still stable for HH2. v2 adds Diamond support and browser-compatible deployments.

## Test File Organization

```
test/
├── CryptoDuelsVault.test.ts          -- deposit, withdraw, createDuel, resolution, cancel
├── CryptoDuelsVault.fees.test.ts     -- fee math, distribution 20/20/60
├── CryptoDuelsVault.security.test.ts -- access control, reentrancy, edge cases
├── CryptoDuelsVault.upgrade.test.ts  -- V1→V2 upgrade, storage preservation
├── GameResolver.test.ts              -- game logic with known seeds
└── helpers/
    ├── fixtures.ts                   -- deployFixture + composed fixtures
    ├── constants.ts                  -- tier configs, amounts, roles
    └── assertions.ts                 -- checkInvariant(), expectFeeDistribution()
```

> Deep dive: [references/test-organization.md](references/test-organization.md)

## Fixture Pattern (loadFixture)

**REGLA**: SIEMPRE `loadFixture` — NUNCA `beforeEach` con deploy.

`loadFixture` ejecuta el fixture una vez y restaura un snapshot en cada test. Hasta 10x más rápido que re-deploy en cada test.

### Composición de Fixtures

```typescript
// helpers/fixtures.ts
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { ethers, upgrades } from "hardhat";

// Base: deploy contracts (ver fixture completo en solidity-ronin/references/testing-patterns.md)
async function deployFixture() {
  // ... deploy usdc, vrfCoordinator, resolver, vault (proxy), mint, approve, setTier
  return { vault, usdc, resolver, vrfCoordinator, owner, operator, player1, player2, feeRON, feeTreasury, feeOps };
}

// Compuesto: base + depósitos
async function withDepositsFixture() {
  const base = await deployFixture();
  const amount = ethers.parseUnits("100", 6);
  await base.vault.connect(base.player1).deposit(amount);
  await base.vault.connect(base.player2).deposit(amount);
  return { ...base, depositAmount: amount };
}

// Compuesto: base + depósitos + duel activo
async function withActiveDuelFixture() {
  const base = await withDepositsFixture();
  const tx = await base.vault.connect(base.operator).createDuel(
    base.player1.address, base.player2.address, 0, 1,
    { value: ethers.parseEther("0.02") }
  );
  const receipt = await tx.wait();
  return { ...base, duelId: 1, receipt };
}

// Uso en tests
describe("CryptoDuelsVault", () => {
  it("deposit credits balance", async () => {
    const { vault, player1 } = await loadFixture(deployFixture);
    // ... test
  });

  it("VRF resolves active duel", async () => {
    const { vault, vrfCoordinator, duelId } = await loadFixture(withActiveDuelFixture);
    // ... test
  });
});
```

> **Fixture completo**: Ver `solidity-ronin/references/testing-patterns.md` — NO duplicar aquí.

**Anti-pattern**: `loadFixture(async () => { ... })` — función anónima bypasea el snapshot. Siempre pasar referencia a función nombrada.

## Assertion Patterns

| Qué testear | Assertion |
|-------------|-----------|
| Balance ERC20 cambió | `expect(tx).to.changeTokenBalance(usdc, player, -amount)` |
| Balance ETH cambió | `expect(tx).to.changeEtherBalance(wallet, amount)` |
| Custom error | `.to.be.revertedWithCustomError(contract, "InsufficientBalance")` |
| Custom error + args | `.to.be.revertedWithCustomError(contract, "TierNotActive").withArgs(5)` |
| Event emitido | `.to.emit(contract, "Deposited").withArgs(player.address, amount)` |
| Sin revert | `await expect(tx).to.not.be.reverted` |
| Access control OZ5 | `.to.be.revertedWithCustomError(contract, "AccessControlUnauthorizedAccount")` |
| Valor storage | `expect(await contract.balances(addr)).to.equal(expected)` |
| Revert string (evitar) | `.to.be.revertedWith("message")` — preferir custom errors |

### Ejemplo: changeTokenBalance

```typescript
it("withdraw transfers USDC to player", async () => {
  const { vault, usdc, player1 } = await loadFixture(withDepositsFixture);
  const amount = ethers.parseUnits("50", 6);

  await expect(vault.connect(player1).withdraw(amount))
    .to.changeTokenBalance(usdc, player1, amount);
});

it("withdraw deducts from vault", async () => {
  const { vault, usdc, player1 } = await loadFixture(withDepositsFixture);
  const amount = ethers.parseUnits("50", 6);

  await expect(vault.connect(player1).withdraw(amount))
    .to.changeTokenBalances(usdc, [player1, vault], [amount, -amount]);
});
```

## Hardhat Network Helpers

> Deep dive: [references/hardhat-helpers.md](references/hardhat-helpers.md)

### Funciones Críticas para CryptoDuels

```typescript
import {
  mine, time, loadFixture, setBalance, impersonateAccount
} from "@nomicfoundation/hardhat-network-helpers";

// Avanzar bloques — cancelDuel requiere CANCEL_DELAY bloques
await mine(101);

// Avanzar tiempo
await time.increase(3600); // +1 hora
await time.increaseTo(targetTimestamp); // timestamp absoluto

// Timestamp exacto para siguiente bloque (sin minar)
await time.setNextBlockTimestamp(1710000000);

// Fondear cuenta con ETH para gas/VRF fees
await setBalance(operator.address, ethers.parseEther("10"));

// Simular llamadas desde address específica
await impersonateAccount(vrfCoordinatorAddress);
const impersonatedSigner = await ethers.getSigner(vrfCoordinatorAddress);
await contract.connect(impersonatedSigner).someFunction();

// Duration helpers
const oneDay = time.duration.days(1);
const oneWeek = time.duration.weeks(1);
await time.increase(oneDay);

// Timestamp actual
const latest = await time.latest();
```

## Testing Upgrades UUPS

> Deep dive: [references/upgrade-testing.md](references/upgrade-testing.md)

**Nota Ronin**: `@openzeppelin/hardhat-upgrades` NO funciona para deploy en Ronin (ProxyAdmin no whitelisted), pero SÍ funciona para tests locales en Hardhat Network. Deploy real → `hardhat-deploy`.

### Patrón de Test de Upgrade

```typescript
import { upgrades } from "hardhat";

describe("Upgrade V1 → V2", () => {
  async function deployV1Fixture() {
    const [owner, operator, ...rest] = await ethers.getSigners();
    const V1 = await ethers.getContractFactory("CryptoDuelsVault");
    const proxy = await upgrades.deployProxy(V1, [
      owner.address, operator.address, /* ... init args */
    ], { kind: "uups" });
    return { proxy, owner, operator };
  }

  it("preserves storage after upgrade", async () => {
    const { proxy, owner } = await loadFixture(deployV1Fixture);

    // State antes del upgrade
    const balanceBefore = await proxy.balances(owner.address);

    // Upgrade a V2
    const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2");
    const upgraded = await upgrades.upgradeProxy(proxy.target, V2);

    // Storage preservado
    expect(await upgraded.balances(owner.address)).to.equal(balanceBefore);
  });

  it("new V2 functionality works", async () => {
    const { proxy } = await loadFixture(deployV1Fixture);
    const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2");
    const upgraded = await upgrades.upgradeProxy(proxy.target, V2);

    // Nueva función disponible
    expect(await upgraded.newV2Function()).to.equal(expectedValue);
  });

  it("rejects upgrade from non-admin", async () => {
    const { proxy, operator } = await loadFixture(deployV1Fixture);
    const V2 = await ethers.getContractFactory("CryptoDuelsVaultV2", operator);

    await expect(
      upgrades.upgradeProxy(proxy.target, V2)
    ).to.be.revertedWithCustomError(proxy, "AccessControlUnauthorizedAccount");
  });

  it("validates storage layout compatibility", async () => {
    const { proxy } = await loadFixture(deployV1Fixture);
    const V2Bad = await ethers.getContractFactory("CryptoDuelsVaultV2Bad");

    // OZ plugin detecta incompatibilidad de storage layout
    await expect(
      upgrades.validateUpgrade(proxy.target, V2Bad, { kind: "uups" })
    ).to.be.rejected;
  });
});
```

## Mock Patterns

| Mock | Propósito | Ubicación |
|------|-----------|-----------|
| `MockERC20` | USDC con `mint()` público | `contracts/test/MockERC20.sol` |
| `MockVRFCoordinator` | `requestRandomness` + `fulfillRandomSeed` helper | `contracts/test/MockVRFCoordinator.sol` |
| `ReentrancyAttacker` | Contrato que intenta re-entrar en `withdraw` | `contracts/test/ReentrancyAttacker.sol` |

> **Código de mocks**: Ver `solidity-ronin/references/testing-patterns.md` para MockERC20 y MockVRFCoordinator completos.

### ReentrancyAttacker Pattern (nuevo)

```solidity
// contracts/test/ReentrancyAttacker.sol
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IVault {
    function withdraw(uint256 amount) external;
}

contract ReentrancyAttacker {
    IVault public vault;
    uint256 public attackCount;

    constructor(address _vault) {
        vault = IVault(_vault);
    }

    function attack(uint256 amount) external {
        vault.withdraw(amount);
    }

    // If vault sends ETH (e.g., refund), re-enter
    receive() external payable {
        if (attackCount < 2) {
            attackCount++;
            vault.withdraw(1);
        }
    }
}
```

```typescript
it("withdraw is protected against reentrancy", async () => {
  const { vault } = await loadFixture(deployFixture);
  const Attacker = await ethers.getContractFactory("ReentrancyAttacker");
  const attacker = await Attacker.deploy(vault.target);

  // Fund attacker's vault balance via mock deposit
  // Attempt reentrancy
  await expect(attacker.attack(ethers.parseUnits("5", 6)))
    .to.be.revertedWithCustomError(vault, "ReentrancyGuardReentrantCall");
});
```

## Security Checklist → Test Cases

Mapeo de `docs/SECURITY.md` a test patterns:

| Security Item | Test Pattern | Archivo |
|---------------|-------------|---------|
| Reentrancy en withdraw | Mock attacker contract + verify revert | `security.test.ts` |
| Access control por función | Cada admin fn: llamar sin rol → revert | `security.test.ts` |
| VRF callback auth | Llamar `rawFulfillRandomSeed` desde non-coordinator → revert | `security.test.ts` |
| Late VRF callback | Cancel duel → simulate callback → verify no-op | `security.test.ts` |
| Doble cancelación | Cancel 2x → segunda reverts | `security.test.ts` |
| Pause scope | Pausar → verify `withdraw`/`cancelDuel` funcionan | `security.test.ts` |
| Fee precision | Calcular fee con BigInt → comparar con on-chain | `fees.test.ts` |
| Invariante contable | `checkInvariant()` tras cada operación | `helpers/assertions.ts` |
| Double deposit race | Deposit + withdraw concurrent → balances correctos | `security.test.ts` |
| `inDuel` guard | Player en duel activo → segundo `createDuel` reverts | `security.test.ts` |
| Zero amount | `deposit(0)`, `withdraw(0)` → revert | `security.test.ts` |
| Max uint overflow | Fee calc con `type(uint256).max` → no overflow | `fees.test.ts` |
| `_disableInitializers` | Re-llamar `initialize()` → revert | `upgrade.test.ts` |

> **Checklist completo**: `docs/SECURITY.md` (17 items). **Echidna invariants**: ver `defi-security`.

### Invariant Helper

```typescript
// helpers/assertions.ts
import { expect } from "chai";
import { Contract } from "ethers";

export async function checkInvariant(
  vault: Contract,
  usdc: Contract,
  players: string[],
  activeDuelIds: number[]
) {
  const contractBalance = await usdc.balanceOf(vault.target);

  let sumBalances = 0n;
  for (const player of players) {
    sumBalances += await vault.balances(player);
  }

  let sumEscrows = 0n;
  for (const duelId of activeDuelIds) {
    const duel = await vault.duels(duelId);
    if (duel.status === 1n) { // ACTIVE
      sumEscrows += duel.amount * 2n;
    }
  }

  // Fees already transferred out, so: contract = balances + escrows
  expect(contractBalance).to.equal(
    sumBalances + sumEscrows,
    "INVARIANT VIOLATED: sum(balances) + sum(escrows) != contract USDC balance"
  );
}
```

## Coverage & Gas Reporting

### Coverage

```bash
# Hardhat 3 (built-in)
npx hardhat test --coverage

# Hardhat 2 (plugin)
npx hardhat coverage
```

**Target**: > 95% para `CryptoDuelsVault`, > 90% para `GameResolver`.

Coverage ejecuta con gas limits altos e ignora EIP-170. **No asumir** que tests que pasan bajo coverage también pasan en red — siempre ejecutar tests normales por separado.

### Gas Reporting

```bash
REPORT_GAS=true npx hardhat test
```

**hardhat.config.ts** (v2.3+ — Etherscan V2 API, single key for all networks):
```typescript
import "hardhat-gas-reporter";

const config: HardhatUserConfig = {
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    currency: "USD",
    gasPrice: 20, // Ronin floor: 20 gwei
    coinmarketcap: process.env.CMC_API_KEY, // optional USD conversion
    // v2.3+: replaces deprecated L1Etherscan/L2Etherscan options
    etherscan: process.env.ETHERSCAN_API_KEY, // single key for all networks
  },
};
```

> **Hardhat 3.3+ built-in gas stats**: `npx hardhat test --gas-stats` prints aggregated table (min/avg/median/max/count per function). `--gas-stats-json gas-report.json` exports to JSON for CI budgets. `--snapshot` writes gas snapshots per function; `--snapshot-check` fails CI if gas increases beyond threshold. **Replaces `hardhat-gas-reporter`** for HH3 projects.
>
> **Legacy gas-reporter v2 note** (HH2 only): `L1Etherscan`/`L2Etherscan` deprecated as of v2.3.0. Use `etherscan` key instead.

### Gas Budgets

| Operación | Budget | Notas |
|-----------|--------|-------|
| `deposit` | < 80,000 | Simple transfer + storage write |
| `withdraw` | < 100,000 | Transfer + storage update |
| `createDuel` | < 200,000 | Escrow + VRF request |
| VRF callback | < 300,000 | Resolve + fee split + transfers |
| `cancelDuel` | < 150,000 | Refund 2 players |

Monitorear en CI — regression de gas = alerta.

## CI Integration para Tests

GitHub Actions workflow: compile → test → coverage → gas report. Archivo completo en [references/test-organization.md](references/test-organization.md).

> **CI de seguridad** (Slither, Echidna, Mythril): ver `defi-security/SKILL.md` — pipeline separado.

## Hardhat 3: Solidity Tests & Fuzz Nativo

HH3 soporta `.t.sol` tests (Foundry-compatible) y fuzz nativo con `testFuzz_` prefix. Ejecución: `npx hardhat test solidity`. Config: `fuzz.runs`, `fuzz.seed`, `fuzz.dictionaryWeight` en `hardhat.config.ts`.

> Deep dive: [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) — Solidity test structure, fuzz test examples (CoinFlip, Dice, HigherLower), fuzzer config.
> **Property-based testing avanzado** (Echidna invariants, Foundry `vm.assume`/`bound`): ver `defi-security/SKILL.md`.

## Anti-Patterns

| Anti-Pattern | Correcto |
|-------------|----------|
| `beforeEach` con deploy | `loadFixture(deployFixture)` |
| `loadFixture(async () => {...})` | `loadFixture(namedFunction)` |
| Tests que dependen del orden | Cada test auto-contenido via fixture |
| Hardcodear addresses | Usar `signers[N]` de ethers |
| `.to.be.reverted` genérico | `.to.be.revertedWithCustomError(c, "ErrorName")` |
| Test sin assertions | Siempre `expect(...)` explícito |
| Ignorar gas | `REPORT_GAS=true` + gas budgets |
| Deploy en mainnet sin test Saigon | Test → Saigon deploy → mainnet |
| Require strings en contratos | Custom errors (ahorra gas) |
| Test solo happy path | Incluir edge cases, reverts, boundary values |

## Reference Map

| Referencia | Contenido | Cuándo leer |
|------------|-----------|-------------|
| [references/hardhat-helpers.md](references/hardhat-helpers.md) | API completa network helpers: time, mine, snapshots, impersonate | Manipulación de tiempo/bloques |
| [references/upgrade-testing.md](references/upgrade-testing.md) | UUPS test patterns, storage validation, OZ plugin API | Tests de upgrade V1→V2 |
| [references/test-organization.md](references/test-organization.md) | File structure, naming conventions, CI config, coverage | Estructurar test suite |
| [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) | HH3 Solidity tests, fuzz tests, fuzzer config | Solidity tests nativos, fuzz |
| `solidity-ronin/references/testing-patterns.md` | Fixture completo, MockVRF, tests VRF/fees/games | Setup inicial de tests |
| `defi-security/SKILL.md` | Echidna config, Foundry fuzz, CI seguridad | Property-based testing, auditoría |
| `docs/SECURITY.md` | 17-item audit checklist | Mapear items a test cases |

## Gotchas — Errores Comunes en Testing

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Usar `hardhat_mine` sin ajustar timestamp | Block number sube pero timestamp no → inconsistencias | Usar `time.increase()` + `mine()` juntos |
| 2 | No usar `loadFixture` y hacer setup en `beforeEach` | Tests lentos, estado compartido entre tests | ALWAYS `loadFixture` para isolation |
| 3 | Testear solo happy path de VRF callback | Late callback o doble callback no cubiertos | Test: callback con duel ya cancelado/resuelto |
| 4 | Hardcodear gas prices en assertions | Ronin EIP-1559 cambia basefee | Assertions sobre lógica, no sobre gas exacto |
| 5 | No testear overflow en fee calculation con tiers altos | `feeBps × amount` puede exceder safe math | Fuzz con tier amounts cercanos a `uint256` max |
