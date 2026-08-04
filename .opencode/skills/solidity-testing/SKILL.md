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

> Verificado: 2026-08-04 — Hardhat **3.12.0** (latest), `hardhat-node-test-runner` **3.1.0**, rocketh **0.19.9**, fast-check **4.9.0** (latest, latest blog 4.7 still valid). OZ Hardhat Upgrades **4.0.2**. forge-std **1.16.1** (SOLC_LATEST 0.8.35, "error"→"err"). Assertions actualizadas a node:assert + viem. Fixtures corregidos a patrón HH3 real del proyecto.
>> **HH 3.12.0 New** `--grep-exclude` flag: excluir tests por regex para Solidity y Mocha tests, útil para saltar tests lentos/invariant en dev sin recompilar. [Source](https://github.com/NomicFoundation/hardhat/pull/8442)
>> **HH 3.12.0 New** EIP-7843 SLOTNUM experimental: `slotNumber` header field y `SLOTNUM` (0x4b) opcode en Amsterdam; valor simulado (incrementa por bloque minado). [Source](https://github.com/NomicFoundation/hardhat/pull/8472)
>> **HH 3.12.0 Breaking** `process.env` precedence: env vars resuelven config variables AHORA antes de hooks `configurationVariables` — keystore y otros plugins NO pueden overrider vars de entorno. [Source](https://github.com/NomicFoundation/hardhat/pull/8464)
>> **HH 3.12.0 Fix** Stack traces vacios en Solidity test failures con `-vvv+` — now muestran trace completo. [Source](https://github.com/NomicFoundation/hardhat/pull/8472)
>> **HH 3.12.0 Fix** Invariant initial check traces — invariant tests que fallan en primera check ahora muestran trace correcto. [Source](https://github.com/NomicFoundation/hardhat/pull/8472)
>> **HH 3.12.0 Deps** `chokidar` y `p-map` actualizados a mayor version; Ignition off-by-one nonce sync fixed. [Source](https://github.com/NomicFoundation/hardhat/pull/8470)
>> **HH 3.9.1 Breaking** (`--snapshot-check` → READ-ONLY): `hardhat test --snapshot-check` ya NO actualiza snapshots; falla al detectar drift. CI debe usar `--snapshot --write` primero, luego `--snapshot-check`. [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
>> **HH 3.10.0 Breaking** EIP-712 stricter name resolution: collectors now enforce stricter domain name resolution. [Source](https://github.com/NomicFoundation/hardhat/pull/8417)
>> **HH 3.10.0 New**: `memoryLimit` config para Solidity test compilation (gas limit per file); `fuzz.timeout` for fuzz/invariant tests. [Source](https://github.com/NomicFoundation/hardhat/pull/8411)
>> **HH 3.11.0 New**: Extended Amsterdam hardfork support (EIP-7778, EIP-7928). [Source](https://github.com/NomicFoundation/hardhat/pull/8447)
>> **HH 3.11.1 New**: `paths.sources` + `paths.tests.solidity` overlap fix — directorios en ambos ahora tratados como source, no test. [Source](https://github.com/NomicFoundation/hardhat/pull/8452)
>> **HH 3.11.1 Breaking**: Remove Hardhat 2 option from `--init` process — HH3-only init going forward. [Source](https://github.com/NomicFoundation/hardhat/pull/8451)

## Testing Stack

| Component | Package | Version |
|-----------|---------|---------|
| Framework | Hardhat | **3.12.0** (latest; --grep-exclude, EIP-7843 SLOTNUM, env var precedence, stack trace fixes) |
| Toolbox (recomendado HH3) | `@nomicfoundation/hardhat-toolbox-viem` | Latest — viem + node:test, oficial Nomic |
| Toolbox (legacy HH2) | `@nomicfoundation/hardhat-toolbox` | Solo si sigues con ethers + Mocha |
| Test runner | `@nomicfoundation/hardhat-node-test-runner` **3.1.0** | node:test recomendado (nativo Node, sin deps externas); peer dep HH ≥3.8.0; soporta `--grep-exclude` |
| Deploy (HH3) | `hardhat-deploy` ^2.0.8 + `rocketh` **0.19.9** | ESM nativo, fixtures via `loadAndExecuteDeploymentsFromFiles` |
| Assertions chai-style | `@nomicfoundation/hardhat-viem-assertions` | Incluye `anyValue` predicate |
| Forge Std | **1.16.1** | SOLC_LATEST → 0.8.35; `error` → `err` (Solidity 0.8.35 reserva keyword); `expectAndMockCall`, `console.table`, `currentFilePath()` (v1.16.0) |
| Network Helpers | `@nomicfoundation/hardhat-network-helpers` | Via toolbox |
| Upgrade Testing | `@openzeppelin/hardhat-upgrades` **4.0.2** | Solo tests locales — NO usar para deploy en Ronin; peer dep HH ≥3.6.0 |
| Coverage | Built-in (HH3 `--coverage`) | Output `coverage/html/index.html` + `coverage/lcov.info` |
| Gas Reporter | Built-in (HH3 `--gas-stats`) o `hardhat-gas-reporter` v2.3+ (HH2) | — |
| Property testing | `fast-check` **4.9.0** | latest; 4.7 features still valid (see below) |
| Mutation testing | `@stryker-mutator/core` **9.6.1** | ≥75% en Vault/GameResolver (GGA rules) |
| Language | TypeScript (strict) | 6.0.x (6.0.3 en proyecto) |

> **HH 3.12.0 (Aug 2026)**: New `--grep-exclude` for test name negation (Solidity + Mocha); experimental EIP-7843 `slotNumber`/`SLOTNUM` on Amsterdam; env vars take precedence over `configurationVariables` hooks (keystore can no longer override); stack trace fix for Solidity test failures at `-vvv+`; invariant initial check traces fixed; `chokidar`/`p-map` updated; Ignition off-by-one nonce sync fix; fixed project init compilation output dirs not copied from template. Stack oficial: `hardhat-toolbox-viem` + `@nomicfoundation/hardhat-node-test-runner` 3.1.0 + viem. Init: `npx hardhat --init` → "TypeScript + Node Test Runner + Viem". ESM obligatorio en `hardhat.config.ts`.
>> **HH 3.9.1 Breaking**: `--snapshot-check` ahora READ-ONLY — no actualiza snapshots, solo detecta drift. CI pipeline: primero `--snapshot --write`, luego `--snapshot-check`. [Source](https://github.com/NomicFoundation/hardhat/pull/8391)
>> **HH 3.10.0 New**: `memoryLimit` (gas limit per file compilation), `fuzz.timeout` (fuzz/invariant test timeout). [Source](https://github.com/NomicFoundation/hardhat/pull/8411)
>> **HH 3.10.0 Breaking**: EIP-712 collector stricter name resolution. [Source](https://github.com/NomicFoundation/hardhat/pull/8417)
>> **HH 3.11.1 New**: `paths.sources` + `paths.tests.solidity` overlap fix — directorios en ambos tratados como source, no test. [Source](https://github.com/NomicFoundation/hardhat/pull/8452)
>> **HH 3.11.1 Breaking**: Remove Hardhat 2 option from `--init` — HH3-only init going forward. [Source](https://github.com/NomicFoundation/hardhat/pull/8451)
>> **HH 3.12.0 New**: `--grep-exclude` flag — excluir tests por regex pattern para Solidity y Mocha tests. [Source](https://github.com/NomicFoundation/hardhat/pull/8442)
>> **HH 3.12.0 New**: EIP-7843 `SLOTNUM` experimental — `slotNumber` header field y opcode 0x4b en Amsterdam; simualdo per-block. [Source](https://github.com/NomicFoundation/hardhat/pull/8472)
>> **HH 3.12.0 Breaking**: `process.env` precedence over `configurationVariables` hooks — env vars se resuelven ANTES que hooks de plugins como keystore. [Source](https://github.com/NomicFoundation/hardhat/pull/8464)
>> **HH 3.12.0 Fix**: Stack traces vacios fix — Solidity test failures en `-vvv+` ahora muestran trace completo. [Source](https://github.com/NomicFoundation/hardhat/pull/8472)
>> **HH 3.12.0 Fix**: Invariant initial check traces — invariant tests que fallan en primera check ahora muestran trace. [Source](https://github.com/NomicFoundation/hardhat/pull/8472)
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
npx hardhat test --grep-exclude "invariant|slow" # excluir tests lentos del gas report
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

### HH 3.12.0+: `--grep-exclude` Flag

Excluye tests por regex. Complementario a `--grep` (solo incluir). Útil para saltar tests lentos (invariant, exhaustive) o tests breaking conocidos sin necesitar recompilar.

```bash
# Ejecutar solo tests de vault, excluir upgrade
npx hardhat test --grep "CryptoDuelsVault" --grep-exclude "upgrade"

# Ejecutar solo tests de GameResolver
npx hardhat test --grep "GameResolver" --grep-exclude "\.fees\."

# Excluir invariant tests (lentos, usar solo en CI)
npx hardhat test --grep-exclude "invariant|property"

# Funciona con Solidity tests (.t.sol) y TypeScript tests
npx hardhat test solidity --grep-exclude "slow|integration"
```

> **Nota**: `--grep` Y `--grep-exclude` trabajan juntos — primer filtro `--grep` (include), luego `--grep-exclude` (exclude). Pattern debe regex válida. node:test runner no soporta `--grep-exclude` (solo Solidity/Mocha/TS tests). [Source](https://github.com/NomicFoundation/hardhat/pull/8442)

### HH 3.12.0+: `process.env` Precedence over Hooks

HH 3.12.0 cambia la resolución de config variables: `process.env` se resuelve AHORA antes de ejecutar hooks `configurationVariables` (keystore, etc.). **Breaking**: plugins que antes podían overrider vars de entorno (ej. `HARDHAT_DEPLOY_KEYSTORE`) ya NO pueden.

```typescript
// hardhat.config.ts — HH 3.12.0+ env var precedence
import { HardhatUserConfig } from 'hardhat/config';

// HARDHAT_NETWORK_* vars en entorno AHORA toman precedence sobre hooks
// Ej: HARDHAT_NETWORK_ronin_url se usa directo, NO se consulta al keystore hook
const config: HardhatUserConfig = {
  networks: {
    ronin: {
      url: process.env.RONIN_RPC_URL || 'https://ronin.roninchain.com',
      // En HH <3.12.0, hooks de keystore PODIAN overrider process.env.RONIN_RPC_URL
      // En HH ≥3.12.0, process.env SEMPRE gana — hooks se skip si var existe
    },
  },
};
```

> **Migración**: si tu pipeline usa keystore + vars de entorno para override, verificar que `process.env` vars se setean ANTES de ejecutar `hardhat test`. En HH 3.12.0+ esto es garantizado. [Source](https://github.com/NomicFoundation/hardhat/pull/8464)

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
- HH 3.12: **EIP-7843 SLOTNUM experimental** — blocks incluyen `slotNumber` header field, opcode `SLOTNUM` (0x4b) retorna valor; simulado (incrementa 1 por bloque minado, start 0 en nueva chain, o desde forked block slot). EDR no tiene consensus layer. — [PR #8472](https://github.com/NomicFoundation/hardhat/pull/8472)

Config: `networks.hardhatAmsterdam: { type: "edr-simulated", chainType: "l1", hardfork: "amsterdam" }`

## Foundry Nightly — Features 2026-07

> Verificado: 2026-07-28 — Foundry nightly builds activos, immutable releases disponibles.

### Nuevas Features Relevant para CryptoDuels

| Feature | PR | Relevancia |
|---------|----|------------|
| `forge verify external factory deployments` | [#15863](https://github.com/foundry-rs/foundry/pull/15863) | Verificar contratos deployados via factory (ej. UUPS proxy) sin recompilar |
| `preserve revert data when tracing` | [#15838](https://github.com/foundry-rs/foundry/pull/15838) | Debugging de reverts con revert data preservada en trace output |
| `minimize broken invariant corpus` | [#15854](https://github.com/foundry-rs/foundry/pull/15854) | Reduce corpus de invariant tests rotos — más rápido en CI |
| `warn on bool invariant returns` | [#15853](https://github.com/foundry-rs/foundry/pull/15853) | Alerta si invariant test retorna bool en lugar de usar assertions |
| `support libraries in verify-bytecode` | [#15856](https://github.com/foundry-rs/foundry/pull/15856) | Verificar bytecode de libraries (útil para librerías de utilidades) |

### Best Practices Nuevas

- **`workers = "auto"`** en `[invariant]` section de `foundry.toml` — paralelización automática de invariant tests. [Source](https://github.com/foundry-rs/foundry/pull/15726)
- **`assert_all = true`** ahora default — evalua TODAS las funciones `invariant_*` por run, no solo la primera que falla. [Source](https://github.com/foundry-rs/foundry/pull/12587)
- **Immutable releases**: `foundryup --version <tag>` fijo para determinismo en CI. Los releases ya no se sobreescriben. [Source](https://github.com/foundry-rs/foundry/releases)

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
| CI test suite sin `--grep-exclude` para filtering | Ejecutar TODOS los tests incluyendo invariant/exhaustive en dev → lento. Usar `--grep-exclude "invariant|exhaustive|slow"` para dev fast path; reservar `--grep-exclude` vacio (full run) solo para CI/nightly. [Source](https://github.com/NomicFoundation/hardhat/pull/8442) |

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
| 10 | HH 3.12.0+ `process.env` precedence | Hooks de keystore ya NO pueden overrider env vars — cambia comportamiento de configuración | Si tu pipeline usa keystore + env override, verificar que vars se setean antes de `npx hardhat test`; hooks se skip si var existe en `process.env` |
| 11 | HH 3.12.0+ stack traces vacios en `-vvv+` | Solidity test failures con `-vvv` o arriba mostraban trace vacio sin info de revert reason | HH 3.12.0+ fixed — ahora muestran trace completo. Usar `--grep-exclude` para saltar tests lentos en dev. [Source](https://github.com/NomicFoundation/hardhat/pull/8472) |
