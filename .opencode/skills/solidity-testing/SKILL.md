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

> Verificado: 2026-08-04 — Hardhat **3.12.0** (latest, `--grep-exclude`, stack trace fixes), `hardhat-node-test-runner` **3.1.0**, rocketh **0.19.9**, fast-check **4.9.0** (latest, latest blog 4.7 still valid). OZ Hardhat Upgrades **4.0.2**. forge-std **1.16.1** (SOLC_LATEST 0.8.35, "error"→"err"). **Foundry v1.0.0+**: testFail* pattern REMOVED, solc optimizer disabled by default; v1.7.1 latest stable. Assertions actualizadas a node:assert + viem. Fixtures corregidos a patrón HH3 real del proyecto.
>> **HH 3.12.0 New** (`--grep-exclude`): flag para excluir tests por nombre en Solidity y Mocha tests (negación del filtro `--grep`). Útil para skip tests específicos sin comentarlos: `hardhat test --grep-exclude "integration"` ([PR #8442](https://github.com/NomicFoundation/hardhat/pull/8442)).
>> **HH 3.12.0 Bugfix**: stack traces vacíos en Solidity test failures con `-vvv` o superior ([PR #8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
>> **HH 3.12.0 Bugfix**: stack traces faltantes cuando invariant ya falla en check inicial con `-vvv` o superior ([PR #8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
>> **HH 3.12.0 New** (experimental): EIP-7843 SLOTNUM en hardfork Amsterdam — `SLOTNUM` opcode (`0x4b`) retorna `slotNumber` del bloque; EDR simula incrementando por block minado, starting from 0 o fork block slot number ([PR #8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
>> **HH 3.9.1 Breaking** (`--snapshot-check` → READ-ONLY): `hardhat test --snapshot-check` ya NO actualiza snapshots; falla al detectar drift. CI debe usar `--snapshot --write` primero, luego `--snapshot-check`. [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
>> **HH 3.10.0 Breaking** EIP-712 stricter name resolution: collectors now enforce stricter domain name resolution. [Source](https://github.com/NomicFoundation/hardhat/pull/8417)
>> **HH 3.10.0 New**: `memoryLimit` config para Solidity test compilation (gas limit per file); `fuzz.timeout` for fuzz/invariant tests. [Source](https://github.com/NomicFoundation/hardhat/pull/8411)
>> **HH 3.11.0 New**: Extended Amsterdam hardfork support (EIP-7778, EIP-7928). [Source](https://github.com/NomicFoundation/hardhat/pull/8447)
>> **HH 3.11.1 New**: `paths.sources` + `paths.tests.solidity` overlap fix — directorios en ambos ahora tratados como source, no test. [Source](https://github.com/NomicFoundation/hardhat/pull/8452)
>> **HH 3.11.1 Breaking**: Remove Hardhat 2 option from `--init` process — HH3-only init going forward. [Source](https://github.com/NomicFoundation/hardhat/pull/8451)

## Testing Stack

| Component | Package | Version |
|-----------|---------|---------|
| Framework | Hardhat | **3.12.0** (latest, `--grep-exclude`, stack trace fixes) |
| Toolbox (recomendado HH3) | `@nomicfoundation/hardhat-toolbox-viem` | Latest — viem + node:test, oficial Nomic |
| Toolbox (legacy HH2) | `@nomicfoundation/hardhat-toolbox` | Solo si sigues con ethers + Mocha |
| Test runner | `@nomicfoundation/hardhat-node-test-runner` **3.1.0** | node:test recomendado (nativo Node, sin deps externas); peer dep HH ≥3.8.0; `--grep-exclude` support |
| Deploy (HH3) | `hardhat-deploy` ^2.0.8 + `rocketh` **0.19.9** | ESM nativo, fixtures via `loadAndExecuteDeploymentsFromFiles` |
| Assertions chai-style | `@nomicfoundation/hardhat-viem-assertions` | Incluye `anyValue` predicate |
| Forge Std | **1.16.1+** | SOLC_LATEST → 0.8.35; `error` → `err`; immutable releases pin `foundryup --version v1.7.1` |
| Network Helpers | `@nomicfoundation/hardhat-network-helpers` | Via toolbox |
| Upgrade Testing | `@openzeppelin/hardhat-upgrades` **4.0.2** | Solo tests locales — NO usar para deploy en Ronin; peer dep HH ≥3.6.0 |
| Coverage | Built-in (HH3 `--coverage`) | Output `coverage/html/index.html` + `coverage/lcov.info` |
| Gas Reporter | Built-in (HH3 `--gas-stats`) o `hardhat-gas-reporter` v2.3+ (HH2) | — |
| Property testing | `fast-check` **4.9.0** | latest; 4.7 features still valid (see below) |
| Mutation testing | `@stryker-mutator/core` **9.6.1** | ≥75% en Vault/GameResolver (GGA rules) |
| Language | TypeScript (strict) | 6.0.x (6.0.3 en proyecto) |

> **HH 3.12.0 (Jul 2026)**: `--grep-exclude` flag para negación de filtro de tests en Solidity + Mocha ([#8442](https://github.com/NomicFoundation/hardhat/pull/8442)). Stack trace fixes para Solidity failures y invariant initial check con `-vvv` ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)). Stack oficial: `hardhat-toolbox-viem` + `@nomicfoundation/hardhat-node-test-runner` 3.1.0 + viem. Init: `npx hardhat --init` → "TypeScript + Node Test Runner + Viem". ESM obligatorio en `hardhat.config.ts`.
>> **HH 3.9.1 Breaking**: `--snapshot-check` ahora READ-ONLY — no actualiza snapshots, solo detecta drift. CI pipeline: primero `--snapshot --write`, luego `--snapshot-check`. [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
>> **HH 3.10.0 New**: `memoryLimit` (gas limit per file compilation), `fuzz.timeout` (fuzz/invariant test timeout). [Source](https://github.com/NomicFoundation/hardhat/pull/8411)
>> **HH 3.10.0 Breaking**: EIP-712 collector stricter name resolution. [Source](https://github.com/NomicFoundation/hardhat/pull/8417)
>> **HH 3.11.1 New**: `paths.sources` + `paths.tests.solidity` overlap fix — directorios en ambos tratados como source, no test. [Source](https://github.com/NomicFoundation/hardhat/pull/8452)
>> **HH 3.11.1 Breaking**: Remove Hardhat 2 option from `--init` — HH3-only init going forward. [Source](https://github.com/NomicFoundation/hardhat/pull/8451)
>> **HH 3.12.0 New** (experimental): EIP-7843 SLOTNUM en Amsterdam hardfork — `SLOTNUM` opcode retorna slot number; EDR simula incrementando por block mined, desde 0 o fork block slot ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
>> **HH 3.12.0 Bugfix**: stack traces vacíos en Solidity test failures con `-vvv` ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)); stack traces faltantes cuando invariant falla en check inicial ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
> **forge-std v1.16.1**: SOLC_LATEST bumped to 0.8.35; `error` → `err` (Solidity 0.8.35 reserves "error" as future keyword); new: `expectAndMockCall`, `console.table`, `currentFilePath()` (v1.16.0). [Source](https://github.com/foundry-rs/forge-std/pull/854)
> **hardhat-viem 2.1.4**: Load `viem` via `require` instead of dynamic import. [Source](https://github.com/NomicFoundation/hardhat/releases/tag/%40nomicfoundation%2Fhardhat-viem%402.1.4)
> **rocketh v0.19.9**: Latest release. ESM nativo, `rocketh/config.ts`, `deployViaProxy` declarativo. [Source](https://www.npmjs.com/package/rocketh?activeTab=versions)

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

## Test Filtering (HH 3.12.0+)

HH 3.12.0 introduced `--grep-exclude` — negation filter for Solidity and Mocha tests. Complements the existing `--grep` include filter.

```bash
# Incluir solo tests de seguridad
npx hardhat test --grep "security"

# Excluir tests lentos (integration) mientras se corre suite rápida
npx hardhat test --grep-exclude "integration"

# Combinar: incluir pero con exclusiones
npx hardhat test --grep "Vault" --grep-exclude "integration"
```

> `--grep` (HH2→HH3) filtra por nombre de test (include/regex). `--grep-exclude` (HH 3.12.0+) aplica exclusión DESPUÉS del include. Útil para CI: correr solo fast tests en PR, integration en push a main. [Source](https://github.com/NomicFoundation/hardhat/pull/8442)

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

## Foundry — Major Release Notes (v1.0.0→v1.7.1)

> **CRITICO**: Foundry v1.0.0 (2025-09) fue release mayor con breaking changes. v1.7.1 es latest estable (agosto 2026). Pin en CI con `foundryup --version v1.7.1`.

### Breaking Changes Foundry v1.0.0

- **`testFail*` pattern REMOVED**: Ya no se pueden usar funciones `test*Fail*` para testear reverts. Migrar a `vm.expectRevert`. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0)
- **Solc optimizer disabled by default**: Cambia comportamiento de gas reports entre compilaciones. Si tenias `optimizer.runs` alto y de repente gas reports suben, esto es la causa. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0)

### Breaking Changes forge-std v1.16.1

- **`error()` → `err()`**: Cheatcode renombrado porque Solidity 0.8.35 reserva la keyword `error` para uso futuro. Los tests existentes que llamen `vm.error(...)` fallarán en compilación. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0)
- **SOLC_LATEST → 0.8.35**: forge-std actualiza su versión de Solidity por defecto.

### Changes Foundry v1.7.1

- **Solc 0.8.35 keyword warning fix**: El warning sobre keyword reservada `error` eliminado en 0.8.35 ya no molesta. [Source](https://github.com/foundry-rs/foundry/pull/14615)
- **Reverter-address enforcement for CREATE frames**: Los CREATE frames ahora verifican reverter-address de forma estricta. [Source](https://github.com/foundry-rs/foundry/pull/14619)
- **`--fuzz-seed` ahora efectivo en `forge coverage`**: Si tu coverage varia entre runs, pin `--fuzz-seed` en CI para results reproducibles. [Source](https://github.com/foundry-rs/foundry/pull/14610)
- **`expectEmit` reverts preservados**: Reverts dentro de `expectEmit` blocks ahora se preservan correctamente. [Source](https://github.com/foundry-rs/foundry/pull/14615)

### Best Practices Foundry

- **Immutable releases**: `foundryup --version v1.7.1` fijo en CI (ya no se sobreescriben). [Source](https://github.com/foundry-rs/foundry/pull/14496)
- **`workers = "auto"`** en `[invariant]` — paralelización automática. [Source](https://github.com/foundry-rs/foundry/pull/15726)
- **`assert_all = true`** default — evalua TODAS las funciones `invariant_*` por run. [Source](https://github.com/foundry-rs/foundry/pull/12587)
- **`memoryLimit`** (HH3): gas limit per file compilation para prevenir OOM con muchos mocks/interfaces. [Source](https://github.com/NomicFoundation/hardhat/pull/8411)

### Migration Cheat Sheet: testFail* → vm.expectRevert

```solidity
// ANTES (Foundry < 1.0 — YA NO FUNCIONA):
function testFailRevert() public {
    vault.withdraw(0); // Expected to revert
}

// DESPUÉS (Foundry ≥ 1.0):
function test_revert_on_zero_withdraw() public {
    vm.expectRevert(vault.ZeroAmount.selector);
    vault.withdraw(0);
}
```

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

## Slither 0.11.x — Notas de Version

- **0.11.6**: Soporte para Solc 0.8.35 `ERC7201` comptime builtin. Si usas ERC7201 storage layout (EIP-7201), Slither 0.11.6+ lo detecta correctamente. [Source](https://github.com/crytic/slither/pull/3015)
- **0.11.x**: UUPS proxy + OpenZeppelin v5 ROTO ( Ronin Upgradeable Timelock ) genera false positives en certain detectors. Verificar con `--exclude-contract-name` si aplica.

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

## Gotchas — Errores Comunes en Testing

| # | Gotcha | Consecuencia | Fix |
|---|--------|-------------|-----|
| 1 | Usar `hardhat_mine` sin ajustar timestamp | Block number sube pero timestamp no → inconsistencias | Usar `time.increase()` + `mine()` juntos |
| 2 | No usar `loadFixture` y hacer setup en `beforeEach` | Tests lentos, estado compartido entre tests | ALWAYS `loadFixture` para isolation |
| 3 | Testear solo happy path de VRF callback | Late callback o doble callback no cubiertos | Test: callback con duel ya cancelado/resuelto |
| 4 | Hardcodear gas prices en assertions | Ronin EIP-1559 cambia basefee | Assertions sobre lógica, no sobre gas exacto |
| 5 | No testear overflow en fee calculation con tiers altos | `feeBps × amount` puede exceder safe math | Fuzz con tier amounts cercanos a `uint256` max |
| 6 | `hardhat test --snapshot-check` en HH ≥3.9.1 | **READ-ONLY**: no actualiza snapshots, solo detecta drift → CI siempre pasa si no se actualizan | Pipeline CI: `--snapshot --write` en push main + `--snapshot-check` en PR (READ-ONLY, falla con drift) |
| 7 | `@openzeppelin/hardhat-upgrades` 4.0.x con HH3 + viem | Major v4: peer deps HH ≥3.6.0, ethers 6.14+; `ethers` plugin aún requerido para upgrade tests (mezcla de ethers+viem) | Mantener `ethers` solo para OZ upgrades; viem para todo lo demás |
| 8 | `--snapshot-check` como única línea de CI | Sin baseline previa (`--snapshot --write`), no hay qué verificar → CI false-positive | Siempre ejecutar snapshot write primero (main/pipeline base), luego snapshot-check |
| 9 | HH 3.10.0+ EIP-712 stricter name resolution | Collectors con nombres de dominio ambiguos fallan — `TypedDataEncoder` throws | Verificar que `EIP712Domain` name match exacto entre contrato y test |
| 10 | `--grep-exclude` disponible desde HH 3.12.0 | Tests que dependen de `--grep` no filtran exclusiones si se actualiza a HH 3.12+ sin awareness | `--grep-exclude` aplica negación DESPUÉS de `--grep`; HH < 3.12 no reconoce el flag (falla con unknown option) |
| 11 | Stack traces vacíos en Solidity tests con `-vvv` (HH < 3.12.0) | Debug de revert en Solidity tests sin información útil — solo se veía "Error" sin línea del contrato | Actualizar a HH 3.12.0+ que fija stack traces para Solidity failures y invariant initial check ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)) |
| 12 | Foundry ≥ 1.0: usar `Test*` o `test*Fail*` pattern | Foundry v1.0.0 REMOVED `testFail*` pattern — los tests existentes que usan `testFail*` fallan sin compilar | Migrar todos los tests a `vm.expectRevert()`. Ver `## Foundry — Major Release Notes` en esta skill |
| 13 | Forge Std `error()` cheatcode en Solidity 0.8.35 | `error` es keyword reservada en Solc 0.8.35 — compilación falla | Usar `err()` en lugar de `error()`. forge-std 1.16.1+ usa `err` por defecto |
| 14 | No pin Foundry version en CI | Foundry mutable tags → builds no determinísticos entre runs | `foundryup --version v1.7.1` en CI workflow |
| 15 | `--fuzz-seed` no pindeado en `forge coverage` | Coverage results varían entre runs por fuzz no-determinístico | Añadir `--fuzz-seed <value>` fija en CI para coverage reproducible |
| 16 | Slither 0.11.x sin soporte Solc 0.8.35 | ERC7201 comptime builtin no detectado — false negatives en storage layout | Actualizar a Slither 0.11.6+ ([PR #3015](https://github.com/crytic/slither/pull/3015)) |
