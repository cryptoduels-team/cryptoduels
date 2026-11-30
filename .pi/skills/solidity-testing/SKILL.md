---
name: solidity-testing
description: >-
  Hardhat 3 testing patterns for CryptoDuels Solidity contracts: fixtures via network.create(),
  assertions with node:assert + viem, testClient block/time control, UUPS upgrade tests with
  upgradeToAndCall, Gambit mutation >=75%, fee boundary values, gas/coverage with forge, mocks,
  CI pipeline, anti-patterns.
  Triggers on test, testing, Hardhat test, coverage, gas report, upgrade test,
  mock, fixture, describe, it, expect, emits, mine, blocks, snapshot,
  CI, property-based, fuzz, .test.ts, .t.sol, test-profiles, Gambit, mutation.
trigger: "cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades"
verified: 2026-11-24
hardhat_version: "3.22.0 latest (2026-11-12) / 3.21.2 installed"
foundry_version: "1.8.3 installed + CI pin / 1.10.0 latest stable (2026-11-19); 1.9.0 también stable"
solc_version: "0.8.38 repo pin (ADR-0028) / 0.8.39 latest (2026-11-19)"
forge_std_version: "bf647bd6 = v1.16.2 (repo pin, 2026-06-30) / v1.17.0 latest (2026-09-30)"
echidna_version: "2.4.0 latest, sin config en contracts/"
medusa_version: "1.5.1"
scope: contracts
auto_invoke:
  - "escribir tests de contratos"
  - "configurar coverage/gas report"
  - "testear upgrades UUPS"
  - "crear fixtures y mocks"
  - "ejecutar hardhat test"
  - "ejecutar forge test / mutation testing"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "contracts/test/**"
    - "**/*.test.ts"
    - "**/hardhat.config.*"
  bashPattern:
    - "hardhat test"
    - "test:coverage"
    - "test:gas"
    - "forge test"
    - "mutation:vault"
    - "storage:check"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/hardhat-helpers.md` — load only when moving blocks/time with the viem `testClient`
> - `references/solidity-fuzz-testing.md` — load only when setting up fuzz/property-based tests
> - `references/test-organization.md` — load only when structuring the test suite or CI pipeline
> - `references/upgrade-testing.md` — load only when writing UUPS upgrade tests
> - `references/runner-stack.md` — load only when bootstrapping HH3 (init, runner choice, viem assertions, ESM config)
> - `references/hardhat-changelog.md` — load only for HH version history/compatibility questions
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Solidity Testing — CryptoDuels

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible*.

- **La EVM no se mockea.** Los tests de contrato corren sobre la red real de Hardhat/Foundry.
- Preferir un **fixture de despliegue real** antes que un mock de contrato. `MockERC20`/`MockVRFCoordinator` valen para lógica pura y casos imposibles de provocar; en money paths (escrow, payout, fee, tiers) se despliega el contrato real y se aserta el estado.
- Se asertan efectos observables: balances, eventos, storage público, `revertedWithCustomError`. No se asertan llamadas internas ni detalles de implementación.
- Los caminos de dinero se fijan además con invariantes (contabilidad, `inDuel`, exactitud del fee, idempotencia de VRF), no solo con casos.
- Gate: `pnpm test:hygiene` (aplica a los tests en `.ts`; los `.t.sol` de Foundry siguen sus propias reglas).

> **Verificado: 2026-11-24** — tres estados que no se mezclan:
> **instalado / CI** = Hardhat **3.21.2** (`^3.21.2` en `contracts/package.json`), `hardhat-node-test-runner` **^3.1.2**, `hardhat-viem` **^3.1.0**, rocketh **^0.26.2**, `hardhat-deploy` ^2.3.0, fast-check **^4.10.1**, `@openzeppelin/contracts` **^5.7.0**, viem **2.57.16**, TypeScript **7.0.2**;
> **última estable** = Hardhat **3.22.0** (2026-11-12, [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0)) — delta abajo;
> **no instalado** = `@openzeppelin/hardhat-upgrades`, `ethers` y chai: este repo no los usa ni en tests ni en config (verificado 2026-11-17).
> Foundry **1.8.3** instalado y pinneado en CI / **1.10.0** última estable (2026-11-19, [release](https://github.com/foundry-rs/foundry/releases); 1.9.0 también stable). solc: el repo pinnea **0.8.38** (ADR-0028); **0.8.39** (2026-11-19, [release](https://github.com/ethereum/solidity/releases)) añade un **fix de seguridad de storage corruption al copiar un struct recursivo en storage** — sin impacto hoy: el struct `Duel` del vault tiene campos planos (sin anidación); relevante si se añade un struct anidado. El repo de solc se movió `ethereum/solidity` → `argotorg/solidity`. Echidna **2.4.0** estable (no hay config de Echidna en `contracts/`); Medusa **1.5.1**. Historial de HH 3.9→3.21: [references/hardhat-changelog.md](references/hardhat-changelog.md).

## Foundry en este repo — configuración real y reparto de responsabilidades

`contracts/foundry.toml` es la fuente de verdad. El detalle de fuzzing e invariantes vive en las
skills hermanas (**`foundry-fuzz-testing`** para cheatcodes/corpus/fuzz, **`contract-invariant-testing`**
para las 4 invariantes y Medusa/Echidna); aquí solo lo que afecta a escribir y ejecutar la suite.

| Setting | Valor real | Por qué |
|---|---|---|
| `evm_version` | **`"prague"`** | ADR-0028 (`docs/adr/0028-solc-0.8.38-and-prague-evm.md`): Ronin L2 demuestra Prague (`requestsHash`, EIP-7685) en Saigon block 56.833.230. **Osaka no se fija**: no añade campo de bloque que lo pruebe, y fijar un fork por encima de la cadena produce bytecode que puede fallar en runtime. Coincide con `evmVersion: 'prague'` en `contracts/hardhat.config.ts`. |
| `solc_version` | `"0.8.38"` | ADR-0028: corrige SOL-2026-7 (bug de optimizador Yul, afecta 0.8.19–0.8.37). |
| `via_ir` + `optimizer_runs` | `true`, `200` | Paridad con el pipeline de producción; sin `via_ir` el struct `Duel` (12 campos) revienta el stack. |
| `isolate` | `true` | Default desde Foundry 1.8; gas snapshots y direcciones CREATE reproducibles. |
| `[fuzz]` | `runs = 10000`, `seed = "0x1"` | Foundry 1.7+ usa seed aleatorio: sin pin, el corpus cambia en cada ejecución y CI deja de ser reproducible. |
| `[invariant]` | `runs = 500`, `depth = 100`, `corpus_dir` | Campaign de invariantes; contenido en `contracts/foundry/invariant/`. |
| `skip` + `[profile.ffi]` | `foundry/cheats/FFITests.t.sol` fuera del perfil default | FFI ejecuta comandos externos: solo bajo `forge test --profile ffi`. |

**Versiones (tres estados, no mezclar)**: instalado y pinneado en CI = Foundry **1.8.3**
(`forge --version`; `.github/workflows/contracts-tests.yml` → `version: v1.8.3`). Última estable =
**1.10.0** (2026-11-19, [release](https://github.com/foundry-rs/foundry/releases); 1.9.0 también stable).
`forge-std` = pin `bf647bd6` (= **v1.16.2**, 2026-06-30, [tags](https://github.com/foundry-rs/forge-std/tags))
en `contracts/package.json`; v1.17.0 (2026-09-30) es el tag latest y el template de init.

### Comandos que corren en este repo

```bash
cd contracts && forge test                      # step "Run invariant tests (Foundry)" en CI
pnpm --filter contracts test:gas                # forge test --gas-report
pnpm --filter contracts test:coverage           # forge coverage --report lcov --ir-minimum
```

`--ir-minimum` no es opcional: la instrumentación de coverage revienta el stack del vault incluso con
`via_ir`. Los umbrales comentados en `foundry.toml` (líneas ≥95 %, ramas ≥90 %) son **objetivo, no
gate**: no hay step de coverage en CI y forge 1.8.3 no tiene `--fail-under`.

### Delta Foundry 1.9.0 — lo que toca esta suite

- `--debug` abre **SolDB** (nuevo debugger), no el debugger anterior.
- `Vm.Gas.gasTotalUsed` con `isolate` mide gas regular **antes** de refunds (`gasRefunded` aparte) →
  **regenerar gas snapshots** ([#17732](https://github.com/foundry-rs/foundry/pull/17732)).
- `vm.getRecordedLogs` ya no devuelve logs de calls/creations revertidas
  ([#17866](https://github.com/foundry-rs/foundry/pull/17866)).
- Compilador por defecto 0.8.28 → 0.8.38; el repo ya fija 0.8.38, sin impacto.
- Experimental, no usado aquí: `forge properties`, `forge exploit`, symbolic, `--brutalize`.

### Delta Foundry 1.10.0 — lo que toca al subir el pin de CI

**1.10.0** (2026-11-19, [release](https://github.com/foundry-rs/foundry/releases)): `evm2` sustituye a
`revm` (cambio de contabilidad de gas → **regenerar gas snapshots** al subir el pin); `setArbitraryStorage`
deja los slots fríos (el gas SLOAD/SSTORE cambia en tests que los usen); **snapshot fuzzing ON por
defecto en invariantes** (las campañas cambian); test discovery se amplía a `src|test|script`.
**Sin impacto hoy**: CI pinneado en 1.8.3. Al migrar el pin, aplicar junto con la regeneración de gas
snapshots (1.9.0) y revisar el corpus de invariantes.

### forge-std v1.17.0 — `gasStateUsed` en `Vm.Gas`

`Vm.Gas{}` con initializers explícitos exige ahora el campo `gasStateUsed`
([v1.17.0](https://github.com/foundry-rs/forge-std/releases/tag/v1.17.0)). El repo pinnea `bf647bd6`
(= **v1.16.2**, 2026-06-30, [tags](https://github.com/foundry-rs/forge-std/tags)), anterior al breaking: hoy no aplica, pero al subir el pin hay que migrar los tests que construyen el
struct a mano. Detalle por cheatcode: `foundry-fuzz-testing`.

### OZ Contracts 5.7.0 y Echidna 2.4.0 — efecto en tests

OZ **5.7.0**: `initialize()` obligatorio al construir el proxy y el nombre/versión EIP712 deben caber en
`ShortString` (≤31 bytes); `at()` → `pos()` en Checkpoints/EnumerableMap/Set
([v5.7.0](https://github.com/OpenZeppelin/openzeppelin-contracts/releases/tag/v5.7.0)). Echidna **2.4.0**
(2026-11-04) es la última: `seed` y `timeout` ya no se combinan, `--server` pasa a MCP
([release](https://github.com/crytic/echidna/releases/tag/v2.4.0)). Medusa **1.5.1** sin cambios.
OZ GHSA-9rcw-c2f9-2j55 (Low, afecta ≥5.2.0, parche en 5.4.0): el repo está en ^5.7.0, sin impacto
([advisory](https://github.com/openzeppelin/openzeppelin-contracts/security/advisories/GHSA-9rcw-c2f9-2j55)).

## Testing Stack

| Component | Package | Version |
|-----------|---------|---------|
| Framework | Hardhat | **instalado 3.21.2** (`^3.21.2`); **última 3.22.0** (2026-11-12) — delta abajo |
| Test runner | `@nomicfoundation/hardhat-node-test-runner` | **^3.1.2** — `node:test` nativo, sin deps externas |
| Cliente de test | `@nomicfoundation/hardhat-viem` | **^3.1.0** — contratos tipados desde `contracts/generated/artifacts/` |
| Deploy | `hardhat-deploy` ^2.3.0 + rocketh **^0.26.2** | ESM nativo; fixtures vía `loadAndExecuteDeploymentsFromFiles` |
| Forge Std | pin `bf647bd6` / v1.17.0 (init) | `Vm.Gas.gasStateUsed` breaking en v1.17.0, no en el pin actual |
| Network helpers | **`viem.getTestClient()`** | `testClient.mine({ blocks })`, `testClient.request({ method: 'evm_increaseTime' })`. No hay `networkHelpers` en el repo |
| Upgrade testing | **`vault.write.upgradeToAndCall`** + `pnpm --filter contracts storage:check` | `@openzeppelin/hardhat-upgrades` **no está instalado**; ver sección de upgrades |
| Coverage | `forge coverage --report lcov --ir-minimum` | Sobre `.t.sol`; config de Hardhat no instrumenta |
| Gas | `forge test --gas-report`; HH3 `--gas-stats`/`--snapshot` (BigInt) | Sin baseline commiteado en CI |
| Property testing | `fast-check` **^4.10.1** | Tests TS (`test/invariants/*.property.test.ts`) |
| Mutation testing | **Gambit** vía `scripts/mutation/cli.ts` (`gambit-config-vault.json`, `gambit-config-resolver.json`) | ≥75 % en Vault/GameResolver (GGA `rules/testing.md`). Stryker es del worker, **no** de contratos |
| Fuzzing (Solidity) | Foundry **1.8.3** instalado / 1.10.0 estable | 10k runs; config en `foundry.toml` |
| Medusa | **1.5.1** | Sin uso en este repo; ver `contract-invariant-testing` |
| Language | TypeScript strict | 7.0.2 (pin en `contracts/package.json`) |

> Init oficial si se re-bootstrapea: `pnpm dlx hardhat --init` → "TypeScript + Node Test Runner + Viem".
> ESM obligatorio en `hardhat.config.ts`. El repo **no** usa `hardhat-toolbox-viem` (arrastra ethers);
> registra los plugins sueltos (`HardhatViem`, `HardhatNodeTestRunner`, `HardhatDeploy`).

## Test Runner: node:test vs Mocha (HH3)

En HH3 el runner es un plugin más; **CryptoDuels usa `node:test` + `@nomicfoundation/hardhat-node-test-runner` + `@nomicfoundation/hardhat-viem`** (recomendación oficial Nomic, alineado con `vitest` del worker). Mocha solo si arrastras tests HH2 que no compensa migrar.

> Comparativa completa, init recomendado, ejemplos `node:test` + viem assertions y anti-patterns: [references/runner-stack.md](references/runner-stack.md)

## Test File Organization

Estructura real (verificada 2026-11-17; los nombres inventados tipo `*.fees.test.ts` no existen):

```
contracts/
├── test/                                  — Hardhat 3 + node:test + viem
│   ├── CryptoDuelsVault.test.ts           — deposit, withdraw, createDuel, resolution, cancel
│   ├── GameResolver.test.ts               — lógica de juego con seeds conocidos
│   ├── vrf-fulfillment.test.ts            — callback VRF, fee exacto, reverts
│   ├── duel-join.test.ts / duel-intents.test.ts / duel-expiration.test.ts
│   ├── fee-dust-rounding.test.ts          — redondeo del fee (pot * feeBps / 10_000)
│   ├── e2e-duel-flow.test.ts              — flujo completo de duelo
│   ├── security/                          — initialize-guards, reentrancy, self-match,
│   │                                        overflow-fees, upgrade-authorization, vrf-*-safety
│   ├── invariants/                        — *.property.test.ts (fast-check) + README
│   ├── integration/ · post-deploy/ · scripts/
│   └── helpers/                           — fixtures.ts, constants.ts, assertions.ts,
│                                            duels.ts, assignment.ts, types-shim.ts
├── foundry/                               — forge test
│   ├── invariant/                         — AccountingInvariant, FeeExactness, InDuelConsistency,
│   │                                        VRFIdempotency, Handler (call target único)
│   ├── fuzz/ · vrf/ · proxy/ · cheats/ · mocks/
├── contracts/test/                        — mocks: MockERC20, MockVRFCoordinator,
│                                            ReentrancyAttacker, CryptoDuelsVaultV2Mock
├── foundry.toml                           — perfil default + perfil ffi
└── hardhat.config.ts
```

> Deep dive: [references/test-organization.md](references/test-organization.md)

## Fixture Pattern (fixtures async, no `loadFixture`)

**Regla de este repo**: cada fixture es una función `async` exportada que llama a
`network.create()` y despliega; **no** hay `loadFixture` ni `beforeEach` con deploy (verificado
2026-11-17: cero ocurrencias de `loadFixture` o `networkHelpers` en `contracts/test/`).

> Nota: `rules/testing.md` (GGA) pide `loadFixture` como patrón de setup. En HH3 el snapshot wrapper
> equivalente es `networkHelpers.loadFixture`, que aquí **no** se usa: el coste de re-desplegar en un
> nodo EDR en memoria es aceptable y el estado queda aislado por test. Cualquier migración futura es una
> decisión de rendimiento, no un requisito.

### Composición de Fixtures (HH3 + viem + node:test)

**Patrón real de HH3** (y de este repo): cada fixture es una función `async` que llama a `network.create()` y despliega; cada `describe` es auto-contenido y pide el fixture por nombre.

```typescript
// helpers/fixtures.ts — patrón real del proyecto
import { network } from 'hardhat';
import { parseUnits } from 'viem';

// Base: deploy all contracts
export async function deployFixture() {
  const { viem } = await network.create();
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
    { account: base.operator.account, value: parseUnits('0.02', 18) } // VRF fee en RON, no USDC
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

> **Fixture completo**: ver `solidity-ronin/references/testing-patterns.md` — NO duplicar aquí.

**Anti-pattern HH3**: no reintroducir `loadFixture` de `hardhat-toolbox/network-helpers` (arrastra ethers) ni un `beforeEach` que despliegue: los fixtures de `helpers/fixtures.ts` ya son el punto de composición.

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

## Mutation testing y valores frontera del fee

**Gate GGA** (`rules/testing.md`): mutación **≥75 %** en la lógica financiera (`CryptoDuelsVault`,
`GameResolver`), en CI y no en pre-commit. El runner es **Gambit**, no Stryker (Stryker cubre el worker):

```bash
pnpm --filter contracts mutation:vault      # gambit-config-vault.json  (100 mutantes)
pnpm --filter contracts mutation:resolver   # gambit-config-resolver.json
pnpm --filter contracts mutation:fixture    # smoke: Calculator.sol, rápido en local
```

Cada comando escribe `mutation-report-*.md`; los mutantes sobreviven si ningún test de la suite se pone
rojo. Matar mutantes es trabajo de aserciones de **valor**, no de line coverage.

**Valores frontera obligatorios** (REQUIRE de GGA) — el fee se calcula una sola vez, en la resolución:
`fee = (pot * feeBps) / 10_000`, con `pot = 2 * amount`. El techo real no es 10 000:
`MAX_FEE_BPS = 1000` (10 %) y `setTier` revierte con `FeeBpsTooHigh(feeBps, MAX_FEE_BPS)`
(`contracts/contracts/CryptoDuelsVaultAdmin.sol`). Por eso la partición de `feeBps` es
**0, 1, 999, 1000 (válidos) y 1001 (revierte)**, no 9999/10000.

| Caso | Esperado |
|---|---|
| `feeBps = 0` | el ganador recibe el pot completo (`prize = pot - fee`); `if (fee > 0)` evita acreditar `accumulatedFees` a los tres receivers |
| `feeBps = 1` | fee = `(2 * amount) / 10_000`; si trunca a 0, el dust **no** se pierde: queda en el pot del ganador |
| `feeBps = 1000` | fee máximo; reparto 20 % RON / 20 % treasury / 60 % ops, con el resto (dust) para ops (`_distributeFee`) |
| `feeBps = 1001` | `setTier` revierte con `FeeBpsTooHigh` |
| `amount` mínimo | `1` unidad de USDC (10⁻⁶) y `0` (debe revertir) |
| Dust | `pot * feeBps % 10_000 != 0` → cubierto por `test/fee-dust-rounding.test.ts` |

> Reparto del fee (20 % RON / 20 % treasury / 60 % ops) y su aserción: `test/helpers/assertions.ts`.
> Los invariantes de contabilidad y exactitud del fee viven en `contract-invariant-testing`, no aquí.

## Test Filtering (HH 3.12.0+)

`--grep` filtra tests por nombre. `--grep-exclude` (HH 3.12.0+) aplica exclusión DESPUÉS del include.

```bash
pnpm --filter contracts exec hardhat test --grep "Vault" --grep-exclude "integration"
```

> `--grep` (HH2→HH3) include/regex. `--grep-exclude` (HH 3.12.0+) negación post-include. Útil para CI: fast tests en PR, integration en push. [Source](https://github.com/NomicFoundation/hardhat/pull/8442)

## Network Helpers → `testClient` de viem

> Deep dive: [references/hardhat-helpers.md](references/hardhat-helpers.md)

HH3 expone `networkHelpers` dentro de `network.create()`, pero **este repo no lo usa**: el manejo de
bloques y tiempo va por el `TestClient` de viem, que es el mismo objeto que devuelven los fixtures.

```typescript
const { viem } = await network.create();
const testClient = await viem.getTestClient();

await testClient.mine({ blocks: 301 });                                  // CANCEL_DELAY / reveal window
await testClient.request({ method: 'evm_increaseTime', params: [toHex(65n)] });
await testClient.mine({ blocks: 1 });                                    // materializar el avance
```

Reglas que ya mordieron (ver `test/duel-expiration.test.ts`):

- **Cada `write` mina su propio bloque.** Para que una tx caiga en el bloque `deadline - 1`, se mina a
  `deadline - 2` y se deja que la tx mine el siguiente. Contar un bloque de más rompe el test.
- `evm_increaseTime` **no** mina: hace falta `mine({ blocks: 1 })` después.
- `mine({ blocks })` recibe `number`, no BigInt: `Number(revealAt - BigInt(blockNumber))`.
- No hay atajo de `setBalance`/`impersonate` fuera del `TestClient`: para fondear al operator se usa
  `testClient.setBalance`/`testClient.impersonateAccount` o se despliega con `viem.deployContract`.

## Testing Upgrades UUPS

> Deep dive: [references/upgrade-testing.md](references/upgrade-testing.md)

`@openzeppelin/hardhat-upgrades` **no está instalado** en `contracts/` y `ethers` tampoco: el patrón de
este repo es desplegar una implementación V2 de prueba y llamar a `upgradeToAndCall` desde viem, más el
gate de storage layout en CI (`pnpm --filter contracts storage:check`, step "Storage layout drift gate").

```typescript
// test/security/upgrade-authorization.test.ts — patrón real
const { vault, vrfCoordinator, owner, viem } = await deployFixture();
const v2Impl = await viem.deployContract('CryptoDuelsVaultV2Mock', [vrfCoordinator.address]);

await vault.write.upgradeToAndCall([v2Impl.address, '0x'], { account: owner.account });

const v2 = await viem.getContractAt('CryptoDuelsVaultV2Mock', vault.address);
assert.equal(await v2.read.versionV2(), 2n);
```

Qué cubre la suite de upgrade (no reinventar):

| Caso | Archivo |
|---|---|
| Admin puede upgragear; operator/outsider revierten con `AccessControlUnauthorizedAccount` | `test/security/upgrade-authorization.test.ts` |
| Timelock de upgrade | `test/security/upgrade-timelock.test.ts` |
| Cambio de coordinador VRF por upgrade conserva storage | `test/VaultUpgradeVrfCoordinator.test.ts` |
| `initialize()` no se puede llamar dos veces / `_disableInitializers` en la impl | `test/security/initialize-guards.test.ts`, `test/safe-initialization.test.ts` |
| Layout de storage | `pnpm --filter contracts storage:check` (CI, bloqueante) |

**Ronin**: el upgrade real en mainnet se ejecuta como tx `upgradeToAndCall` firmada por el owner
(Safe multisig) vía `hardhat-deploy`; `@openzeppelin/hardhat-upgrades` no aplica en Ronin. Ver
`uups-proxy-patterns` y `gnosis-safe-multisig`.

## Mock Patterns

| Mock | Propósito | Ubicación |
|------|-----------|-----------|
| `MockERC20` | USDC con `mint()` público (6 decimales) | `contracts/contracts/test/MockERC20.sol` |
| `MockVRFCoordinator` | `requestRandomSeed` + `fulfillRandomSeed` | `contracts/contracts/test/MockVRFCoordinator.sol` |
| `ReentrancyAttacker` | Re-entra en `withdraw` / `cancelDuel` | `contracts/contracts/test/ReentrancyAttacker.sol` |
| `CryptoDuelsVaultV2Mock` | Implementación V2 para tests de upgrade (`versionV2()`) | `contracts/contracts/test/CryptoDuelsVaultV2Mock.sol` |
| `MockUSDC` / `MockGameResolver` | Versiones Solidity para `foundry/` | `contracts/foundry/mocks/` |

> **Código de mocks**: Ver `solidity-ronin/references/testing-patterns.md` para MockERC20 y MockVRFCoordinator completos.

### ReentrancyAttacker Pattern

Ver implementación completa en `contracts/contracts/test/ReentrancyAttacker.sol`. Test con HH3 + viem + node:assert (el attacker recibe vault **y** usdc):

```typescript
it('withdraw is protected against reentrancy', async () => {
  const { vault, usdc } = await deployFixture();
  const { viem } = await network.create();
  const attacker = await viem.deployContract('ReentrancyAttacker', [vault.address, usdc.address]);

  await assert.rejects(
    attacker.write.attack([parseUnits('5', 6)]),
    (e: unknown) => {
      assert.ok((e as Error).message.includes('ReentrancyGuardReentrantCall'));
      return true;
    }
  );
});
```

## Material de referencia

El contenido de profundidad de este documento vive en [`references/security-checklist-test-cases.md`](references/security-checklist-test-cases.md): Security Checklist → Test Cases, Coverage & Gas Reporting, CI Integration para Tests, Hardhat 3: Solidity Tests & Fuzz Nativo, OpenZeppelin Contracts 5.7.0 — Breaking Changes para Testing, Echidna 2.4.0 — Testing Invariant, fast-check 4.x: Highlights para CryptoDuels, Slither 0.11.x — Notas de Version. Los anti-patrones, el mapa de referencias y los gotchas viven en [`references/anti-patterns-and-gotchas.md`](references/anti-patterns-and-gotchas.md).

---

## Hardhat 3.18.0 — Solidity test profiles

HH 3.18.0 añadió **test profiles**: los settings de test pueden variar por entorno (local vs CI) sin
duplicar la config. [PR #8590](https://github.com/NomicFoundation/hardhat/pull/8590).

**Este repo no los usa**: `contracts/hardhat.config.ts` declara un único bloque
`solidity: { version: '0.8.38', settings: { optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: 'prague' } }`
y `foundry.toml` un único `[profile.default]`. No hay perfil `ci`, y el CI no pasa `--profile`: corre los
mismos settings que local. Motivo: la paridad de bytecode entre local, CI y producción es un requisito
(ADR-0028), no una optimización de tiempo de build.

Si algún día se adoptan: los settings de test cambian, el compiler de producción no.

## Hardhat 3.18.0 → 3.19.0 — Breaking: Pre-Byzantium Hardforks Removidos

Se removieron los hardforks `chainstart`, `homestead`, `dao`, `tangerineWhistle`, `spuriousDragon` de los valores aceptados de `hardfork`/`hardforkHistory` porque EDR no puede ejecutarlos.

**CryptoDuels**: no afecta. Ronin es OP Stack (post-Byzantium, hardfork `isthmus`). Cualquier red custom en `hardhat.config.ts` que referencie un hardfork pre-Byzantium debe migrar a `byzantium` o posterior.

> [PR #8574](https://github.com/NomicFoundation/hardhat/pull/8574) — Remove pre-Byzantium hardforks



## Hardhat 3.19.0 — Amsterdam Experimental (superseded)

Soporte experimental para hardfork Amsterdam (EIP-7976..8037). **Ronin NO está en Amsterdam** — no afecta tests. Si se activa Amsterdam en test config, gas snapshots cambiaran (EIP-8037). Para CI: usar `CI=true` profile (gas reporting disabled).

> [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.19.0)

> Guia: [Hardhat Amsterdam Support](https://hardhat.org/docs/reference/amsterdam-support)
> [HH 3.19.0 Release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.19.0)
## Hardhat 3.20.0 — Breaking Changes y Nuevas Features (2026-10-15)

> **BREAKING**: `lastCallGas`/ `snapshotGasLastCall` renamed → `lastFrameGas`/`snapshotGasLastFrame`.
> **EDR v0.23.0**, **hardhat-utils@5.0.0** removes deprecated functions.
> **Config vars with $** no longer altered — fixes HD account passphrase issues.

### Breaking 10: Gas cheatcodes renamed lastCallGas → lastFrameGas

HH 3.20.0 renombra los cheatcodes de gas tracking:

| HH 3.19.0 | HH 3.20.0 | Propósito |
|-----------|-----------|-----------|
| `lastCallGas()` | `lastFrameGas()` | Gas de la frame actual (CREATE/CREATE2 o call) |
| `snapshotGasLastCall()` | `snapshotGasLastFrame()` | Snapshot del gas antes de la operation |

**Impacto CryptoDuels**: si los tests o mocks usan `lastCallGas` o `snapshotGasLastCall`, deben migrar a los nuevos nombres. Para CryptoDuels, los gas snapshots en HH3 usan `--gas-stats` / `--snapshot` (BigInt), no los cheatcodes — **no debería afectar tests actuales**. Pero verificar mocks de gas que usen el cheatcode.

> [PR #8710](https://github.com/NomicFoundation/hardhat/pull/8710) — lastFrameGas/snapshotGasLastFrame cheatcodes

### Breaking 11: hardhat-utils@5.0.0 — funciones removidas

HH 3.20.0 remueve `readJsonFileAsStream`, `writeJsonFileAsStream`, `getFileTrueCase` del paquete `@nomicfoundation/hardhat-utils`.

**Impacto CryptoDuels**: no se usan directamente en tests. Si algún script de deploy o fixture los usa, migrar a fs.readFileSync/writeSync o viem utilities.

> [PR #8693](https://github.com/NomicFoundation/hardhat/pull/8693)

### Breaking 12: Config vars con $ ya no se alteran

HH 3.20.0 fix: config values containing $, $&, $`` or '$' no longer altered when resolved. Esto corrige problemas con HD account passphrases que contenían $.

**Impacto CryptoDuels**: si las passphrases de las cuentas HD en `hardhat.config.ts` contenían $, ahora se resuelven correctamente. Tests que dependían del behavior anterior pueden necesitar ajuste.

> [PR #8705](https://github.com/NomicFoundation/hardhat/pull/8705)

### Breaking 13: Solc downloader race condition fix

HH 3.20.0 fija race condition en solc downloader que causaba `spawn ... EACCES` en Windows.

**Impacto CryptoDuels**: en Windows, `pnpm exec hardhat compile` ya no falla intermitentemente por permisos de descarga de solc.

> [PR #8572](https://github.com/NomicFoundation/hardhat/pull/8572)

### New 1: lastFrameGas / snapshotGasLastFrame

HH 3.20.0 introduce tracking de gas por CREATE/CREATE2 operations (`lastFrameGas()`, `snapshotGasLastFrame()`). HH 3.21.0+: forge-std v1.17.0 init templates usan cheatcodes named.

**CryptoDuels**: no se usa actualmente. Tests de gas para `createDuel` (CREATE2) obtendrían métricas más precisas.

### EDR v0.23.0 → v0.25.0 (HH 3.20.0 → 3.21.2)

HH 3.20.0 actualiza EDR a v0.23.0; HH 3.21.2 a v0.25.0. Mejoras internas de performance. No hay breaking changes declarados en la línea EDR.

> [HH 3.20.0 Release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0)

## Hardhat 3.22.0 — última estable (2026-11-12)

[Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0)

- **EDR v0.25.1**.
- **Cheatcodes nuevos `rollSlot(uint64)` y `getSlotNumber()`** (EIP-7843, `block.slotnum`), para tests
  Solidity. **Revierten en EVM versiones anteriores a Amsterdam** → **no usables en este repo**, que
  compila con `prague` (`foundry.toml`, `hardhat.config.ts`, ADR-0028). No introducirlos en `.t.sol`.
- **Fix**: `block.slotnum` devolvía 0 en tests Solidity forkeados.
- **Fix**: los tests Solidity ya no saltan al hardfork por defecto tras `vm.createSelectFork` /
  `vm.selectFork` / `vm.rollFork`; conservan el hardfork configurado o el `evm_version` inline.
- **Fix**: `--snapshot-check` fallaba con **HHE803** cuando `.gas-snapshot` tiene line endings CRLF
  (checkouts Windows) — relevante en este repo.
- **Error**: `--coverage --no-compile` ahora falla; si algún script local lo usaba, regenerar antes.
- Amsterdam experimental: EIP-8038 (state-access gas repricing), EIP-8037 en `debug_trace*`.

### 3.21.x — lo que corre hoy el repo

```bash
cd contracts && pnpm test                  # hardhat test (node:test, viem)
pnpm exec turbo run test --filter=./contracts   # como en CI: build de @cryptoduels/shared antes
```

- **3.21.2**: EDR v0.25.0, gas accounting de tests con `isolate` (`Vm.Gas.gasTotalUsed`), forge-std
  v1.17.0 en init templates, `hardhat-slang 0.1.0-alpha.1`. [release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.2)
- **3.21.1**: bugfix ([#8753](https://github.com/NomicFoundation/hardhat/pull/8753)).
- **3.21.0**: base de 3.21.2 ([#8732](https://github.com/NomicFoundation/hardhat/pull/8732)).

**Al subir a 3.22.0**: no hay breaking declarado para este repo; el único cambio de comportamiento es el
hardfork tras `vm.*Fork`, que ya se comportaba como se espera al no usar forks en tests Solidity.
