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
> - `references/runner-stack.md` — load only when bootstrapping HH3 (init, runner choice, viem assertions, ESM config)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Solidity Testing — CryptoDuels

> Verificado: 2026-07-28 — Hardhat **3.11.1** (latest), `hardhat-node-test-runner` **3.0.17**, rocketh **0.19.8**, fast-check **4.9.0**, OZ Hardhat Upgrades **4.0.2**, Foundry **1.0.0** (latest). OZ latest stable v5.6.1, RC v5.7.0-rc.0. Assertions: node:assert + viem. Fixtures patrón HH3.
>> **HH 3.9.1 Breaking** (`--snapshot-check` → READ-ONLY): ya NO actualiza snapshots; solo detecta drift. CI: primero `--snapshot --write`, luego `--snapshot-check`. [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
>> **HH 3.10.0 New**: `memoryLimit` (gas limit compilation); `fuzz.timeout` (máximo para fuzz/invariant tests). [Source](https://github.com/NomicFoundation/hardhat/pull/8411)
>> **HH 3.10.0 Breaking**: EIP-712 stricter name resolution. [Source](https://github.com/NomicFoundation/hardhat/pull/8417)
>> **HH 3.11.0 New**: Extended Amsterdam hardfork (EIP-7778 gas accounting sin refunds; EIP-7928 block-level access lists). [Source](https://github.com/NomicFoundation/hardhat/pull/8447)
>> **HH 3.11.1** (Jul 2026): Bug fixes + `--init` now HH3-only (HH2 option removed). [Source](https://github.com/NomicFoundation/hardhat/pull/8451)

## Testing Stack

| Component | Package | Version |
|-----------|---------|---------|
| Framework | Hardhat | **3.11.1** (latest; Amsterdam hardfork support, HH3 init enforced) |
| Toolbox (recomendado HH3) | `@nomicfoundation/hardhat-toolbox-viem` | Latest — viem + node:test, oficial Nomic |
| Toolbox (legacy HH2) | `@nomicfoundation/hardhat-toolbox` | Solo si sigues con ethers + Mocha |
| Test runner | `@nomicfoundation/hardhat-node-test-runner` **3.0.17** | node:test recomendado (nativo Node, sin deps externas); peer dep HH ≥3.8.0 |
| Deploy (HH3) | `hardhat-deploy` ^2.0.8 + `rocketh` **0.19.8** | ESM nativo, fixtures via `loadAndExecuteDeploymentsFromFiles` |
| Assertions chai-style | `@nomicfoundation/hardhat-viem-assertions` | Incluye `anyValue` predicate |
| Network Helpers | `@nomicfoundation/hardhat-network-helpers` | Via toolbox |
| Upgrade Testing | `@openzeppelin/hardhat-upgrades` **4.0.2** | Solo tests locales — NO usar para deploy en Ronin; peer dep HH ≥3.6.0 |
| Coverage | Built-in (HH3 `--coverage`) | Output `coverage/html/index.html` + `coverage/lcov.info` |
| Gas Reporter | Built-in (HH3 `--gas-stats`) o `hardhat-gas-reporter` v2.3+ (HH2) | — |
| Property testing | `fast-check` **4.9.0** | latest; 4.7 features still valid (see below) |
| Mutation testing | `@stryker-mutator/core` **9.6.1** | ≥75% en Vault/GameResolver (GGA rules) |
| Language | TypeScript (strict) | 6.0.x (6.0.3 en proyecto) |
| Foundry | `foundry` **1.0.0** | latest stable (2026-02-10); nightly diario. Breaking: solc optimizer disabled by default, testFail* pattern removed, expectRevert disabled for internal calls by default, legacy console.sol signatures removed. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0) |

> **HH 3.11.1 (Jul 2026)**: Extended Amsterdam hardfork (EIP-7778, EIP-7928). Stack oficial: `hardhat-toolbox-viem` + `@nomicfoundation/hardhat-node-test-runner` 3.0.17 + viem. Init: `npx hardhat --init` → "TypeScript + Node Test Runner + Viem". ESM obligatorio en `hardhat.config.ts`. `--init` now HH3-only (HH2 option removed).
>> **HH 3.9.1 Breaking**: `--snapshot-check` ahora READ-ONLY — no actualiza snapshots, solo detecta drift. CI pipeline: primero `--snapshot --write`, luego `--snapshot-check`. [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
>> **HH 3.10.0 New**: `memoryLimit` (gas limit per file compilation), `fuzz.timeout` (fuzz/invariant test timeout). [Source](https://github.com/NomicFoundation/hardhat/pull/8411)
>> **HH 3.10.0 Breaking**: EIP-712 collector stricter name resolution. [Source](https://github.com/NomicFoundation/hardhat/pull/8417)
> **hardhat-deploy v2 + rocketh 0.19.8**: ESM nativo, `rocketh/config.ts` (named accounts), `deployViaProxy` declarativo, HCR para dev loop. Fixtures de test: `loadAndExecuteDeploymentsFromFiles()` + `networkHelpers.loadFixture()`. CryptoDuels aún usa fixtures manuales — migración opcional cuando se normalice rocketh.
> **Foundry v1.0 (Feb 2026)**: solc optimizer disabled by default (afecta gas reports de tests); `testFail*` pattern removed (usar `assert` + revert); `expectRevert` cheatcode disabled for internal calls by default; legacy `console.sol` signatures removed. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0)
> **OZ 5.6 (Feb 2026)**: ERC1967Proxy y TransparentUpgradeableProxy ahora mandan `initialize()` durante construcción — revert con `ERC1967ProxyUninitialized` si no se llama. [Source](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.6.0)
> **OZ 5.5 (2026)**: `Initializable` y `UUPSUpgradeable` ya no transpilados (alias en `contracts-upgradeable` redirige a `contracts`, se removerá en next major). `ERC721Holder`, `ERC1155Holder`, `ReentrancyGuard`, `ReentrancyGuardTransient` flagged como stateless. [Source](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.5.0)

## Test Runner: node:test vs Mocha (HH3)

En HH3 el runner es un plugin más; **CryptoDuels usa `node:test` + `hardhat-toolbox-viem`** (recomendación oficial Nomic, alineado con `vitest` del worker). Mocha solo si arrastras tests HH2 que no compensa migrar.

> Comparativa completa, init recomendado, ejemplos `node:test` + viem assertions y anti-patterns: [references/runner-stack.md](references/runner-stack.md)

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

### Composición de Fixtures (HH3 + viem + node:test)

**CryptoDuels usa el patrón real de HH3**: cada fixture es una función async que llama a `network.connect()` internamente. Sin `loadFixture` wrapper — cada `describe` block es auto-contenido.

```typescript
// helpers/fixtures.ts — patrón real del proyecto
import { network } from 'hardhat';
import { parseUnits } from 'viem';

// Base: deploy all contracts
export async function deployFixture() {
  const { viem } = await network.connect();
  // deploy usdc, vrfCoordinator, resolver, vault (ERC1967 proxy via viem.deployContract)
  return { vault, usdc, resolver, vrfCoordinator, owner, operator, player1, player2, publicClient };
}

// Compuesto: base + depósitos
export async function withDepositsFixture() {
  const base = await deployFixture();
  const amount = parseUnits('100', 6);
  await base.vault.write.deposit([amount], { account: base.player1.account });
  await base.vault.write.deposit([amount], { account: base.player2.account });
  return { ...base, depositAmount: amount };
}

// Compuesto: base + depósitos + duel activo
export async function withActiveDuelFixture() {
  const base = await withDepositsFixture();
  await base.vault.write.createDuel(
    [base.player1.account.address, base.player2.account.address, 0, 1],
    { account: base.operator.account, value: parseEther('0.02') }
  );
  return { ...base, duelId: 1n };
}

// Uso en tests (node:test)
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('CryptoDuelsVault', () => {
  it('deposit credits balance', async () => {
    const { vault, player1 } = await deployFixture();
    // ... assert.equal(await vault.read.balances([player1.account.address]), amount)
  });

  it('VRF resolves active duel', async () => {
    const { vault, vrfCoordinator, duelId } = await withActiveDuelFixture();
    // ... test
  });
});
```

> **Fixture completo**: Ver `solidity-ronin/references/testing-patterns.md` — NO duplicar aquí.

**Anti-pattern HH3**: No usar `loadFixture` de `hardhat-toolbox/network-helpers` — en este proyecto cada fixture hace su propio `network.connect()`. Si en el futuro se adopta `networkHelpers.loadFixture()` (optimización snapshot), verificar que el fixture no cierre la conexión antes del test.

## Assertion Patterns (HH3 + node:assert + viem)

**CryptoDuels usa `node:assert/strict`** — NO chai. Los matchers `.to.changeTokenBalance` son HH2/ethers.

| Qué testear | Assertion (node:assert) |
|-------------|------------------------|
| Valor igual | `assert.equal(await contract.read.balances([addr]), expected)` |
| Balance ERC20 cambió | Snapshot antes/después: `assert.equal(after - before, delta)` |
| Custom error revert | `await assert.rejects(tx, (e) => { assert.ok(e.message.includes('ErrorName')); return true; })` |
| Custom error (viem decode) | `assert.ok((e as any).cause?.data?.errorName === 'ErrorName')` si ABI disponible |
| Event emitido | `receipt = await publicClient.waitForTransactionReceipt({hash})`; `assert.ok(receipt.logs.find(...))` |
| Sin revert | `await assert.doesNotReject(tx)` |
| Access control OZ5 | `assert.ok(e.message.includes('AccessControlUnauthorizedAccount'))` |
| Booleano | `assert.ok(value)` / `assert.ok(!value)` |

> **Nota HH3**: `changeEtherBalance` / `revertedWithCustomError` solo están disponibles si usas `@nomicfoundation/hardhat-chai-matchers` (vía `hardhat-toolbox`). CryptoDuels no lo usa — usa viem + node:assert nativo.

### Ejemplo: revert con custom error

```typescript
import assert from 'node:assert/strict';

it('withdraw reverts on zero amount', async () => {
  const { vault, player1 } = await withDepositsFixture();

  await assert.rejects(
    vault.write.withdraw([0n], { account: player1.account }),
    (err: unknown) => {
      assert.ok((err as Error).message.includes('ZeroAmount'));
      return true;
    }
  );
});
```

### Ejemplo: verificar balance (snapshot before/after)

```typescript
it('withdraw transfers USDC to player', async () => {
  const { vault, usdc, player1 } = await withDepositsFixture();
  const before = await usdc.read.balanceOf([player1.account.address]);
  await vault.write.withdraw([parseUnits('50', 6)], { account: player1.account });
  assert.equal(await usdc.read.balanceOf([player1.account.address]) - before, parseUnits('50', 6));
});
```

## Hardhat Network Helpers

> Deep dive: [references/hardhat-helpers.md](references/hardhat-helpers.md)

### Funciones Críticas para CryptoDuels (HH3)

En HH3, los network helpers vienen de `networkHelpers` obtenido de `network.connect()`:

```typescript
import { network } from 'hardhat';

const { networkHelpers } = await network.connect();

// Avanzar bloques — cancelDuel requiere CANCEL_DELAY bloques
await networkHelpers.mine(101);

// Avanzar tiempo
await networkHelpers.time.increase(3600); // +1 hora
await networkHelpers.time.increaseTo(targetTimestamp);

// Timestamp exacto para siguiente bloque
await networkHelpers.time.setNextBlockTimestamp(1710000000n);

// Fondear cuenta con ETH
await networkHelpers.setBalance(operator.address, 10n ** 18n);

// Impersonar cuenta
await networkHelpers.impersonateAccount(vrfCoordinatorAddress);

// Timestamp actual
const latest = await networkHelpers.time.latest();
```

> **Migración HH2→HH3**: reemplazar `import { mine, time } from "@nomicfoundation/hardhat-network-helpers"` por el patrón `network.connect()` de arriba. Ver `references/runner-stack.md` para guía completa.

## Testing Upgrades UUPS

> Deep dive: [references/upgrade-testing.md](references/upgrade-testing.md)

**Nota Ronin**: `@openzeppelin/hardhat-upgrades` NO funciona para deploy en Ronin (ProxyAdmin no whitelisted), pero SÍ funciona para tests locales en Hardhat Network. Deploy real → `hardhat-deploy`.

### Patrón de Test de Upgrade (HH3)

> **Nota**: `@openzeppelin/hardhat-upgrades` aún usa la API de ethers internamente. En HH3 + viem, los upgrade tests mezclan ethers (para el plugin OZ) con viem (para leer state). Mantener separados.

```typescript
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ethers, upgrades } from 'hardhat'; // OZ plugin requiere ethers

describe('Upgrade V1 → V2', () => {
  async function deployV1Fixture() {
    const [owner, operator] = await ethers.getSigners();
    const V1 = await ethers.getContractFactory('CryptoDuelsVault');
    const proxy = await upgrades.deployProxy(V1, [
      owner.address, operator.address, /* init args */
    ], { kind: 'uups' });
    return { proxy, owner, operator };
  }

  it('preserves storage after upgrade', async () => {
    const { proxy, owner } = await deployV1Fixture();
    const balanceBefore = await proxy.balances(owner.address);

    const V2 = await ethers.getContractFactory('CryptoDuelsVaultV2');
    const upgraded = await upgrades.upgradeProxy(await proxy.getAddress(), V2);

    assert.equal(await upgraded.balances(owner.address), balanceBefore);
  });

  it('rejects upgrade from non-admin', async () => {
    const { proxy, operator } = await deployV1Fixture();
    const V2 = await ethers.getContractFactory('CryptoDuelsVaultV2', operator);

    await assert.rejects(
      upgrades.upgradeProxy(await proxy.getAddress(), V2),
      (e: unknown) => {
        assert.ok((e as Error).message.includes('AccessControlUnauthorizedAccount'));
        return true;
      }
    );
  });

  it('validates storage layout compatibility', async () => {
    const { proxy } = await deployV1Fixture();
    const V2Bad = await ethers.getContractFactory('CryptoDuelsVaultV2Bad');
    await assert.rejects(
      upgrades.validateUpgrade(await proxy.getAddress(), V2Bad, { kind: 'uups' })
    );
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

### ReentrancyAttacker Pattern

Ver implementación completa en `contracts/test/ReentrancyAttacker.sol`. Test con HH3 + viem + node:assert:

```typescript
it('withdraw is protected against reentrancy', async () => {
  const { vault } = await deployFixture();
  const { viem } = await network.connect();
  const attacker = await viem.deployContract('ReentrancyAttacker', [vault.address]);

  await assert.rejects(
    attacker.write.attack([parseUnits('5', 6)]),
    (e: unknown) => {
      assert.ok((e as Error).message.includes('ReentrancyGuardReentrantCall'));
      return true;
    }
  );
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

### Invariant Helper (viem + node:assert)

```typescript
// helpers/assertions.ts — patrón HH3 real
import assert from 'node:assert/strict';
import type { Address } from 'viem';

export async function checkInvariant(
  vault: any,   // viem contract instance
  usdc: any,
  players: Address[],
  activeDuelIds: bigint[]
) {
  const contractBalance = await usdc.read.balanceOf([vault.address]);
  let sumBalances = 0n;
  for (const p of players) sumBalances += await vault.read.balances([p]);
  let sumEscrows = 0n;
  for (const id of activeDuelIds) {
    const duel = await vault.read.duels([id]);
    if (duel.status === 1n) sumEscrows += duel.amount * 2n;
  }
  assert.equal(contractBalance, sumBalances + sumEscrows,
    'INVARIANT: sum(balances) + sum(escrows) != USDC balance');
}
```

## Coverage & Gas Reporting

### Coverage

```bash
npx hardhat test --coverage          # HH3 built-in (Solidity + TS tests)
npx hardhat coverage                  # HH2 plugin solidity-coverage (DEPRECATED HH3)
```

**HH3**: `coverage/html/index.html` + `coverage/lcov.info`. Fija `allowUnlimitedContractSize: true` auto. **Target**: > 95% Vault, > 90% Resolver. Caveat: instrumentación cambia gas — ejecutar suite normal por separado. HH2→HH3: eliminar `require("solidity-coverage")` y usar `--coverage` (plugin standalone v0.8.x no soporta HH3).

### Gas Reporting

**HH3 built-in** (reemplaza `hardhat-gas-reporter` para proyectos HH3):

```bash
npx hardhat test --gas-stats                    # tabla min/avg/median/max por función
npx hardhat test --gas-stats-json gas.json      # JSON para CI budgets
npx hardhat test --snapshot                     # escribe snapshots por función
npx hardhat test --snapshot-check               # ⚠️ READ-ONLY en HH ≥3.9.1 — no actualiza snapshots
```

> **HH 3.9.1 Breaking** (`--snapshot-check` → READ-ONLY): `--snapshot-check` ahora NUNCA actualiza snapshots; solo detecta drift. CI debe correr `--snapshot --write` en push a main, y `--snapshot-check --write` NO existe. Para CI blocking: `--snapshot-check` solo (read-only → falla en drift). [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
> **HH2 legacy** (`hardhat-gas-reporter` v2.3+): usa `etherscan` key (reemplaza `L1Etherscan`/`L2Etherscan` deprecated). **NO instalar en proyectos HH3** — usar built-in.

### Gas Budgets

| Operación | Budget | Notas |
|-----------|--------|-------|
| `deposit` | < 80,000 | Simple transfer + storage write |
| `withdraw` | < 100,000 | Transfer + storage update |
| `createDuel` | < 200,000 | Escrow + VRF request |
| VRF callback | < 300,000 | Resolve + fee split + transfers |
| `cancelDuel` | < 150,000 | Refund 2 players |

Monitorear en CI con `--snapshot-check` — regression de gas = fallo de pipeline.

## CI Integration para Tests

GitHub Actions: compile → test → coverage → gas report. Workflow: [references/test-organization.md](references/test-organization.md). Seguridad (Slither, Echidna): `defi-security/SKILL.md`.

## Hardhat 3: Solidity Tests & Fuzz Nativo

HH3 soporta `.t.sol` tests (Foundry-compatible) y fuzz nativo con `testFuzz_` prefix. Ejecución: `npx hardhat test solidity`. Config: `fuzz.runs`, `fuzz.seed`, `fuzz.dictionaryWeight` en `hardhat.config.ts` bajo `test.solidity`.

### HH 3.10.0+: New Fuzz/Test Config

- **`memoryLimit`**: gas limit per Solidity file during compilation. Útil cuando compilaciones de contrato(s) gigante sobrepasan el default — previene OOM. Se configura por compiler instance en `hardhat.config.ts`. Solo relevante cuando se compilan muchos contratos simultáneos (ej. `mocks/`, `interfaces/` extensas).

- **`fuzz.timeout`**: timeout para fuzz/invariant tests en milisegundos. Por defecto se ajusta automáticamente, pero para invariant tests críticos en CI, overrider para evitar timeouts aleatorios.

  ```ts
  // hardhat.config.ts — HH3.10.0+
  solidity: {
    compilers: [{ version: '0.8.28', settings: {} }],
    // HH3.10.0+: timeout explicito para fuzz/invariant tests (ms)
    fuzz: { defaultRunSettings: { timeout: 3_600_000 } } // 1h para invariant tests críticos
  }
  ```
  > [Source](https://github.com/NomicFoundation/hardhat/pull/8411)

> Deep dive: [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) — Solidity test structure, fuzz test examples (CoinFlip, Dice, HigherLower), fuzzer config.
> **Property-based testing avanzado** (Echidna invariants, Foundry `vm.assume`/`bound`): ver `defi-security/SKILL.md`.

## Amsterdam Experimental (HH 3.10+ — Ronin no aplica aún)

HH 3.10+ incluye soporte experimental para el hardfork Amsterdam de Ethereum L1. **No relevante para Ronin** (que usa OP Stack con fork `isthmus`), pero útil si se testean contratos Cross-L1.

- HH 3.10: EIP-7708 (ETH transfers emit log) — [PR #8431](https://github.com/NomicFoundation/hardhat/pull/8431)
- HH 3.11: EIP-7778 (gas accounting sin refunds) + EIP-7928 (block-level access lists) — [PR #8447](https://github.com/NomicFoundation/hardhat/pull/8447)

Config: `networks.hardhatAmsterdam: { type: "edr-simulated", chainType: "l1", hardfork: "amsterdam" }`

## fast-check 4.x: Highlights para CryptoDuels

Proyecto usa **4.9.0** (latest). Novedades clave (changelog oficial más reciente: [4.7.0, abr 2026](https://fast-check.dev/blog/2026/04/18/whats-new-in-fast-check-4-7-0)):

| Versión | Feature | Relevancia |
|---------|---------|------------|
| 4.9 (ene 2026) | `integers()`, `oneof` con probabilidades ponderadas, `array` con `maxLength`/`uniqueValues` | Fuzzing de ranges y combos de inputs para boundary value analysis |
| 4.7 (abril 2026) | `stringMatching` con Unicode property escapes (`\p{Emoji}`, `\p{ASCII}`) | Tests de input validation en GameResolver |
| 4.7 | `fc.json()` reversible/shrinkable — acepta JSON externo y lo shrinkea | Replay de payloads de producción en tests |
| 4.0 (mar 2025) | Breaking: APIs streamlinizadas, polyfills eliminados, mejor TypeScript | [Guía migración 3.x→4.x](https://fast-check.dev/docs/migration-guide/from-3.x-to-4.x/) |

**Patrón node:test + fast-check usado en el proyecto:**

```typescript
import { describe, it } from 'node:test';
import * as fc from 'fast-check';
import { network } from 'hardhat';

describe('GameResolver properties', () => {
  let resolver: /* viem contract */;

  // Para contratos pure: deploy ONCE, correr N runs sobre la misma instancia
  before(async () => {
    const { viem } = await network.connect();
    resolver = await viem.deployContract('GameResolver', []);
  });

  it('INV-Domain: winner ∈ {1, 2} para todo input válido', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.bigInt({ min: 0n, max: 2n ** 256n - 1n }), // seed
        fc.integer({ min: 1, max: 6 }),                 // score1
        fc.integer({ min: 1, max: 6 }),                 // score2
        async (seed, score1, score2) => {
          const result = await resolver.read.resolve([seed, score1, score2, 0]);
          return result === 1n || result === 2n;
        }
      ),
      { numRuns: 1000 } // alto: pure function, ~5-15ms por call
    );
  });
});
```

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
| Magic indices a structs (`duel[6]`, `duel[7]`) | Constante exportada en `helpers/constants.ts` (ej. `DUEL_FIELD = { status: 6, vrfRequestHash: 7 }`); refactor cuando se añada el segundo uso |
| Helpers de assertion duplicados inline en cada test file | Si el aserto se repite en 2+ files, extraer a `helpers/assertions.ts` (ej. `assertAccountingInvariant`) — evita drift de mensaje y mantenimiento triple |
| `message.includes(errorName)` para verificar custom errors revertidos | Doble strategy: (1) viem decodifica a `err.cause.data.errorName` cuando el ABI está disponible — match exacto. (2) Fallback regex word-boundary `\bErrorName\b` — evita falsos positivos contra futuros errores con prefijo similar (ej. `InvalidGameType` vs `InvalidGameTypeForTier`). Ver `matchesCustomError` en `contracts/test/invariants/resolver.property.test.ts` (P1.2) |
| `fc.integer({min, max})` con `numRuns` < dominio para tests "exhaustivos" | Si el dominio es enumerable y pequeño (< 100 valores), usar `for (let v = min; v <= max; v++)` literal — fast-check NO garantiza unicidad en `numRuns`. P(coverage exhaustiva en N runs sobre N valores) = N!/N^N (~1.5% para N=6). Ver `runExhaustiveTiebreakerTest` en `contracts/test/invariants/resolver.property.test.ts` (P1.2) |
| Property tests con fixture-per-run en contratos `pure` | Para contratos sin state mutable, desplegar UNA vez en `before()` y subir `numRuns` 100-1000×. Cada call es un eth_call (~5-15ms). Ver `resolver.property.test.ts` (P1.2) — patrón opuesto al `vault.property.test.ts` (P1.1.b, fixture-per-run con `numRuns: 5-10`). Heurística: ¿el contrato tiene state que afecta el resultado? Sí → fixture-per-run + numRuns bajo. No → deploy-once + numRuns alto |

## Reference Map

| Referencia | Contenido | Cuándo leer |
|------------|-----------|-------------|
| [references/hardhat-helpers.md](references/hardhat-helpers.md) | API completa network helpers: time, mine, snapshots, impersonate | Manipulación de tiempo/bloques |
| [references/upgrade-testing.md](references/upgrade-testing.md) | UUPS test patterns, storage validation, OZ plugin API | Tests de upgrade V1→V2 |
| [references/test-organization.md](references/test-organization.md) | File structure, naming conventions, CI config, coverage | Estructurar test suite |
| [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) | HH3 Solidity tests, fuzz tests, fuzzer config | Solidity tests nativos, fuzz |
| [references/runner-stack.md](references/runner-stack.md) | node:test vs Mocha, init recomendado, viem assertions, ESM config | Setup HH3 nuevo o migración HH2→HH3 |
| `solidity-ronin/references/testing-patterns.md` | Fixture completo, MockVRF, tests VRF/fees/games | Setup inicial de tests |
| `defi-security/SKILL.md` | Echidna config, Foundry fuzz, CI seguridad | Property-based testing, auditoría |
| `docs/SECURITY.md` | 17-item audit checklist | Mapear items a test cases |
| OZ 5.6+ Breaking | ERC1967Proxy init, Create3, ERC1967Clones, SimulateCall | Tests de upgrade OZ 5.6+, deploy determinista |

## OZ 5.6+ Breaking Changes para Testing

### ERC1967Proxy debe llamar initialize() (BLOCKER testing)

OZ v5.6: `ERC1967Proxy` y `TransparentUpgradeableProxy` ahora requieren `initialize()` durante construcción. Si no se llama, revert con `ERC1967ProxyUninitialized`.

**Impacto en tests**: Cualquier test que despliegue un proxy OZ 5.6+ sin llamar `initialize()` fallará.

```typescript
// ANTES (OZ <5.6): ok
const proxy = await upgrades.deployProxy(V1, args, { kind: 'uups' });
// deployProxy llamaba initialize() internamente ✓

// OZ 5.6+: si no args de initializer, puede que necesite initialize() explicito
// Verificar en upgrade tests que deployProxy + initializer están alineados
```

### ERC721/ERC1155: no permitir setApprovalForAll(address(0), true)

OZ v5.6: previene setear operator para `address(0)`. Si CryptoDuels tiene code que hace `setApprovalForAll(address(0), true)` en tests, fallará.

```typescript
// OZ 5.6+ este revert con AccessControlForbiddenAccount
await nft.setApprovalForAll(address(0), true); // ❌ revert
```

### OZ 5.6: New — Create3 y ERC1967Clones (RC)

OZ v5.7-rc introduce `Create3` (deploy determinista de proxies via CREATE2) y `ERC1967Clones` (minimal proxy deployment via CREATE/CREATE2). Útiles para tests donde se necesita deploy determinista senza ProxyAdmin.

```solidity
// OZ 5.7-rc: deploy determinista sin ProxyAdmin
import { Create3 } from "@openzeppelin/contracts/utils/Create3.sol";
import { ERC1967Clones } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Clones.sol";

// En tests: deploy implementation determinista
address implementation = Create3.deploy(salt, type(Vault).creationCode,);
// Deploy proxy via ERC1967Clones
address proxy = ERC1967Clones.clone(implementation, data);
```

### OZ 5.7-rc: SimulateCall

`SimulateCall` permite simular calls sin mutating state — ideal para tests que verifican revert conditions o return values sin afectar estado.

### OZ 5.7-rc: Arrays reduce recursion

`Arrays.reduce()` reemplaza recursión stack overflow para arrays grandes. Útil si los tests iteran sobre arrays extensos (ej. verificar hundreds de jugadores).

> **Source**: [OZ 5.7-rc.0](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0-rc.0) — [Create3 PR #6402](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6402), [ERC1967Clones PR #6405](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6405), [SimulateCall PR #6290](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6290), [Arrays reduce PR #6324](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6324)

## Gotchas — Errores Comunes en Testing

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Usar `hardhat_mine` sin ajustar timestamp | Block number sube pero timestamp no → inconsistencias | Usar `time.increase()` + `mine()` juntos |
| 2 | No usar `loadFixture` y hacer setup en `beforeEach` | Tests lentos, estado compartido entre tests | ALWAYS `loadFixture` para isolation |
| 3 | Testear solo happy path de VRF callback | Late callback o doble callback no cubiertos | Test: callback con duel ya cancelado/resuelto |
| 4 | Hardcodear gas prices en assertions | Ronin EIP-1559 cambia basefee | Assertions sobre lógica, no sobre gas exacto |
| 5 | No testear overflow en fee calculation con tiers altos | `feeBps × amount` puede exceder safe math | Fuzz con tier amounts cercanos a `uint256` max |
| 6 | `hardhat test --snapshot-check` en HH ≥3.9.1 | **READ-ONLY**: no actualiza snapshots, solo detecta drift → CI siempre pasa si no se actualizan | Pipeline CI: `--snapshot --write` en push main + `--snapshot-check --write` en PR |
| 7 | `@openzeppelin/hardhat-upgrades` 4.0.x con HH3 + viem | Major v4: peer deps HH ≥3.6.0, ethers 6.14+; `ethers` plugin aún requerido para upgrade tests (mezcla de ethers+viem) | Mantener `ethers` solo para OZ upgrades; viem para todo lo demás |
| 8 | `--snapshot-check` como única línea de CI | Sin baseline previa (`--snapshot --write`), no hay qué verificar → CI false-positive | Siempre ejecutar snapshot write primero (main/pipeline base), luego snapshot-check |
| 9 | HH 3.10.0+ EIP-712 stricter name resolution | Collectors con nombres de dominio ambiguos fallan — `TypedDataEncoder` throws | Verificar que `EIP712Domain` name match exacto entre contrato y test |
| 10 | Foundry v1.0: solc optimizer disabled by default | Gas reports de `.t.sol` tests son más altos que antes (antes enabled) | Configurar `optimizer.runs` explicito en `foundry.toml` para reproducibilidad |
| 11 | Foundry v1.0: `testFail*` pattern removed | Tests que usan `function testFail_...()` no compilan — pattern eliminado | Reemplazar con `assert(revert)` o `vm.expectRevert()` + `function test_...()` |
| 12 | Foundry v1.0: `expectRevert` disabled for internal calls | `vm.expectRevert(...)` no funciona para calls internas por default | Usar `vm.expectRevert(...).from(msg.sender)` o habilitar explícitamente |
| 13 | Foundry v1.0: legacy console.sol removed | `import "console.sol"` con old signatures falla compilation | Usar `import { log, console } from "forge-std/console.sol"` o `console2.sol` |
| 14 | OZ 5.6: ERC1967Proxy mandan initialize() | Proxy sin `initialize()` → `ERC1967ProxyUninitialized` revert | Verificar que `upgrades.deployProxy()` llama `initialize()` en tests OZ 5.6+ |

## Foundry v1.0+ Lints para Testing

Foundry nightly (Jul 2026) añadió nuevos lints que afectan tests:

| Lint | Qué detecta | Impacto en tests |
|------|-------------|-----------------|
| `protected-vars` | Variables que deberían ser `private`/`internal` | Warn en tests que acceden a vars que deberían ser encapsuladas |
| `unsafe ecrecover` | Uso directo de `ecrecover` sin validación | Error en tests que verifican signatures con ecrecover raw |
| `unsafe ERC721 mint` | Mint de NFT sin verificar recipient | Warning en tests de minting |
| `selector collisions` | Funciones con mismo 4-byte selector | Error si tests dependen de selectors específicos |
| `enumerable loop removal` | Remover elementos de EnumerableSet/Map sin cuidado | Warning en tests que manipulan sets/maps |
| `balance reentrancy` | Chequear balance antes de external call | Warning en tests de reentrancy que dependen de balance pre/post |

> **Source**: [Foundry nightly 5aff6cd](https://github.com/foundry-rs/foundry/releases/tag/nightly-5aff6cd84d44310087aacca088500cc147f5a0bf)

## Solidity 0.8.36: SSA CFG stack-to-memory spilling

Solidity 0.8.36 introduce SSA CFG experimental con stack-to-memory spilling que soluciona `stack-too-deep` sin necesidad de reorganizar variables.

**Impacto en tests**: Si se actualiza a 0.8.36, tests que antes fallaban por stack overflow pueden compilar sin cambios. Verificar que gas reports no cambien significativamente.

> **Source**: [Solidity 0.8.36 blog](https://soliditylang.org/blog/2026/07/09/solidity-0.8.36-release-announcement)