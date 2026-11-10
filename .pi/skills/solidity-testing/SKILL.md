---
name: solidity-testing
description: >-
  Hardhat testing patterns for CryptoDuels Solidity contracts: loadFixture, assertions,
  network helpers (time, mine, snapshots), UUPS upgrade testing, coverage, gas reporting,
  mock patterns, security test mapping, CI pipeline, property-based/fuzz testing, anti-patterns.
  Triggers on test, testing, Hardhat test, loadFixture, coverage, gas report, upgrade test,
  mock, fixture, describe, it, expect, revertedWithCustomError, emit, mine, time, snapshot,
  CI, property-based, fuzz, .test.ts, .t.sol, hardhat-network-helpers, test-profiles,
  changeTokenBalance.
trigger: "cuando escribas tests de Hardhat, coverage, gas reports, o tests de upgrades"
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
    - "hardhat coverage"
    - "hardhat gas"
    - "forge test"
    - "forge snapshot"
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

## Norma vinculante (anti-slop)

La norma del repo es `docs/testing/TESTING-GUIDELINES.md` (reglas T1-T12) y la operativa es `.pi/skills/writing-tests/SKILL.md`; esta skill no las contradice. Principio: *ejercitar el nivel más alto que puede observar el comportamiento, con la mínima cantidad de mocks posible*.

- **La EVM no se mockea.** Los tests de contrato corren sobre la red real de Hardhat/Foundry.
- Preferir un **fixture de despliegue real** antes que un mock de contrato. `MockERC20`/`MockVRFCoordinator` valen para lógica pura y casos imposibles de provocar; en money paths (escrow, payout, fee, tiers) se despliega el contrato real y se aserta el estado.
- Se asertan efectos observables: balances, eventos, storage público, `revertedWithCustomError`. No se asertan llamadas internas ni detalles de implementación.
- Los caminos de dinero se fijan además con invariantes (contabilidad, `inDuel`, exactitud del fee, idempotencia de VRF), no solo con casos.
- Gate: `pnpm test:hygiene` (aplica a los tests en `.ts`; los `.t.sol` de Foundry siguen sus propias reglas).

> Verificado: 2026-11-10 — Hardhat **3.21.2** es la última release (2026-11-08+). **Proyecto instala 3.17.0** (`^3.17.0` en contracts/package.json). `hardhat-node-test-runner` **3.1.1**, rocketh **0.21.0** (Node 22+), fast-check **4.10.2**. OZ Hardhat Upgrades **4.1.0**. OZ Contracts **5.7.0** (proxy init breaking, EIP712 ShortString). **forge-std v1.17.0**: `Vm.Gas.gasStateUsed` BREAKING (initializers explicitos requieren change). **Foundry v1.9.0** (2026-11-02): SolDB, `gasTotalUsed` isolate, `forge exploit/properties`, forge-std init templates. Echidna **v2.3.3**. Medusa **v1.5.1**. Stryker **10.0.0**. Changelog completo: [references/hardhat-changelog.md](references/hardhat-changelog.md). OZ test-helpers abandonado (v0.5.16, 2024-09). Assertions → node:assert + viem.
>> **HH 3.18.0**: Solidity test profiles — test settings varían por entorno (local vs CI); remoción de hardforks pre-Byzantium (chainstart, homestead, dao, tangerineWhistle, spuriousDragon) de valores aceptados de `hardfork`/`hardforkHistory` porque EDR no puede ejecutarlos; EDR v0.22.0 (mejor performance de claves secp256k1); `hardhat-mocha` template ahora con mocha@12. PRs: [#8590](https://github.com/NomicFoundation/hardhat/pull/8590), [#8574](https://github.com/NomicFoundation/hardhat/pull/8574), [#8635](https://github.com/NomicFoundation/hardhat/pull/8635), [#8595](https://github.com/NomicFoundation/hardhat/pull/8595).
>> **HH 3.14 Breaking**: gas snapshots usan **BigInt** ([#8488](https://github.com/NomicFoundation/hardhat/pull/8488)); counterexamples hex strings ([#8500](https://github.com/NomicFoundation/hardhat/pull/8500)); setUp() stack traces fix ([#8540](https://github.com/NomicFoundation/hardhat/pull/8540)); resolver containment ([#8514](https://github.com/NomicFoundation/hardhat/pull/8514)).
>> **HH 3.13.0**: `--tolerance` drift % ([#8487](https://github.com/NomicFoundation/hardhat/pull/8487)); stack traces → `-vvvvv`+ ([#8454](https://github.com/NomicFoundation/hardhat/pull/8454)).
>> **HH 3.12.0**: `--grep-exclude` ([#8442](https://github.com/NomicFoundation/hardhat/pull/8442)); stack traces fix ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
>> **HH 3.9.1**: `--snapshot-check` → READ-ONLY. Ver `references/hardhat-changelog.md`.

## ⚠️ Foundry v1.7.x — Breaking Changes Críticos para CryptoDuels

Foundry **v1.7.x** (2026-05-08+) introduce cambios que ROMPEN tests no determinísticos. **Obligatorio aplicar.**

### Breaking 1: Fuzz seed aleatorio por defecto — Tests ahora no determinísticos

Foundry v1.7.x cambia el fuzzing a usar semilla randómica por defecto. `forge test` ya NO es deterministico sin flag explícito.

**Impacto CryptoDuels**: el `foundry.toml` tiene 10,000 fuzz runs. Sin pin de seed, cada `forge test` genera corpus diferente → resultados inconsistentes en CI (false positives/negatives en invariants).

**Fix**: agregar `seed` a `[fuzz]` en `foundry.toml` (see [config full](references/foundry-breaking.md#fuzz-seed)).

> [PR #13309](https://github.com/foundry-rs/foundry/pull/13309) — Fuzz tests use random seed by default; reproducing requires pinning.

### Breaking 2: Compilation falla con imports no resueltos

Antes continuaba silenciosamente — ahora **fail the build**. Resolver todos los imports antes de compilar. [Source](https://github.com/foundry-rs/foundry/pull/12848)

### Breaking 3: Osaka hardfork por defecto

Osaka reemplaza al hardfork previo. Cambia semántica de `block.number`, `block.timestamp` y añade precompiles. **Actualizar foundry.toml:**

```toml
# foundry.toml — required en Foundry v1.8.x
evm_version = "osaka"
[fuzz]
runs = 10000
seed = "0xdeadbeef"  # Determinístico, Foundry v1.7.x breaking
[lint]
severity = ["high", "medium", "low"]  # v1.8.0: all severities by default
```

[Source](https://github.com/foundry-rs/foundry/pull/13112)

### Breaking 4: Cheatcodes copyStorage y setArbitraryStorage marcados Unsafe

Marcados como inseguros en Foundry v1.7+. Generarán warnings pero no breakan. [Source](https://github.com/foundry-rs/foundry/pull/13882)

### Breaking 5: forge-lint nuevas reglas

Reglas: `incorrect_erc20_interface_check`, `incorrect_erc721_interface_check`, `block-timestamp`, `custom_errors`. v1.8.0: incluye todas las severidades por defecto — restaurar filtro con `[lint] severity = ["high", "medium", "low"]`. [Source](https://github.com/foundry-rs/foundry/pull/14428), [#15331](https://github.com/foundry-rs/foundry/pull/15331)

### Patch v1.7.1 — Regresiones

- `expectRevert`: corrige revert solo para CREATE frames (antes rebotaba en call frames)
- `expectEmit`: ahora preserva reverts correctamente

[Source](https://github.com/foundry-rs/foundry/pull/14615)

## ⚠️ Foundry v1.8.x — Breaking Changes y Features para CryptoDuels

Foundry **v1.8.0** (2026-08+) introduce breaking changes significativos y features nuevas. **Obligatorio aplicar.**

### Breaking 8: `--isolate` ahora es DEFAULT

Cada top-level call corre en contexto EVM/tx separado. Cambia gas snapshots, traces, y direcciones CREATE.

**Impacto CryptoDuels**: gas snapshots de `forge snapshot` serán diferentes a v1.7.x (cada call aislado = más overhead). Tests que dependen de estado compartido entre calls (raro pero posible en invariant helpers) fallarán.

**Fix**: si algún test depende de estado compartido, agregar `--no-isolate` o `isolate = false` en `foundry.toml`. Para la mayoría de tests, el default aislado es más correcto.

> [PR #15226](https://github.com/foundry-rs/foundry/pull/15226)

### Breaking 9: `forge lint` incluye TODAS las severidades por defecto

Antes solo mostraba high/medium/low. Ahora incluye Info, Gas, CodeSize.

**Impacto CryptoDuels**: `forge lint` producirá mucho más output ruidoso. Restaurar filtro en `foundry.toml`:

```toml
[lint]
severity = ["high", "medium", "low"]
```

> [PR #15331](https://github.com/foundry-rs/foundry/pull/15331)

### Deprecation: `forge generate` REMOVIDO

Ya no existe `forge generate`. Usar `forge fuzz` para corpus management.

> [PR #16242](https://github.com/foundry-rs/foundry/pull/16242)

### Deprecation: paquetes npm `@foundry-rs/*` sin versiones nuevas

Usar `foundryup` o GitHub releases directamente.

> [PR #14811](https://github.com/foundry-rs/foundry/pull/14811)

### Deprecation: bash `foundryup` → Rust foundryup default

> [PR #15498](https://github.com/foundry-rs/foundry/pull/15498)

### New: Symbolic Testing nativo

`forge test --symbolic` ejecuta symbolic execution con Z3 local (opt-in preview). Exporta counterexamples como regression tests con `--emit-regression`.

**CryptoDuels**: útil para validar exhaustivamente que `GameResolver.resolve()` cubre todos los paths sin fallos. Complementa fuzz testing.

> [PR #14796](https://github.com/foundry-rs/foundry/pull/14796)

### New: Mutation Testing nativo (`forge test --mutate`)

Alternativa/complemento a Stryker sin config externa. Genera mutaciones del bytecode y verifica que tests las matan.

**CryptoDuels**: complementa Stryker (`@stryker-mutator/core` 10.0.0) que ya usamos para Vault/GameResolver. `forge test --mutate` es más rápido pero menos configurable. Usar ambos: `forge test --mutate` para quick feedback, Stryker para detailed report. HH 3.17.0 cambia el `gasEstimationMode` default a `"noInternalOutOfGas"` — previene resultados engañosos cuando llamadas internas se quedan sin gas. Config: `gasEstimationMode` en network config.

> [PR #13091](https://github.com/foundry-rs/foundry/pull/13091)

### New: Assembly Robustness (`forge test --brutalize`)

Ensucia high bits, scratch memory, free-memory pointer para detectar code que depende de estado EVM no garantizado.

**CryptoDuels**: ejecutar una vez contra contratos con assembly inline (si aplica) para detectar fragilidad.

> [PR #13342](https://github.com/foundry-rs/foundry/pull/13342)

### New: `forge fuzz` CLI

Gestión de fuzz cases persistidos: `forge fuzz run`, `forge fuzz replay`, `forge fuzz inspect`, `forge fuzz minimize`.

**CryptoDuels**: guardar corpus de invariant tests y minimizar inputs para debug rápido de failures en CI.

> [PR #14522](https://github.com/foundry-rs/foundry/pull/14522)

### New: Fuzzer mejorado (~18-19% más rápido)

Corpus seeding desde calls observados, constant folding, edge coverage sin colisiones, campaign sharding.

**CryptoDuels**: con 10k fuzz runs, ahorro de ~1.8-1.9k runs equivalentes de tiempo. CI más rápido sin perder cobertura.

> [PR #15220](https://github.com/foundry-rs/foundry/pull/15220)

### Patch v1.8.5 — envOr revert + cast decode-tx --json + cast interface

**Foundry v1.8.5** (2026-10-05) introduces:
- **`envOr` revert on malformed values** — ANTES fallaba a fallback value, AHORA reverte. **Impacto CryptoDuels**: setups de test que lean env vars (`FOUNDRY_*`) con valores malformados ahora CRASH en vez de silenciosamente usar fallback. Si algun test depende de `FOUNDRY_ETH_BEARER` u otras vars que NO esten configuradas en CI, ahora `forge test` fallara.
  > [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5)
- **`cast decode-tx --json`** — output JSON estructurado en vez de texto plano. Mejora parsing en scripts de test/post-processing.
  > [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5)
- **`cast interface` emite ABI de implementacion** en proxies verificados — permite generar interfaces para implementación de proxies Transparent/UUPS directamente desde address verificado.
  > [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5)

> [v1.8.5 Release](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5)

### Patch v1.8.3 — Security fix + Glamsterdam + bugfixes

**v1.8.2 fue skipped** (no publicado) por RUSTSEC-2026-0285 en `rustls`. Las binaries parcheadas se distribuyen como v1.8.3.

Novedades v1.8.3:
- **Glamsterdam hardfork** soporte extendido (T13 support via Tempo)
- **nested broadcast nonce fix** bajo isolation: nonces de sender avanzan correctamente cuando nested broadcast call no se ejecuta como tx separado
- **dynamic test linking fix**: malformed Solidity para constructor expressions con parentesis `(new Target){value: 1 ether}()` y calls sin options
- **`forge reinit`** subcommand: force-restore Git submodules a revisiones grabadas
- **runtime `--hardfork` override** para Forge y Chisel
- **Cast `safe` y `token` commands** añadidos
- **Gas snapshot compatibility** — updated execution gas accounting, `startSnapshotGas`/`stopSnapshotGas` preserve post-refund measurements
- **Invariant corpus preservation** fix (#16837)
- **Symbolic follow-up** improvement with branch-frontier artifacts (#16614, #16823)

> [v1.8.3 Release](https://github.com/foundry-rs/foundry/releases/tag/v1.8.3)
> [PR #16853](https://github.com/foundry-rs/foundry/pull/16853) — nested broadcast nonce
> [PR #16854](https://github.com/foundry-rs/foundry/pull/16854) — dynamic test linking
> [PR #16508](https://github.com/foundry-rs/foundry/pull/16508) — `forge reinit`

### Patch v1.8.1 — Regression fixes (historical, superseded by v1.8.3)

> **SUPERSeded by v1.8.3**. Kept for reference only.

- `expectRevert`: corrige revert solo para CREATE frames (antes rebotaba en call frames)
- `expectEmit`: ahora preserva reverts correctamente

> [PR #14615](https://github.com/foundry-rs/foundry/pull/14615)

### forge-std v1.17.0 — Breaking: `gasStateUsed` initializer explicito

forge-std v1.17.0 (2026-09-30) hace **BREAKING** el uso de `Vm.Gas{}` con initializers explicitos.

> **Repo pin**: bf647bd6 (pre-v1.17.0). El SHA actual del repo es ANTERIOR a v1.17.0 — la version de forge-std en el repo NO tiene este breaking. Pero si en el futuro se actualiza el pin a bf647bd6+ o a v1.17.0+:

- `Vm.Gas` ahora requiere el campo `gasStateUsed` de forma explicita si se usan initializers
- Tests que crean `Vm.Gas` con initializers explicitos deben migrar a la nueva interfaz
- Se añadio `StdSecp256k1` (nueva biblioteca de criptografia)
- `StdStorage` mas fiable con deteccion de storage collisions
- Chains son config-only (no se pueden modificar en runtime)

> [forge-std v1.17.0](https://github.com/foundry-rs/forge-std/releases/tag/v1.17.0)

### Breaking 6 (OZ 5.7.0): Proxy init mandan + EIP712 fallback removal

OZ Contracts 5.7.0 hace **mandatoria** la initialization durante construcción de proxy. Antes permitía construct sin initialize. También se removió fallback name/version para EIP712 — ambos deben caber en ShortString (≤31 bytes).

**Deprecation**: `at()` en Checkpoints/DoubleEndedQueue/EnumerableMap/EnumerableSet → `pos()` ([#6494](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6494)).

Nuevas utilities OZ 5.7.0 relevantes para testing: `RateLimiter`, `SimulateCall`, `Create3`, `ERC1967Clones`, `BlockHeader`, `SafeERC20.tryGetDecimals`. Ver [OZ 5.7.0](#openzeppelin-contracts-570-breaking-changes-para-testing) para tests completos.

> [PR #5906](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/5906) / [PR #6631](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6631)
### Breaking 7 (Echidna v2.3.0): Etheno/gas estimation/symExec removidos

Ver sección completa [Echidna v2.3.x](#echidna-v23x--testing-invariant) más abajo. Resumen: etheno, gas estimation, symExec removidos. Foundry reproducers, RPC retries, console.log, dynamic args añadidos. [PR #1550](https://github.com/crytic/echidna/pull/1550) / [PR #1575](https://github.com/crytic/echidna/pull/1575)

## Testing Stack

| Component | Package | Version |
|-----------|---------|---------|
| Framework | Hardhat | **3.21.2** última release (2026-11-08+: EDR v0.25.0, gas accounting changes `Vm.Gas.gasTotalUsed` for isolate, forge-std v1.17.0 in init templates). Proyecto instala **3.17.0** (gasEstimationMode default "noInternalOutOfGas", EDR v0.20.0, crypto deps @noble v2/v3; BigInt gas snapshots, hex counterexamples, resolver containment) |
| Toolbox (recomendado HH3) | `@nomicfoundation/hardhat-toolbox-viem` | Latest — viem + node:test, oficial Nomic |
| Toolbox (legacy HH2) | `@nomicfoundation/hardhat-toolbox` | Solo si sigues con ethers + Mocha |
| Test runner | `@nomicfoundation/hardhat-node-test-runner` **3.1.1** | node:test recomendado (nativo Node, sin deps externas); peer dep HH ≥3.8.0; `--grep-exclude` support |
| Deploy (HH3) | `hardhat-deploy` ^2.0.26 + `rocketh` **0.21.0** | ESM nativo, fixtures via `loadAndExecuteDeploymentsFromFiles`. ⚠️ rocketh 0.21.0 requiere **Node 22+** |
| Assertions chai-style | `@nomicfoundation/hardhat-viem-assertions` **3.1.3** | Incluye `anyValue` predicate |
| Forge Std | **v1.17.0** (init templates; repo pin bf647bd6 pre-v1.17.0) | **BREAKING**: `Vm.Gas.gasStateUsed` changed (initializers explicitos). gasTotalUsed for isolate. Native named cheatcodes (no raw selector). StdSecp256k1 nuevo. Chains config-only. |
| Network Helpers | `@nomicfoundation/hardhat-network-helpers` | Via toolbox |
| Upgrade Testing | `@openzeppelin/hardhat-upgrades` **4.1.0** | Solo tests locales — NO usar para deploy en Ronin; peer dep HH ≥3.6.0 |
| Coverage | Built-in (HH3 `--coverage`) | Output `coverage/html/index.html` + `coverage/lcov.info` |
| Gas Reporter | Built-in (HH3 `--gas-stats`) o `hardhat-gas-reporter` v2.3+ (HH2) | — |
| Property testing | `fast-check` **4.10.2** | latest; 4.7 features still valid (see below) |
| Mutation testing | `@stryker-mutator/core` **10.0.0** + Foundry `--mutate` (v1.8.0) | ≥75% en Vault/GameResolver (GGA rules); Foundry `--mutate` para quick feedback. Stryker 10.x: @inquirer/prompts v8, commander v14, execa v9 |
| Fuzzing (Solidity) | Foundry `forge test` **v1.9.0** | 10k runs default; symbolic (`--symbolic`), mutation (`--mutate`), brutalize (`--brutalize`), flamegraph. v1.9.0: SolDB (debugger → SolDB), `gasTotalUsed` isolate (regular gas before refunds), `forge exploit/properties`, fork reuse 26x faster, invariant shrinking 35x faster, transient storage cheatcodes (`vm.storeTransient`/`loadTransient`), `fork_prefetch`, `forge coverage --report gaps`, gas reporting ya no incluye refunds. v1.8.3: Glamsterdam, nested broadcast nonce fix, `forge reinit`, gas snapshot compatibility fix. r1.8.2 no publicado por RUSTSEC-2026-0285. |
| Medusa | **v1.5.1** | Cheatcodes `assertEq`/`assertGte` (paridad forge-std); [Source](https://github.com/crytic/medusa/pull/806) |
| Language | TypeScript (strict) | 6.0.x (6.0.3 en proyecto) |

> Stack oficial: `hardhat-toolbox-viem` + `@nomicfoundation/hardhat-node-test-runner` 3.1.1 + viem. Init: `npx hardhat --init` → "TypeScript + Node Test Runner + Viem". ESM obligatorio en `hardhat.config.ts`.
>> **HH 3.19.0**: Amsterdam experimental — EIP-7976 (calldata floor 64 gas/byte), EIP-7981 (access list +64 gas/byte), EIP-7997 (CREATE2 factory genesis), EIP-8024 (DUPN/SWAPN/EXCHANGE), EIP-8037 (execution gas vs state gas split). Ronin no está en Amsterdam — solo afecta si se activa el hardfork en config de test. Guia: [Amsterdam Support](https://hardhat.org/docs/reference/amsterdam-support). [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.19.0)
>> **HH 3.18.1**: Bugfix release, sin breaking declarado. [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.1)
>> **HH 3.18.0**: Solidity test profiles (test settings por entorno), remoción de hardforks pre-Byzantium, EDR v0.22.0, `hardhat-mocha` con mocha@12. [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0)
>> **HH 3.17.0**: `gasEstimationMode` default a `"noInternalOutOfGas"` (evita resultados engañosos eth_estimateGas), EDR v0.20.0, crypto deps update (@noble/hashes 2, @noble/ciphers 2, ethereum-cryptography 3). [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.17.0)
>> **HH 3.15.0**: compilación de Solidity tests más rápida (config parsing portado a Rust). [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.15.0)
>> **HH 3.16.0**: plugin opt-in `hardhat-slang-solx` para compilation más rápida. [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.16.0)
>> **HH 3.17.0**: gas estimation mode `noInternalOutOfGas`, improved Ethers test performance, cryptography deps update (@noble/hashes → 2, ethereum-cryptography → 3, micro-eth-signer → 0.19). [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.17.0)
>> **HH 3.12.0 Bugfix**: stack traces vacíos en Solidity test failures con `-vvv` ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)); stack traces faltantes cuando invariant falla en check inicial ([#8472](https://github.com/NomicFoundation/hardhat/pull/8472)).
> **forge-std** (SHA `bf647bd6`): SOLC_LATEST 0.8.35, `error`→`err`, new: `expectAndMockCall`, `console.table`, `currentFilePath()`. [Source](https://github.com/foundry-rs/forge-std/pull/854)
> **hardhat-viem 2.1.4**: Load `viem` via `require` instead of dynamic import. [Source](https://github.com/NomicFoundation/hardhat/releases/tag/%40nomicfoundation%2Fhardhat-viem%402.1.4)
> **rocketh v0.21.0**: Latest. ESM nativo, `rocketh/config.ts`, `deployViaProxy` declarativo. ⚠️ **Requiere Node 22+**. [Source](https://www.npmjs.com/package/rocketh/v/0.21.0)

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

## Material de referencia

El contenido de profundidad de este documento vive en [`references/security-checklist-test-cases.md`](references/security-checklist-test-cases.md): Security Checklist → Test Cases, Coverage & Gas Reporting, CI Integration para Tests, Hardhat 3: Solidity Tests & Fuzz Nativo, OpenZeppelin Contracts 5.7.0 — Breaking Changes para Testing, Echidna v2.3.x — Testing Invariant, Foundry v1.8.x — Features Nuevas para CryptoDuels, fast-check 4.x: Highlights para CryptoDuels, Slither 0.11.x — Notas de Version, Anti-Patterns, Reference Map, Gotchas — Errores Comunes en Testing.

---

## Hardhat 3.18.0 — Solidity Test Profiles (NUEVO)

`hardhat.config.ts` puede definir **test profiles** para variar settings de compilación y test por entorno:

```ts
import { defineConfig, solcProfile } from "hardhat/config";

export default defineConfig({
  solidity: {
    version: "0.8.28",
    profiles: {
      ci: solcProfile({
        optimizer: { enabled: true, runs: 999999 },
        testSettings: { gasReporting: false }
      }),
      default: solcProfile({
        optimizer: { enabled: true, runs: 200 },
        testSettings: { gasReporting: true }
      })
    }
  },
  testProfile: process.env.CI ? "ci" : "default"
});
```

### CryptoDuels — CI vs Local

| Entorno | Profile | Comportamiento |
|---------|---------|----------------|
| Local dev | `default` | Gas reporting enabled, optimizer runs=200 (build más rápida) |
| CI (PR) | `ci` | Gas reporting disabled, optimizer runs=999999 (build optimizada) |
| CI (push + snapshots) | `ci` | Igual, pero `--snapshot-check --tolerance 5` para drift detection |

**Ejecución**:
```bash
# Local: usa profile default
npx hardhat test

# CI: usa profile ci
CI=true npx hardhat test
# o explícito:
npx hardhat test --profile ci
```

> [PR #8590](https://github.com/NomicFoundation/hardhat/pull/8590) — Solidity test profiles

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

**Impacto CryptoDuels**: en Windows, `npx hardhat compile` ya no falla intermitentemente por permisos de descarga de solc.

> [PR #8572](https://github.com/NomicFoundation/hardhat/pull/8572)

### New 1: lastFrameGas / snapshotGasLastFrame

HH 3.20.0 introduce tracking de gas por CREATE/CREATE2 operations (`lastFrameGas()`, `snapshotGasLastFrame()`). HH 3.21.0+: forge-std v1.17.0 init templates usan cheatcodes named.

**CryptoDuels**: no se usa actualmente. Tests de gas para `createDuel` (CREATE2) obtendrían métricas más precisas.

### EDR v0.23.0 → v0.25.0 (HH 3.20.0 → 3.21.2)

HH 3.20.0 actualiza EDR a v0.23.0; HH 3.21.2 a v0.25.0. Mejoras internas de performance. No hay breaking changes declarados en la línea EDR.

> [HH 3.20.0 Release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0)

## Hardhat 3.21.x — Latest Release (2026-11-08+)

### HH 3.21.2 [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.2)
- **EDR v0.25.0** upgrade — EVM interno puede variar comportamiento
- **Gas accounting**: `Vm.Gas.gasTotalUsed` para tests con `isolate`. `snapshotGasLastCall`/`snapshotGasLastFrame` changed.
- **forge-std v1.17.0** en init templates — cheatcodes now named (no raw selector)
- **hardhat-slang 0.1.0-alpha.1**: experimental slang compiler support

### HH 3.21.1 [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.1)
- Bugfix release; ver PR [#8753](https://github.com/NomicFoundation/hardhat/pull/8753)

### HH 3.21.0 [Source](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.0)
- Misma base de cambios que 3.21.2 (EDR v0.25.0, gas accounting, forge-std init templates)
- PR de lanzamiento: [#8732](https://github.com/NomicFoundation/hardhat/pull/8732)

**Impacto CryptoDuels**: El proyecto instala `3.17.0`. Al actualizar a 3.21.x:
- Verificar que `isolate` (default en Foundry v1.8+) no afecte gas snapshots de HH3
- EDR v0.25.0 puede cambiar ligeramente el comportamiento de EVM interno

---

## Foundry v1.9.0 — Breaking Changes y Features (2026-11-02)

[Source](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)

### Breaking: Debugger → SolDB

`--debug` ahora abre SolDB (nuevo debugger). `--dump` escribe bundle SolDB.

**CryptoDuels**: si algún script de test usa `--debug` para debugging interactiv, debe actualizarse a SolDB.

### Breaking: `Vm.Gas.gasTotalUsed` con `isolate`

Con `isolate`, `gasTotalUsed` ahora mide regular gas antes de refunds. `gasRefunded` está separado.

**CryptoDuels**: gas snapshots de tests que deploy contratos cambiaran en valor (dynamic_test_linking creation gas). Regenerar snapshots.

> [PR #17732](https://github.com/foundry-rs/foundry/pull/17732)

### Breaking: `vm.getRecordedLogs` ya no retorna logs de calls/creations revertidos

> [PR #17866](https://github.com/foundry-rs/foundry/pull/17866)

### Breaking: Gas reporting flamegraph/evm-profile ya no incluyen refunds

> [PR #17728](https://github.com/foundry-rs/foundry/pull/17728)

### Breaking: CREATE2 factory con `always_use_create_2_factory`

Salted `vm.deployCode` ahora via CREATE2 factory.

> [PR #17471](https://github.com/foundry-rs/foundry/pull/17471)

### Breaking: Remappings absolute cambian bytecode metadata

Dentro del project root, remappings absolute cambian metadata del bytecode.

> [PR #17507](https://github.com/foundry-rs/foundry/pull/17507)

### Breaking: Solidity 0.8.38 (upgrade de 0.8.28)

Foundry 1.9.0 actualiza el compiler de 0.8.28 a 0.8.38.

> [PR #17743](https://github.com/foundry-rs/foundry/pull/17743)

### Anvil immediate mining default

Cada tx se minea al llegar. `--transaction-coalescing-window 5` restaura comportamiento 1.8.

> [PR #17578](https://github.com/foundry-rs/foundry/pull/17578)

### New: `forge properties` — swarm testing

Swarm de agents que prueban bugs con tests generados.

**CryptoDuels**: experimental, no se requiere.

> [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)

### New: `forge exploit` — model-based bug finder

Model en Tempo Gateway que busca bugs y los prueba con test.

**CryptoDuels**: experimental, no se requiere.

> [Source](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)

### New: Fork reuse 26x más rápido

**CryptoDuels**: fork tests son más rápidos en CI.

### New: Invariant shrinking 35x más rápido

**CryptoDuels**: invariant tests se resuelven más rápido cuando fallan.

### New: Transient storage cheatcodes

`vm.storeTransient`, `vm.loadTransient`.

**CryptoDuels**: útil para tests que manipulan transient storage (EIP-1153).

### New: `fork_prefetch` opt-in

Setting que warms fork blocks para performance.

### New: `forge coverage --report gaps`

Escribe cada item no cubierto como JSON.

**CryptoDuels**: complemento a `--coverage` tradicional, útil para auditoría de cobertura.

