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
> - `references/hardhat-changelog.md` — load only for HH version history/compatibility questions
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Solidity Testing — CryptoDuels

> Verificado: 2026-09-08 — Hardhat **3.16.0** (latest, hardhat-slang-solx plugin 5x faster compilation, BigInt gas snapshots, hex counterexamples, resolver containment), `hardhat-node-test-runner` **3.1.0**, rocketh **0.19.9**, fast-check **4.9.0**. OZ Hardhat Upgrades **4.0.2**. OZ Contracts **5.7.0** (proxy init breaking, EIP712 ShortString). forge-std **1.16.2**. **Foundry v1.8.1**: isolate mode default, symbolic testing preview, mutation testing, dynamic test linking default, Solar LSP, massive performance gains. Echidna **v2.3.3**. Changelog completo: [references/hardhat-changelog.md](references/hardhat-changelog.md). OZ test-helpers abandonado (v0.5.16, 2024-09). Assertions → node:assert + viem.
>> **HH 3.14 Breaking**: gas snapshots ahora usan **BigInt** — `--gas-stats`/`--snapshot` calculan diffs con BigInt, no overflow en values grandes. ([PR #8488](https://github.com/NomicFoundation/hardhat/pull/8488))
>> **HH 3.14**: fuzz counterexamples calldata/sender/address ahora hex strings; setUp() stack traces fix; EDR platform-specific optionalDependencies. Ver detalle abajo.
>> **HH 3.13.0** (`--tolerance`): drift % para gas snapshots — `hardhat test --snapshot-check --tolerance 5` ([#8487](https://github.com/NomicFoundation/hardhat/pull/8487)).
>> **HH 3.13.0 Breaking**: stack traces Solidity tests → `-vvvvv`+ (antes `-vvv`) para evitar memory leak ([#8454](https://github.com/NomicFoundation/hardhat/pull/8454)).
>> **HH 3.12.0** (`--grep-exclude`): filter negativo — `hardhat test --grep-exclude "integration"` ([#8442](https://github.com/NomicFoundation/hardhat/pull/8442)).
>> **HH 3.9.1** (`--snapshot-check` → READ-ONLY): pipeline CI usa `--snapshot --write` en push main + `--snapshot-check` en PR. Ver `references/hardhat-changelog.md` para detalle.

## ⚠️ Foundry v1.8.x — Breaking Changes y Features para CryptoDuels

Foundry **v1.8.1** (2026-08-28) introduce isolate mode por defecto, symbolic testing, mutation testing, y mejoras masivas de rendimiento. **Obligatorio aplicar.**

### Breaking 1: Fuzz seed aleatorio por defecto — Tests ahora no determinísticos

Foundry v1.7.x+ (incluye 1.8.x) cambia el fuzzing a usar semilla randómica por defecto. `forge test` ya NO es deterministico sin flag explícito.

**Impacto CryptoDuels**: el `foundry.toml` tiene 10,000 fuzz runs. Sin pin de seed, cada `forge test` genera corpus diferente → resultados inconsistentes en CI (false positives/negatives en invariants).

**Fix**: agregar `seed` a `[fuzz]` en `foundry.toml` (see [config full](references/foundry-breaking.md#fuzz-seed)).

> [PR #13309](https://github.com/foundry-rs/foundry/pull/13309) — Fuzz tests use random seed by default; reproducing requires pinning.

### Breaking 2: Compilation falla con imports no resueltos

Antes continuaba silenciosamente — ahora **fail the build**. Resolver todos los imports antes de compilar. [Source](https://github.com/foundry-rs/foundry/pull/12848)

### Breaking 3: Osaka hardfork por defecto

Osaka reemplaza al hardfork previo (Foundry v1.7.x+, mantiene en 1.8.x). Cambia semántica de `block.number`, `block.timestamp` y añade precompiles. **Actualizar foundry.toml:**

```toml
# foundry.toml — required en Foundry v1.7.x
evm_version = "osaka"
fuzz {
    runs = 10000
    seed = "0xdeadbeef"  # Determinístico, Foundry v1.7.x breaking
}
```

[Source](https://github.com/foundry-rs/foundry/pull/13112)

### Breaking 4: Cheatcodes copyStorage y setArbitraryStorage marcados Unsafe

Marcados como inseguros en Foundry v1.7+. Generarán warnings pero no breakan. [Source](https://github.com/foundry-rs/foundry/pull/13882)

### Breaking 5: forge-lint nuevas reglas

| Regla | Descripción |
|-------|-------------|
| `incorrect_erc20_interface_check` | Verificaciones incorrectas de interfaces ERC20 |
| `incorrect_erc721_interface_check` | Verificaciones incorrectas de interfaces ERC721 |
| `block-timestamp` | Previene `block.timestamp` en lógica de seguridad |
| `custom_errors` | Sugiere reemplazar require con custom errors |
| `arbitrary-send-eth` | Detecta envío arbitrario de ETH ([#14943](https://github.com/foundry-rs/foundry/pull/14943)) |
| `reentrancy-eth` | Detecta reentrancy con ETH ([#14970](https://github.com/foundry-rs/foundry/pull/14970)) |
| `controlled-delegatecall` | Detecta delegatecall controlado ([#15046](https://github.com/foundry-rs/foundry/pull/15046)) |
| `missing-events-access-control` | Falta evento en access control ([#14954](https://github.com/foundry-rs/foundry/pull/14954)) |
| `missing-zero-check` | Falta zero-check ([#14460](https://github.com/foundry-rs/foundry/pull/14460)) |
| `return-bomb` | Detecta return-bomb ([#14793](https://github.com/foundry-rs/foundry/pull/14793)) |
| `non-reentrant-not-first` | Reentrancy guard no es primer modifier ([#15248](https://github.com/foundry-rs/foundry/pull/15248)) |

```bash
forge lint  # Verificar
forge lint --fix  # Auto-fix donde aplica
```

[Source](https://github.com/foundry-rs/foundry/pull/14428) — New rules: erc20/erc721 interface check, block-timestamp, custom errors.

### Patch v1.7.1 → superseded by v1.8.x

- `expectRevert`: corrige revert solo para CREATE frames; `expectEmit`: preserva reverts correctamente. [Source](https://github.com/foundry-rs/foundry/pull/14615). **Ya incluido en v1.8.x.**

### Breaking 6 (OZ 5.7.0): Proxy init mandan + EIP712 fallback removal

OZ Contracts 5.7.0 hace **mandatoria** la initialization durante construcción de proxy. Antes permitía construct sin initialize. También se removió fallback name/version para EIP712 — ambos deben caber en ShortString (≤31 bytes).

Nuevas utilities OZ 5.7.0 relevantes para testing: `RateLimiter`, `SimulateCall`, `Create3`, `ERC1967Clones`, `BlockHeader`, `SafeERC20.tryGetDecimals`. Ver [OZ 5.7.0](#openzeppelin-contracts-570-breaking-changes-para-testing) para tests completos.

> [PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906) / [PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)
### Breaking 7 (Echidna v2.3.0): Etheno/gas estimation/symExec removidos

Echidna v2.3.x remueve `etheno`, `gas estimation`, y `concolic execution (symExec)`. Echidna v2.3.3 añade nuevas features:

| New (v2.3.x) | Descripción |
|--------------|-------------|
| Foundry reproducers | Genera Foundry test para reproducir assertion failures con events |
| RPC retries | Exponential backoff para errores transient |
| console.log support | Calls al `console` interceptados y decodificados |
| Dynamic args | Bytes, string, dynamic arrays no son skipped en fuzz |

> [PR #1550](https://github.com/crytic/echidna/pull/1550) / [PR #1575](https://github.com/crytic/echidna/pull/1575)

## Testing Stack

| Component | Package | Version |
|-----------|---------|---------|
| Framework | Hardhat | **3.16.0** (slang-solx plugin 5x faster, BigInt gas snapshots, `--tolerance`, configVariable fallbacks, stack traces -vvvvv+, hex counterexamples, resolver containment) |
| Compiler (opt-in) | `hardhat-slang-solx` | New plugin — compila Solidity hasta 5x mas rapido via Slang ([PR #8597](https://github.com/NomicFoundation/hardhat/pull/8597)) |
| Toolbox (recomendado HH3) | `@nomicfoundation/hardhat-toolbox-viem` | Latest — viem + node:test, oficial Nomic |
| Toolbox (legacy HH2) | `@nomicfoundation/hardhat-toolbox` | Solo si sigues con ethers + Mocha |
| Test runner | `@nomicfoundation/hardhat-node-test-runner` **3.1.0** | node:test recomendado (nativo Node, sin deps externas); peer dep HH ≥3.8.0; `--grep-exclude` support |
| Deploy (HH3) | `hardhat-deploy` ^2.0.8 + `rocketh` **0.19.9** | ESM nativo, fixtures via `loadAndExecuteDeploymentsFromFiles` |
| Assertions chai-style | `@nomicfoundation/hardhat-viem-assertions` | Incluye `anyValue` predicate |
| Forge Std | **1.16.2** | Vm cheatcode updates (#872,#883); stdJson key syntax fix; NatSpec for StdUtils/StdAssertions — source: https://github.com/foundry-rs/forge-std/releases/tag/v1.16.2 |
| Network Helpers | `@nomicfoundation/hardhat-network-helpers` | Via toolbox |
| Upgrade Testing | `@openzeppelin/hardhat-upgrades` **4.0.2** | Solo tests locales — NO usar para deploy en Ronin; peer dep HH ≥3.6.0 |
| Coverage | Built-in (HH3 `--coverage`) | Output `coverage/html/index.html` + `coverage/lcov.info` |
| Gas Reporter | Built-in (HH3 `--gas-stats`) o `hardhat-gas-reporter` v2.3+ (HH2) | — |
| Property testing | `fast-check` **4.9.0** | latest; 4.7 features still valid (see below) |
| Mutation testing | `@stryker-mutator/core` **9.6.1** | ≥75% en Vault/GameResolver (GGA rules) |
| Language | TypeScript (strict) | 6.0.x (6.0.3 en proyecto) |

> Stack oficial: `hardhat-toolbox-viem` + `@nomicfoundation/hardhat-node-test-runner` 3.1.0 + viem. Init: `npx hardhat --init` → "TypeScript + Node Test Runner + Viem". ESM obligatorio en `hardhat.config.ts`.
>> **HH 3.15.0** (compile speed): config parsing portado a Rust → compilacion Solidity tests mas rapida ([PR #8457](https://github.com/NomicFoundation/hardhat/pull/8457)); templates default Solidity 0.8.34 + forge-std v1.16.2 ([PR #8541](https://github.com/NomicFoundation/hardhat/pull/8541)); hyphens en nombres de tipos de compiler ([PR #8578](https://github.com/NomicFoundation/hardhat/pull/8578)).
>> **HH 3.16.0** (slang-solx): nuevo plugin `hardhat-slang-solx` — compila Solidity hasta 5x mas rapido via Slang ([PR #8597](https://github.com/NomicFoundation/hardhat/pull/8597)). Opt-in, no reemplaza solc default.
>> **HH 3.12.0 Bugfix**: stack traces vacíos en Solidity test failures con `-vvv` ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)); stack traces faltantes cuando invariant falla en check inicial ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
> **forge-std v1.16.2**: SOLC_LATEST 0.8.35, `error`→`err`, new: `expectAndMockCall`, `console.table`, `currentFilePath()`. [Source](https://github.com/foundry-rs/forge-std/pull/854)
> **hardhat-viem 2.1.4**: Load `viem` via `require` instead of dynamic import. [Source](https://github.com/NomicFoundation/hardhat/releases/tag/%40nomicfoundation%2Fhardhat-viem%402.1.4)
> **rocketh v0.19.9**: Latest. ESM nativo, `rocketh/config.ts`, `deployViaProxy` declarativo. [Source](https://www.npmjs.com/package/rocketh?activeTab=versions)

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

`--grep` filtra tests por nombre. `--grep-exclude` (HH 3.12.0+) aplica exclusión DESPUÉS del include.

```bash
npx hardhat test --grep "Vault" --grep-exclude "integration"
```

> `--grep` (HH2→HH3) include/regex. `--grep-exclude` (HH 3.12.0+) negación post-include. Útil para CI: fast tests en PR, integration en push. [Source](https://github.com/NomicFoundation/hardhat/pull/8442)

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

- **`memoryLimit`**: gas limit per Solidity file compilation. Config: por compiler instance. Previne OOM con mocks extensas.
- **`fuzz.timeout`**: timeout para fuzz/invariant tests (ms). Config: `solidity.fuzz.defaultRunSettings.timeout`. Para invariant tests críticos en CI, overrider para evitar timeouts aleatorios.

  ```ts
  // hardhat.config.ts — HH3.10.0+
  solidity: { compilers: [{ version: '0.8.28' }], fuzz: { defaultRunSettings: { timeout: 3_600_000 } } }
  ```

  > [Source](https://github.com/NomicFoundation/hardhat/pull/8411)

> Deep dive: [references/solidity-fuzz-testing.md](references/solidity-fuzz-testing.md) — Solidity test structure, fuzz test examples (CoinFlip, Dice, HigherLower), fuzzer config.
> **Property-based testing avanzado** (Echidna invariants, Foundry `vm.assume`/`bound`): ver `defi-security/SKILL.md`.

## HH 3.14 Breaking: BigInt Gas Snapshots

HH 3.14.0: `--gas-stats` y `--snapshot` calculan diffs con `BigInt`. Valores se almacenan como strings (decimal), no números JS. Si un baseline tiene valor no numérico → `SNAPSHOT_READ_ERROR`. [Source](https://github.com/NomicFoundation/hardhat/pull/8488)

## Amsterdam Experimental (HH 3.10+ — Ronin no aplica)

HH 3.10+ soporte experimental Amsterdam (Ethereum L1). **No relevante para Ronin** (OP Stack `isthmus`). Ver `references/hardhat-changelog.md`.

> Verificado: 2026-09-08 — Foundry v1.8.1 (isolate mode default, symbolic testing, mutation testing, dynamic test linking default, massive performance). Latest: v1.8.1 (2026-08-28).

### Foundry v1.8.x — Nuevas Features para Testing CryptoDuels

| Feature | Config/Flag | Relevancia | Source |
|---------|-------------|------------|--------|
| **Isolate mode (default)** | `--isolate` / `--no-isolate` | Cada top-level call corre en contexto aislado — más determinista, gas snapshots cambian | [PR #15226](https://github.com/foundry-rs/foundry/pull/15226) |
| **Symbolic testing (preview)** | `forge test --symbolic` | Solver Z3 encuentra fallos que fuzzing misses — KZG, ADDMOD/MULMOD, byte-preserving | [PR #14796](https://github.com/foundry-rs/foundry/pull/14796) |
| **Mutation testing** | `forge test --mutate` | Verifica si assertions realmente catchan cambios de comportamiento | [PR #13091](https://github.com/foundry-rs/foundry/pull/13091) |
| **Assembly brutalize** | `forge test --brutalize` | Dirty high bits + scratch memory — expone asunciones de zeroed memory | [PR #13342](https://github.com/foundry-rs/foundry/pull/13342) |
| **Dynamic test linking (default)** | `--no-dynamic-test-linking` | Evita recompilación innecesaria — más rápido en dev | [PR #14718](https://github.com/foundry-rs/foundry/pull/14718) |
| **Solar LSP** | `forge lsp` | Language server embebido para Solidity en editors | [PR #16254](https://github.com/foundry-rs/foundry/pull/16254) |
| **Stateless parallel fuzz** | `workers = "auto"` (fuzz/invariant) | Stateless tests en worker threads — 3.6x más rápido invariant tests | [PR #12713](https://github.com/foundry-rs/foundry/pull/12713) |
| **check_interval** | `[invariant] check_interval = N` | Check cada N llamadas en vez de cada una — 3.6x menos runs | [PR #13133](https://github.com/foundry-rs/foundry/pull/13133) |
| **Optimization mode** | `invariant_*` retorna `int256` | Worst-case values auto-found para priorizar por severidad | [PR #13196](https://github.com/foundry-rs/foundry/pull/13196) |
| **Time-based fuzz** | `[invariant] max_time_delay` / `max_block_delay` | Descubre vulnerabilidades temporales (timeout VRF, cancel delay) | [PR #12616](https://github.com/foundry-rs/foundry/pull/12616) |
| **Reentrancy detection** | call_override invariants | ETH reentrancy detectado mejorado con call_override | [PR #13127](https://github.com/foundry-rs/foundry/pull/13127) |
| **Forge-lint security rules** | `forge lint` / `forge lint --fix` | 20+ reglas de seguridad: reentrancy, arbitrary-send, delegatecall-loop, return-bomb, etc. | [PR #14428](https://github.com/foundry-rs/foundry/pull/14428) |
| **Performance** | — | 18.4% más rápido tests, 19.1% más rápido fuzzing, 43.2% más rápido builds cached | [Benchmarks](https://www.getfoundry.sh/benchmarks) |
| **Forge fuzz CLI** | `forge fuzz`, `forge fuzz replay` | Run, replay, inspect, minimize persisted fuzz cases from CLI | [PR #14522](https://github.com/foundry-rs/foundry/pull/14522) |

CryptoDuels: `check_interval = 50` y `workers = "auto"` reducen tiempo de CI en 3.6x sin perder cobertura.
Time-based fuzz: `max_time_delay = 86400`, `max_block_delay = 7200` — útil para timeouts de duelos, cooldowns, cancel delays.
Symbolic testing: `forge test --symbolic` como complemento a fuzz para invariantes críticas del Vault.
Mutation testing: `forge test --mutate` para validar que assertions del Vault/GameResolver realmente catchan bugs.

### Best Practices Foundry v1.8.x

- **`assert_all = true`** default — evalua TODAS las `invariant_*` por run
- **Determinismo en CI**: siempre usar `seed` en `foundry.toml` — `forge test` no es deterministico sin `--fuzz-seed`
- **Immutable releases**: `foundryup --version <tag>` fijo para determinismo
- **Isolate mode**: default en 1.8.x — gas snapshots y CREATE addresses pueden cambiar vs 1.7.x. Si tests dependen de non-isolated behavior, usar `--no-isolate`
- **Dynamic test linking**: default en 1.8.x — evita recompilación innecesaria. Si hay incompatibilidades, usar `--no-dynamic-test-linking`

## OpenZeppelin Contracts 5.7.0 — Breaking Changes para Testing

> Verificado: 2026-08-11 — OZ 5.7.0 es latest (released 2026-07+). CryptoDuels usa OZ 5.6.1 → verificar compatibilidad.

### Breaking: Proxy initialization during construction

`ERC1967Proxy` / `TransparentUpgradeableProxy` ahora **mandan** initialization durante construcción. Antes permitía construct sin initialize → contracts sin init pasaban compile silently.

```typescript
// test/upgrade.test.ts — verificado después de upgrade a OZ 5.7.0
import { upgrades } from "@openzeppelin/hardhat-upgrades";

it("requires initialization during deploy", async () => {
  // OZ 5.7.0: proxy constructor calls _disableInitializers if no initialize
  await expect(
    upgrades.deployProxy(V2, [], { kind: "uups" })
  ).to.be.revertedWith("Initializable: contract is not initializing");
});
```

> [PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906) — Proxy mandan initialization during construction.

### Breaking: EIP712storage fallback name/version removed

Antes se usaba fallback name="ContractName"/version="1" si cabían en ShortString (≤31 bytes). Ahora **ambos deben caber en ShortString** o el deploy falla.

```typescript
// test/security-712.test.ts — OZ 5.7.0 + CryptoDuels
it("EIP712 domain name fits in ShortString", async () => {
  const name = await vault.read.name(); // OZ EIP712.name()
  assert.ok(name.length <= 31, `EIP712 name too long: ${name.length} chars`);
});
```

> [PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631) — EIP712storage fallback name/version both must fit in ShortString.

### New Utilities relevantes para Testing

| Utility | Propósito | Uso en CryptoDuels |
|---------|-----------|-------------------|
| `RateLimiter` | Token bucket con refill period | Test fee rate limits, deposit cooldowns |
| `SimulateCall` | Simular llamadas on-chain sin revert | Pre-validate calls before gas estimation |
| `Create3` | Deterministic deployment | Test create2/c3 addresses en fixtures |
| `ERC1967Clones` | Clones con initialization | Test upgradeable patterns without proxy |
| `BlockHeader` | Access block header fields | Test block hash/time functions |
| `SafeERC20.tryGetDecimals` | Safe decimals check | Verificar USDC decimals en tests |

## Echidna v2.3.x — Testing Invariant

> Verificado: 2026-08-11 — Echidna v2.3.3 es latest. Breaking: Etheno, gas estimation, symExec removidos (v2.3.0).

### Echidna v2.3.x Changes

| Cambio | Impacto | Alternativa |
|--------|---------|-------------|
| Etheno integration removido | No más node management automático | Usar RPC externa |
| Gas estimation removido | Echidna no estimaba gas antes de fuzz | Gas profiling por fuera |
| Concolic execution removido | Modo `symExec` removido | Fuzzing clásico — suficiente para CryptoDuels |
| **Foundry reproducers** (new) | Genera Foundry test para reproducir assertion failures | Debug invariants de vault → generar test reprodicible |
| **RPC retries** (new) | Retry con exponential backoff | On-chain fuzzing estable con RPCs Ronin |
| **console.log support** (new) | Calls al `console` interceptados y decodificados | Debugging de echidna test con logs |

> [PR #1550](https://github.com/crytic/echidna/pull/1550) — Foundry reproducers for assertion failures with events.
> [PR #1575](https://github.com/crytic/echidna/pull/1575) — RPC retries, console.log support, dynamic args.

## Foundry v1.8.x — Breaking Changes y Features

> Verificado: 2026-09-08 — Foundry v1.8.1 es latest. Breaking: isolate mode default, dynamic test linking default, forge generate removed.

### Breaking: Isolate Mode Is the Default

Forge tests ahora corren en isolate mode por defecto ([#15226](https://github.com/foundry-rs/foundry/pull/15226)). Cada top-level call corre en contexto aislado — más determinista pero gas snapshots y CREATE addresses cambian.

**CryptoDuels**: regenerar baselines de gas después de actualizar. Si tests dependen de non-isolated behavior: `forge test --no-isolate` o `isolate = false` en `[profile.default]`.

### Breaking: Dynamic Test Linking Is the Default

Evita recompilación innecesaria ([#14718](https://github.com/foundry-rs/foundry/pull/14718)). Si hay incompatibilidades: `--no-dynamic-test-linking`.

### Breaking: `forge generate` Removed

El command `forge generate` ya no existe ([#16242](https://github.com/foundry-rs/foundry/pull/16242)). Crear test files manualmente.

### Breaking Changes Foundry v1.0.0 (referencia histórica)

- **`testFail*` pattern REMOVED**: Migrar a `vm.expectRevert`. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0)
- **Solc optimizer disabled by default**: Cambia gas reports. [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.0.0)
- **`error()` → `err()`**: forge-std cheatcode renombrado (Solidity 0.8.35 reserva `error`). [Source](https://github.com/foundry-rs/forge-std/releases/tag/v1.16.1)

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

| Feature | PR | Relevancia |
|---------|----|------------|
| `preserve revert data when tracing` | [#15838](https://github.com/foundry-rs/foundry/pull/15838) | Debugging de reverts con revert data preservada en trace output |
| `minimize broken invariant corpus` | [#15854](https://github.com/foundry-rs/foundry/pull/15854) | Reduce corpus de invariant tests rotos — más rápido en CI |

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
| [references/hardhat-changelog.md](references/hardhat-changelog.md) | Changelog completo HH 3.9→3.16 (breaking, new, bugfixes, con fuentes) | Consultar version history o compatibilidad |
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
| 9 | HH 3.10.0+ EIP-712 stricter name resolution | Collectors con nombres de dominio ambiguos fallan — `TypedDataEncoder` throws | Verificar que `EIP712Domain` name match exacto entre contrato y test |
| 10 | `--grep-exclude` disponible desde HH 3.12.0 | Tests que dependen de `--grep` no filtran exclusiones si se actualiza a HH 3.12+ sin awareness | `--grep-exclude` aplica negación DESPUÉS de `--grep`; HH < 3.12 no reconoce el flag (falla con unknown option) |
| 11 | Stack traces vacíos en Solidity tests con `-vvv` (HH < 3.12.0) | Debug de revert en Solidity tests sin información útil — solo se veía "Error" sin línea del contrato | Actualizar a HH 3.12.0+ que fija stack traces para Solidity failures y invariant initial check ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)) |
| 17 | Foundry v1.8.x: fuzz seed aleatorio por defecto (`forge test` no deterministico) | CI no reproducible — corpus diferente cada run → false positives/negatives en invariants | Agregar `seed = "0xdeadbeef"` a `[fuzz]` en `foundry.toml` + `--fuzz-seed` flag si se usa CLI ([PR #13309](https://github.com/foundry-rs/foundry/pull/13309)) |
| 18 | Foundry v1.8.x: `evm_version = "cancun"` en foundry.toml | Tests que usan features de Osaka precompile fallan silenciosamente o con error confuso | Usar `evm_version = "osaka"` (default en Foundry v1.7.x+, [PR #13112](https://github.com/foundry-rs/foundry/pull/13112)) |
| 19 | Foundry v1.8.x: `copyStorage` / `setArbitraryStorage` generan warnings | Tests que hacen fork-merge de storage completo producen warnings en compile ([PR #13882](https://github.com/foundry-rs/foundry/pull/13882)) | Evaluar si se puede reemplazar con `store`/`sstore` por slot específico |
| 20 | OZ 5.7.0: proxy deploy sin `initialize()` falla silenciosamente | Contrato deployable pero _disableInitializers corre sin init → state no inicializado en runtime | Agregar `initialize()` call en deploy script o fixture; test que verifique EIP712 name ≤31 chars ([PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906), [PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)) |
| 21 | Foundry v1.8.x: `--isolate` default cambia gas snapshots y CREATE addresses | Baselines de gas anteriores a 1.8.x son inválidos — CREATE addresses difieren | Regenerar snapshots después de actualizar a 1.8.x; crear baselines con `forge test --isolate --snapshot --write` ([PR #15226](https://github.com/foundry-rs/foundry/pull/15226)) |
| 22 | Foundry v1.8.x: `forge generate` removido | Scripts CI que usan `forge generate` para scaffold fallan con "unknown command" | Crear test files manualmente o con otro workflow ([PR #16242](https://github.com/foundry-rs/foundry/pull/16242)) |
| 23 | Foundry v1.8.x: JSON output y stdout/stderr behavior changes | Scripts que parsean output de Forge/Cast pueden romperse — integer JSON serialization ahora sigue ABI type | Revisar cada command contract si se parsea output ([PR #14824](https://github.com/foundry-rs/foundry/pull/14824)) |
