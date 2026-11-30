---
name: foundry-fuzz-testing
description: >-
  Fuzz and invariant testing for CryptoDuels contracts using Foundry forge.
  Covers: fuzz test patterns, invariant definitions, cheatcodes (vm.prank,
  vm.deal, vm.expectRevert, vm.assumeNoRevert, EIP-7702 sign/attachDelegation,
  Glamsterdam: gasStateUsed, getSlotNumber, rollSlot),
  Hardhat 3 native Solidity tests interop, VRF mock for testing, forge-std (SHA bf647bd6
  / init templates v1.17.0) cheatcodes, cast events subcommand, expectDelegateCall cheatcode,
  typed FFI outputs, symbolic fuzzing improvements, forge-lint defaults,
  Hardhat 3.22.x gas accounting, Solidity 0.8.38, SolDB debugger.
  Includes Foundry 1.9.0 and 1.10.0 breaking changes for upgrade migration, and
  post-1.10.0 nightly work explicitly marked as NOT available in the installed 1.8.3.
trigger: "fuzz, invariant test, forge test, foundry test, property testing, fuzzing solidity, forge-std, expectAndMockCall, fuzz-seed, cast events, expectDelegateCall, gasStateUsed, getSlotNumber, rollSlot, symbolic fuzzing, noInternalOutOfGas, hardhat solidity test profile, lastFrameGas, snapshotGasLastFrame, lastCallGas deprecated, SolDB, forge properties, forge exploit, transient storage, fork_prefetch, vm.storeTransient, vm.loadTransient"
verified: 2026-11-24
foundry_version: "1.8.3 (instalado + CI pin, ver deltas 1.9.0/1.10.0 abajo)"
foundry_latest_stable: "1.10.0 (2026-11-19, no instalada)"
foundryup_version: "v1.8.3"
forge_std_version: "bf647bd6 = v1.16.2 (repo pin) / v1.17.0 (latest tag f3dae6e, 2026-09-30)"
hardhat_version: "3.22.0 latest / 3.21.2 instalado"
scope: contracts
auto_invoke:
  - "Use when relevant: Fuzz and invariant testing for CryptoDuels contracts using Foundry forge"
---

# Foundry Fuzz & Invariant Testing

> **Verificado: 2026-11-24** — tres estados que no se mezclan:
> **instalado** = Foundry **v1.8.3** (`forge --version`, CI `version: v1.8.3` en
> `contracts-tests.yml` y `slither.yml`); **última estable** = **v1.10.0** (2026-11-19; v1.9.0 del
> 2026-11-02) con sus deltas documentados abajo (Breaking 1.10.0: evm2 sustituye revm, snapshot
> fuzzing ON por defecto en invariants, test discovery solo bajo `src|test|script`; Breaking 1.9.0:
> SolDB reemplaza `--debug`, `vm.getRecordedLogs` ya no retorna logs de reverts, `Vm.Gas.gasTotalUsed`
> isolate separado de `gasRefunded`, Solidity 0.8.38); **nightly post-1.10.0** = `getStorageSlot`,
> soporte solc 0.8.39 — tabla con marca explícita, **no disponibles en 1.8.3 y por tanto fuera de
> CI**. [Releases](https://github.com/foundry-rs/foundry/releases)
> forge-std: pin `bf647bd6` = **v1.16.2** / latest tag v1.17.0 `f3dae6e` (ver nota abajo). Hardhat:
> instalado 3.21.2, última 3.22.0 (delta abajo). Solidity 0.8.39 ya es Latest — el repo se queda en
> 0.8.38 por ADR-0028 (ver nota abajo). CryptoDuels ya usa `solc_version = "0.8.38"` y
> `evm_version = "prague"`.
> **Skill paralela**: `contract-invariant-testing` cubre invariants formales en profundidad
> (Medusa — sucesor de Echidna en maintenance mode desde 2026, fuzzer property-based para Solidity),
> `solidity-testing` cubre Hardhat 3 + node:test estándar (no fuzz), `vitest-worker-testing` cubre tests del worker.

## ⚠️ CRITICAL: Random Fuzz Seed por Defecto (BREAKING — Foundry 1.7.1+)

**Este es el cambio más importante de Foundry 1.7.x.** Antes de la v1.7, `forge test` usaba un seed determinista (seed=0) por defecto. Desde v1.7:

> **Si NO configuras `seed` en `[fuzz]` del foundry.toml, forge genera un seed aleatorio para cada ejecución.** Esto significa:
> - Tests que pasaban antes pueden fallar ahora (o viceversa)
> - `forge test` ya NO es determinista por defecto
> - Para reproducir un fallo, forge imprime el seed: `Fuzz seed: 0x1234abcd...`

**Solución**: Configura seed explícitamente en `foundry.toml`:

```toml
[fuzz]
runs = 10000
seed = "0x1"                     # ⚠️ OBLIGATORIO desde Foundry 1.7+ para reproducibilidad
max_test_rejects = 65536
```

Sin esto, **todos tus tests existentes que confían en determinismo de corpus FALLARÁN** de forma intermitente.

> **Reproducir un fallo**: Cuando un test falla, forge imprime `Fuzz seed: 0x...`.
> Reproduce con: `forge test --fuzz-seed 0x1234abcd... --match-test testFuzz_foo`
>
> **CI**: Siempre usa `seed` fijo en foundry.toml o pasa `--fuzz-seed $CI_SEED` por variable de entorno.

## Foundry v1.8.0 — Breaking changes (update 2026-08-11)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Breaking** | **`isolate = true` por defecto** | Cada call de primer nivel corre en su propio contexto EVM/tx: cambian gas snapshots y las addresses CREATE. Ya activado en `contracts/foundry.toml`. |
| **Breaking** | **Compilation fails on unresolved imports** | `foundryup --version foundry-v1.8.3` en CI. `copyStorage` y `setArbitraryStorage` marcados como unsafe |
| **Feature** | **Osaka hardfork default** | Gas model actualizado. VRF mocks pueden necesitar ajuste de gas estimation. |
| **Feature** | **Time-based invariant fuzzing** | `max_time_delay` y `max_block_delay` config para invariants basados en tiempo |
| **Feature** | **Stateless parallel fuzzing** | Múltiples fuzzer processes corriendo en parallel — speedup de coverage |

## Breaking changes post-1.8.0 (update 2026-08-18)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Breaking** | **`forge generate` removed** (PR #16242) | `forge generate` fue deprecated en v1.x y eliminado en nightly 2026-08. Migrar a forge script para generación automática de artefactos. **Nada en CryptoDuels usa esto** — los deploy se hacen via hardhat-deploy. |
| **Breaking** | **Compilation fails on unresolved imports** (Foundry 1.8.0+) | `foundryup --version foundry-v1.8.3` en CI es obligatorio. Los imports rotos ya no dan warning — son error de compilación. Corre `forge build` frecuentemente para detectar temprano. Ya documentado en anti-patterns row 644. |
| **Breaking** | **Immutable releases** (PR #14496) | Releases de Foundry ya no se sobreescriben. Pin `foundryup --version foundry-v1.8.3` en CI para determinismo total. Ya documentado en best practice row 100 y anti-pattern row 643. |
| **Feature** | **Osaka hardfork default** (Foundry 1.8.0) | Gas model actualizado. VRF mocks pueden necesitar ajuste de gas estimation. CryptoDuels usa `evm_version = "prague"` ya documentado row 118. |

## Foundry v1.8.3 — Delta (update 2026-09-22)

> **v1.8.2 sin publicar** por RUSTSEC-2026-0285 (rustls vulnerabilidad). v1.8.3 = v1.8.1 + fixes. [Changelog completo](https://github.com/foundry-rs/foundry/compare/v1.8.1...v1.8.3)

### ⚠️ Breaking: Gas Snapshot Compatibility

> **`forge snapshot` totals pueden cambiar** — updated execution gas accounting significa que tests con refunding y contratos creation pueden reportar diferente gas usage entre snapshots. **Acción**: Regenerar gas baselines afectadas tras upgrade a v1.8.3.

| Área | Novedad (PR) | Impacto en CryptoDuels |
|------|-------------|------------------------|
| **Breaking** | **Gas snapshot compatibility** (PR #16864, #16565, #16490, #16442) | Whole-test `forge snapshot` totals para tests aislados con refunds pueden cambiar. `startSnapshotGas` / `stopSnapshotGas` preservan post-refund measurements, pero los totales diffieren. **Acción**: Regenerar gas baselines post-upgrade. |
| **Breaking** | **v1.8.2 unpublished** (RUSTSEC-2026-0285) | rustls dependency con vulnerabilidad. v1.8.3 incluye rustls 0.23.45 fix. Pin `foundryup --version foundry-v1.8.3` en CI. |
| **Cheatcode** | **`Vm.Gas.gasStateUsed`** — EIP-8037 state-gas reporting (PR #16387, #16772) | Glamsterdam: state gas vs regular gas separados. `gasStateUsed` retorna gas consumido en state operations. **CryptoDuels**: útil si testeos con `evm_version = "amsterdam"` en el futuro. |
| **Cheatcode** | **`vm.getSlotNumber()` + `vm.rollSlot(uint64)`** (PR #16784) | Glamsterdam: EIP-7843 block slot number. Nuevos cheatcodes para manipular slot-based block headers. **CryptoDuels**: no aplica hasta Ronin soporte Glamsterdam, pero documented para futuro. |
| **Cheatcode** | **`preserve isolated refund snapshots`** (PR #16864) | Post-refund measurements preservadas en `startSnapshotGas` / `stopSnapshotGas`. Tests con reverting calls ahora miden correctamente el gas neto. |
| **Cheatcode** | **Exact revert-data matching + 4-byte prefix required for partial** (PR #16428, #16446) | `expectRevert` con partial match ahora requiere exactly 4 bytes (selector). Full revert data matching still works. Complementa EVM errors de v1.8.0. |
| **Fuzz** | **Separate corpus paths for overloaded fuzz tests** (PR #16307) | Tests con funciones overloaded ahora tienen corpus paths separados. Mejora fuzz coverage para duels con múltiples gameType overloads. **CryptoDuels**: si tenías tests con múltiples handlers en mismo contrato, cada uno ahora tiene corpus aislado. |
| **Fuzz** | **Excluded skipped corpus inputs** (PR #16365) | Corpus inputs que fueron skipped (por `vm.skip`, `vm.assume`, etc.) ya no se reintroducen en fuzz runs. Mejora eficiencia del corpus. |
| **Fuzz** | **Preserved useful invariant corpus entries** (PR #16837) | Corpus de invariant tests preservado correctamente sin perder entradas útiles entre runs. Mejora invariant fuzzing reproducibility. |
| **Fuzz** | **Stateful branch-frontier artifacts + symbolic follow-up** (PR #16614, #16823) | Opt-in stateful branch-frontier artifacts para symbolic fuzzing. Concretamente confirmed branch-flipping sequences se re-introducen al corpus. Mejora fuzzing para contratos con múltiples branches. **CryptoDuels**: útil si tenías invariant tests con paths complejos de Vault/GameResolver. |
| **Fuzz** | **Symbolic memory-backed array handling** (PR #16747, #16800, #16825, #16848) | Fixes significativos en symbolic fuzzing para arrays en memoria. Deferred call-branch retries, path limits enforcement. |**CryptoDuels**: si usabas symbolic mode, tests con array inputs pueden comportarse diferente. |
| **Symbolic** | **Aligned expectCall/expectRevert/mockCall with concrete execution** (PR #16579, #16668, #16660, #16735, #16743) | Comportamiento symbolic de cheatcodes aligned con concrete Forge execution. Menos divergencia entre symbolic y concrete fuzzing. **CryptoDuels**: tests symbolic ahora más predecibles y consistentes con concrete. |
| **Lint** | **Default lint selection: high, medium, low** (PR #16622) | forge-lint now includes medium severity by default. Antes solo high. Puede aparecer nuevos warnings en tests. |
| **Lint** | **Exclude test/script dirs by default** (PR #16663) | forge-lint excluye configurados test y script directories. Solo linta source files por defecto. **CryptoDuels**: no afecta tests de contrato (no son linted). |
| **Lint** | **Warn on block environment captures** (PR #16727) | new lint warning para tests que capturan block timestamp/number sin `vm.warp`/`vm.roll` explícito. **CryptoDuels**: si tenías tests que leen `block.timestamp` sin advance, aparece warning. |
| **Lint** | **Report unused inline suppressions** (PR #16841) | Opt-in `--report-unused-suppressions` detecta `forge-lint-ignore` que no aplican a nada. Limpieza de dead suppressions. |
| **Forge** | **`forge reinit`** — force-restore Git submodules (PR #16508) | Nuevo comando para forzar restaurar submódulos Git a revisiones grabadas, descartando cambios locales. Útil si submodule drift en CI. |
| **Forge** | **`--hardfork` runtime override** (PR #16406) | Override hardfork en runtime desde CLI sin editar foundry.toml. Útil para testing rápido de diferentes hardforks. |
| **Forge** | **`forge build -vv` shows resolved compiler settings** (PR #16337) | Debugging mejorado: ahora ves las settings de compiler que resolve foundry.toml. |
| **Forge** | **Dynamic test linking fix for parenthesized constructor** (PR #16854) | `dynamic_test_linking = true` ya genera malformed Solidity para `(new Target){value: 1 ether}()`. Fixes en parenthesized constructor expressions. |
| **Forge** | **Nested broadcast nonce tracking** (PR #16853) | Fixed nested broadcast nonce tracking under isolation — sender nonces advance correctamente cuando nested broadcast call no se ejecuta como tx separado. |
| **Coverage** | **Yul branch outcomes + line attribution before branches** (PR #16835, #16836) | Coverage ahora tracks ambos Yul branch outcomes y line attribution before branch bodies. Más accurate coverage reports. |
| **Cast** | **`cast events` with local artifacts** (PR #16408) | `cast events` ahora usa artifacts locales (ABI) para decoding. Más útil para post-deploy verification de DuelResolved events en Saigon. |

## Foundry 1.10.0 — Breaking changes (2026-11-19)

> **Source**: [Foundry v1.10.0 release](https://github.com/foundry-rs/foundry/releases) (verificado 2026-11-24)

Nada de esto aplica al binario instalado (1.8.3); documentado para cuando el pin suba. El cambio
con más impacto para CryptoDuels es el **snapshot fuzzing por defecto en invariants**.

| Área | Cambio | Impacto en CryptoDuels |
|------|--------|------------------------|
| **EVM: evm2** | `evm2` sustituye a `revm` como EVM interno. [Releases](https://github.com/foundry-rs/foundry/releases) | Gas accounting cambia: **regenerar gas snapshots obligatorio** (`forge snapshot`) al subir el pin. Afecta a todos los baselines de Vault/GameResolver. |
| **Snapshot fuzzing ON por defecto en invariants** (#18018) | Las campañas de invariant toman snapshots de estado por defecto. [Releases](https://github.com/foundry-rs/foundry/releases) | Los invariant tests (INV-1..INV-6) consumirán más gas y serán más lentos; el corpus y las secuencias shrinkeadas pueden cambiar. Verificar que `shrink_run_limit` y los umbrales de `runs = 500, depth = 100` sigan dando coverage equivalente. |
| **`vm.setArbitraryStorage` deja slots fríos** | Los slots escritos con el cheatcode quedan en estado cold. [Releases](https://github.com/foundry-rs/foundry/releases) | Los tests que miden gas tras `setArbitraryStorage` verán gas de SLOAD cold (más alto). Afecta a tests de layout/upgrade si los hay. |
| **Halting call bajo `vm.expectRevert` consume todo el gas forwarding** | Salvo con `isolate = true`, una call que halta consume el gas transferido completo. [Releases](https://github.com/foundry-rs/foundry/releases) | El repo ya corre con `isolate = true` en `contracts/foundry.toml`: **sin impacto**. Si algún test suelto desactiva isolate, el gas reportado de reverts esperados cambiará. |
| **Test discovery solo bajo `src|test|script`** | Forge solo descubre suites en esos directorios. [Releases](https://github.com/foundry-rs/foundry/releases) | **El repo guarda tests en `contracts/foundry/`** — al subir a 1.10.0 verificar que la discovery siga encontrándolos; si no, mover a `test/` o configurar el directorio. Es el único breaking de esta lista que puede romper el gate directamente. |
| **Remappings en conflicto** | Los conflictos de remappings solo se reportan dentro de la misma dependencia. [Releases](https://github.com/foundry-rs/foundry/releases) | Sin impacto esperado: CryptoDuels usa remappings de `../node_modules` sin conflictos entre dependencias. |

### Estabilizado en 1.10.0 (antes nightly post-1.9.0)

| Capacidad | Fuente | Qué desbloquea en CryptoDuels |
|---|---|---|
| `invariant.call_gas_limit` (#18250) | [Releases](https://github.com/foundry-rs/foundry/releases) | Acotar handlers que se comen el gas del bloque. Hoy se controla con `bound()` y handlers mínimos. |
| Minimización de counterexamples (#18195) | [Releases](https://github.com/foundry-rs/foundry/releases) | Sustituiría el shrink manual que hoy gobierna `shrink_run_limit = 5000`. |
| `forge equivalence` (#18065) | [Releases](https://github.com/foundry-rs/foundry/releases) | Comparar bytecode de implementation UUPS antes/después de upgrade. Hoy: `forge verify-bytecode` (estable en 1.8.3). |
| Invariant campaigns con predicates sin instrumentación | [Releases](https://github.com/foundry-rs/foundry/releases) | Menos overhead en campañas con predicates; mejora la velocidad de la suite de invariantes. |

> Regla de siempre: entran en la skill como prácticas vigentes **y** en CI en el mismo PR que el
> pin `version:` suba a v1.10.0 en `contracts-tests.yml` y `slither.yml`.

## Foundry 1.9.0 — Breaking changes (2026-11-02, 146 commits)

> **Source**: [Foundry v1.9.0 release](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)

CryptoDuels CI still pins `version: v1.8.3` in `.github/workflows/contracts-tests.yml` and `slither.yml`
(`foundry-toolchain@dba66c27052e63476d886f22216e119ba7e615bf` = v1.9.2, `version: v1.8.3`).
The sections below document what changes when the team upgrades.

### ⚠️ Breaking changes

| Área | Cambio | Impacto en CryptoDuels |
|------|--------|------------------------|
| **SolDB** | `--debug` abre SolDB. Debugger built-in `--debug-layout` eliminados. `--dump` escribe bundle SolDB en vez de JSON. [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Si tenías tests que usan `--debug` o `--debug-layout`, migrar a SolDB. Memoria cae de 27.6 GiB a 0.92 GiB. |
| **Gas snapshots** | `dynamic_test_linking` convierte `new` a `vm.deployCode`, que ahora cobra creation gas. Regenerar gas baselines. [PR #17732](https://github.com/foundry-rs/foundry/pull/17732) | Los gas baselines de tests que deployan contratos cambiarán. `forge snapshot` regererado obligatorio. |
| **`vm.getRecordedLogs`** | Ya no retorna logs de calls/creations que revertan (incluyendo reverts esperados con `expectRevert`). [PR #17866](https://github.com/foundry-rs/foundry/pull/17866) | Único uso actual en el repo: `contracts/foundry/ExpectEmitRevertTest.t.sol` (3 lecturas). Al subir a 1.9.0 hay que reescribir ese test: o captura los logs antes del revert, o delega en `expectEmit`. No tocar `foundry/mocks/MockVRFCoordinator.sol` — no lee logs. |
| **CREATE2 factory** | Con `always_use_create_2_factory = true`, salted `vm.deployCode` deploy via factory. [PR #17471](https://github.com/foundry-rs/foundry/pull/17471) | CREATE2 addresses de contratos deployed con salt cambiarán. Si tenías tests verificando addresses específicos, actualizar. |
| **Anvil immediate mining** | Cada tx se minea al llegar. Tx concurrentes pueden lander en bloques separados. `--transaction-coalescing-window 5` restaura behavior 1.8. [PR #17578](https://github.com/foundry-rs/foundry/pull/17578) | Anvil tests con timing dependiente pueden comportarse diferente. Para determinismo, usar `--transaction-coalescing-window 5`. |
| **`Vm.Gas.gasTotalUsed` (isolate)** | Reporta regular gas before refunds, `gasRefunded` separado. [HH 3.21.1 #8753](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.1) | Tests que leen `gasTotalUsed` para gas exacto verán diff. Usar `gasRefunded` por separado si necesitas el neto. |
| **Gas reporting** | flamegraph y evm-profile ya no incluyen refunds. [PR #17728](https://github.com/foundry-rs/foundry/pull/17728) | Reports de gas más altos (no incluyen refund). Regenerar flamegraphs post-upgrade. |
| **Solidity 0.8.38** | Foundry 1.9.0 actualiza compiler a 0.8.38. CryptoDuels ya tiene `solc_version = "0.8.38"` en foundry.toml. [PR #17743](https://github.com/foundry-rs/foundry/pull/17743) | CryptoDuels ya está preparado. Compilar con `forge build` para verificar. |
| **Remappings absolute** | Absolute remapping aliases no aplica dentro del project root. [PR #17507](https://github.com/foundry-rs/foundry/pull/17507) | CryptoDuels usa `../node_modules` remappings — no afectan ya que están fuera del project root. |

### Nuevas features (no breaking)

> Ninguna de estas existe en el binario instalado: `forge --help` de 1.8.3 no lista
> `properties` ni `exploit`. Quedan documentadas para cuando el pin suba, no son
> recomendación vigente.

| Feature | Fuente | Impacto |
|---------|--------|---------|
| **`forge properties`** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Swarm de agents que prueban bugs con tests generados. AI-driven testing. |
| **`forge exploit`** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Model en Tempo Gateway que busca bugs y los prueba con test. |
| **Fork reuse** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Forks existentes se reusan — 26x más rápido en tests con fork. |
| **`vm.storeTransient` / `vm.loadTransient`** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Cheatcodes nuevos para testar transient storage patterns (EIP-1153). |
| **`fork_prefetch`** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Opt-in setting que warms fork blocks in background. Mejora velocidad de fork tests. |
| **`forge coverage --report gaps`** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Writes every uncovered item as JSON. Mejor debugging de coverage gaps. |
| **Invariant shrinking 35x más rápido** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Invariant tests se shrinkean más rápido cuando fallan. |
| **Tempo consensus en Anvil** | [GitHub v1.9.0](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0) | Mejor consistencia en Anvil para tests distribuidos. |

### forge-std — repo pin `bf647bd6` = v1.16.2; latest tag v1.17.0

> **Source**: [forge-std tags](https://github.com/foundry-rs/forge-std/tags) (verificado 2026-11-24)

**Corrección de evidencia**: el pin del repo
(`github:foundry-rs/forge-std#bf647bd6046f2f7da30d0c2bf435e5c76a780c1b` en `contracts/package.json`)
corresponde al tag **v1.16.2** (2026-06-30), no a una nightly de 2026-08. El tag latest es
**v1.17.0** (commit `f3dae6e`, 2026-09-30), que añade `StdSecp256k1`, soporte de
`vm.getSlotNumber()`/`vm.rollSlot()` en la interfaz `Vm` y `eth_getProof`. Los cheatcodes citados
más abajo como "SHA bf647bd6" (`err()`, `expectAndMockCall`, `console.table`, `currentFilePath`,
`signP256`) viven en ese pin y son correctos tal cual; solo la etiqueta de versión estaba mal.

- **Si se sube el pin a v1.17.0**: el breaking change más relevante es `Vm.Gas.gasStateUsed`
  (breaking) — verificar que los tests con gas state reporting no se rompan. No hacerlo sin
  pasar `pnpm ci:local` completo.

### Hardhat 3.21.x (2026-11) — Delta verificado 2026-11-10

> **Source**: [Hardhat 3.21.2](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.2),
> [Hardhat 3.21.1](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.1),
> [HH #8732](https://github.com/NomicFoundation/hardhat/pull/8732)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **EDR v0.25.0** | EVM Developer Tools upgrade interno. Reemplaza EDR v0.23.0. | Cambios internos en la EVM. Tests que dependen de comportamiento exacto de gas/state podrían ver diff. |
| **Gas accounting** | `Vm.Gas.gasTotalUsed` ahora separado de `gasRefunded` con `isolate`. [HH 3.21.1 #8753](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.1) | Coincide con Foundry 1.9.0. Tests que miden gas exacto deben leer `gasRefunded` por separado. |
| **forge-std v1.17.0 en init templates** | Init templates de Hardhat now incluyen forge-std v1.17.0. | No afecta CryptoDuels (usamos forge-std pin en package.json), pero good to know para nuevos proyectos. |
| **Named cheatcodes in test output** | forge-std v1.17.0 cheatcodes now named en test output. | Mejora legibilidad de test output. No requiere cambios en tests existentes. |
| **hardhat-slang 0.1.0-alpha.1** | Experimental slang compiler support. | No afecta CryptoDuels (no usamos slang). |

## Nightly post-1.10.0 — NO disponible en 1.8.3

> **Source**: [foundry-rs/foundry releases](https://github.com/foundry-rs/foundry/releases)
> (nightly v1.10.1-dev, posterior a v1.10.0).
> **Regla dura**: nada de esta tabla entra en CI ni se escribe como práctica vigente. El CI
> instala `version: v1.8.3` con el toolchain fijado al SHA `dba66c27052e63476d886f22216e119ba7e615bf`
> (v1.9.2) en `contracts-tests.yml` y `slither.yml`. Si un PR introduce uno de estos flags, el
> comando falla en local y en CI con el mismo binario.
> (`call_gas_limit`, `forge minimize`/minimización de counterexamples y `forge equivalence`
> salieron de esta tabla: estabilizados en 1.10.0 — ver sección arriba.)

| Capacidad | Estado | Qué haría si algún día se sube |
|---|---|---|
| `getStorageSlot` cheatcode (v1.10.1-dev, 2026-11-21) | nightly | Leer storage slots por selector de storage — complementa storage hooks para invariant tests de Vault. |
| Soporte solc 0.8.39 (v1.10.1-dev, 2026-11-20) | nightly | Permitiría compilar con 0.8.39 si el repo adopta la versión (ver nota abajo). |
| Edge coverage + CmpLog en el intérprete plano (#18204) | nightly | Mejor descubrimiento en comparaciones (`require(amount >= x)`), no medible hoy. |
| EIP-7702 delegatecall en modo simbólico (#18459) | nightly | Sin impacto: el repo no testea delegaciones 7702. |

> Cuando alguna estabilice en un 1.10.x real: se documenta aquí como estable **y** se sube el
> pin `version:` de ambos workflows en el mismo PR. Antes de eso, no.

## Solidity 0.8.39 (2026-11-19) — NO adoptado

> **Source**: [Solidity releases](https://github.com/ethereum/solidity/releases) (verificado 2026-11-24)

Solidity **0.8.39** es Latest (2026-11-19): incluye un **fix de seguridad de storage corruption**
(copia de struct recursivo en storage) y warnings de EIP-7954 (Amsterdam). El repo pinnea **0.8.38**
(ADR-0028): no subir de solc por este fix sin pasar los gates completos
(`storage:check` + `check:abi-parity` + `pnpm ci:local`); evaluar solo si `vulnerability-scanner`
marca la versión como afectada por el CVE. Nota: la organización del proyecto se movió a
`argotorg/solidity`.

### Advisory sin impacto: OpenZeppelin GHSA-9rcw-c2f9-2j55

GHSA-9rcw-c2f9-2j55 (Low) afecta a openzeppelin-contracts desde 5.2.0, parche en 5.4.0. El repo usa
OZ ^5.7.0: **sin impacto, no hay acción**. [Advisory](https://github.com/openzeppelin/openzeppelin-contracts/security/advisories/GHSA-9rcw-c2f9-2j55)

## Hardhat 3.22.0 — Delta verificado 2026-11-17

> **Source**: [Hardhat 3.22.0](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0) (2026-11-12).
> Proyecto instala 3.21.2; latest estable = 3.22.0.

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **EDR v0.25.1** | Bump interno del EVM que embebe Hardhat (sobre v0.25.0). | Tests que dependen de gas/state exacto se re-baselinan. |
| **Fix** | `--snapshot-check` deja de fallar por CRLF en Windows (HHE803). | **El repo corre en Windows**: un gas snapshot que fallaba solo en local era esto. |
| **Fix** | `block.slotnum` ya no devuelve 0 en tests forkeados. | Lecturas de slot en tests contra fork de Saigon devuelven el valor real. |
| **Fix** | Los tests dejan de saltar al hardfork por defecto tras `vm.createSelectFork` / `rollFork`. | Los fork tests de Ronin dejan de correr en un hardfork distinto al configurado. |
| **Feature** | `rollSlot`/`getSlotNumber` (solo hardfork Amsterdam) y `isIsolateMode()`. [Hardhat releases](https://github.com/NomicFoundation/hardhat/releases) | Los slot-based cheatcodes de EIP-7843 llegan a HH3. El repo no corre con Amsterdam: no aplica hoy. |

## Hardhat 3.18.0 — Delta verificado 2026-09-29

> **Source**: [Hardhat 3.18.0 release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0) (2026-09-24)
> Proyecto instala 3.17.0; latest estable = 3.20.0.

| Área | Novedad (fuente) | Impacto en CryptoDuels |
|------|-----------------|------------------------|
| **Feature** | **Solidity test profiles** (#8590) | Nuevo sistema de perfiles para tests Solidity — separa config de compilación por perfil de test (e.g., fast/optimized). **CryptoDuels**: útil si quieres separar fuzz rápido de test de gas/coverage en foundry.toml o HH3. |
| **Breaking** | **Hardforks pre-Byzantium removidos** (#8574) | `hardfork` y `hardforkHistory` ya no soportan Byzantium ni anteriores. **CryptoDuels**: no afecta (Ronin post-Byzantium). Si tenías config apuntando a hardforks muy antiguos, falla en 3.18.0. |
| **Dep** | **EDR v0.22.0** (#8635) | EVM Developer Tools upgrade. Incluye mejoras de rendimiento y correcciones internas. Transparente para tests existentes. |
| **Dep** | **mocha@12** (#8624) | Dependencia de testing JS actualizada a mocha 12. Breaking: algunos plugins de mocha pueden necesitar update. **CryptoDuels**: los tests JS (bdd, e2e, type-check) pueden necesitar verificación tras upgrade. |

## Hardhat 3.20.0 — Delta verificado 2026-10-20

> **Source**: [Hardhat 3.20.0 release](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0) (2026-10-15, 233 commits since v1.8.4)
> Proyecto instala 3.17.0; latest estable = 3.20.0.

| Área | Novedad (fuente) | Impacto en CryptoDuels |
|------|-----------------|------------------------|
| **Breaking** | **`lastCallGas` / `snapshotGasLastCall` deprecated → `lastFrameGas` / `snapshotGasLastFrame`** (#8710) | Nuevos cheatcodes de gas por CREATE/CREATE2 frame. `lastCallGas` y `snapshotGasLastCall` se mantienen pero deprecated. **CryptoDuels**: si tenías tests que miden gas de deploy de mocks (MockVRFCoordinator, MockERC20) o creación de contratos, migra a `lastFrameGas` para tracking por-frame. Útil para comparar gas de `createDuel` vs `cancelDuel` en UUPS. |
| **Breaking** | **EDR v0.23.0** (#8710) | EVM Developer Tools upgrade interno. Breaking: cambios internos en la EVM. Tests que dependen de comportamiento exacto de gas o state podrían ver diff. Transparente en la mayoría de casos. |
| **Breaking** | **Amsterdam hardfork expanded** (#8710) | Nuevos EIPs: EIP-2780 (data availability sampling), EIP-8246 (P2P gossip varint encoding). Default gas limit lowered. **CryptoDuels**: no afecta tests actuales (Ronin usa Cancun/Osaka), pero si configurabas `hardfork: "amsterdam"` en HH3, verificar que los gas estimations coinciden con los nuevos límites. |
| **Breaking** | **`@nomicfoundation/hardhat-utils@5.0.0` removed** (#8693) | Se removieron `readJsonFileAsStream`, `writeJsonFileAsStream`, `getFileTrueCase`. **CryptoDuels**: no afecta (no usamos hardhat-utils directamente). Si tenías tests que importaban estas funciones, migrar a fs/prom. |
| **Feature** | **Precompile call traces included in JSON-RPC** (#8710) | `precompile` call traces ahora incluidos en JSON-RPC call traces. Solidity stack traces after precompile calls fixed. **CryptoDuels**: mejora debugging de tests que involucran precompiles (e.g., EC recover en SIWE verify). |
| **Feature** | **Symbolic fuzzing improvements** (#8710) | Mejoras al symbolic fuzzing engine. **CryptoDuels**: invariant tests de Vault/GameResolver pueden beneficiar de mejor coverage symbolic. |

## Hardhat 3.17.0 — Delta verificado 2026-09-22

| Área | Novedad (fuente) | Impacto en CryptoDuels |
|------|-----------------|------------------------|
| **Feature** | **`noInternalOutOfGas` gas estimation mode** (PR #8604) | Nuevo modo de gas estimation para `eth_estimateGas` que no inyecta `OutOfGas` revert interno. Útil para tests de gas más realistas: `hh.network.provider.send('eth_estimateGas', [{...}, {noInternalOutOfGas: true}])`. Los tests de gas en Hardhat 3.x pueden ser más precisos con este modo. |
| **Perf** | **Improved Ethers test performance via native Keccak-256** (PR #8604) | Tests de Ethers en Hardhat corren más rápido gracias a keccak-256 nativo (vs JS polyfill). Los tests de integración en `test/*.test.ts` verán mejora de performance sin cambios de código. |
| **Deps** | **Cryptography deps updated**: @noble/hashes 2.x, ethereum-cryptography 3.x, micro-eth-signer 0.19 (PR #8604) | Breaking transitive: los paquetes de criptografía de Hardhat usan versiones mayores. CryptoDuels usa Hardhat 3 como devDependency — si tenias tests que importan deps de criptografía directamente, verifica compatibilidad. No afecta la mayoría de tests existentes. |

## Nightly post-1.8.0 — Delta verificado 2026-08-18

| Área | Novedad (PR) | Impacto en CryptoDuels |
|------|-------------|------------------------|
| **Cheatcode** | **`expectDelegateCall`** — permite testear delegatecall patterns (PR #16192) | **Útil para UUPS proxy tests**: verificar que `_authorizeUpgrade` delegatecall es seguro. Usa `vm.expectDelegateCall(target, data)` antes de la call. |
| **CLI** | **`cast events`** — nuevo subcomando de cast (PR #16238) | Consulta eventos on-chain desde CLI — útil para verificar DuelResolved events en Saigon testnet post-deploy. |
| **Embedded** | **Solar LSP integrado** (PR #16254) | Language Server Protocol embebido para editores. Mejora DX para contratos Solidity. |
| **FFI** | **Typed FFI outputs** (PR #16287) | `ffi` cheatcode ahora retorna tipos tipados (uint256, bytes32, etc.) en vez de strings. Más seguro para tests que llaman a scripts externos (ej. obtener address de deploy). |
| **Storage** | **Storage hooks stabilized** (PR #16286) | Cheatcodes de hooks de storage son ahora stable. No afecta CryptoDuels actualmente (no usa storage hooks), pero stable para futuros tests avanzados. |
| **Fuzz** | **Fuzz includes splice endpoints** (PR #16320) | El fuzzer ahora incluye splice en los endpoints — mejora corpus coverage para tests de arrays/bytes. Mejora fuzz tests existentes sin cambios de código. |
| **Fuzz** | **Fuzz includes final repeat** (PR #16336) | `--fuzz-repeats` ahora incluye el endpoint final. Mejora reproducibilidad de fuzz runs. |
| **Fuzz** | **Preserves string fixtures** (PR #16319) | String fixtures no se pierden en fuzzing. Si tenias `string[]` fixtures en tests, se preservan correctamente. |
| **Fuzz** | **Seed bytes32 from literals** (PR #16249) | Permite seed bytes32 desde literales hex. Útil para determinismo en tests VRF con bytes32 requestIds. |
| **Invariant** | **Revalidation cached** (PR #16077) | Fix para cache invalidación en invariant tests. Invariant tests más estables y rápidos post-fix. |
| **Forge** | **Classify skips minted cheatcode payload** (PR #16204) | forge test/classify ignora payloads de minted cheatcode. Mejora precisión de test classification. |
| **Forge** | **Show fork block on failures** (PR #16179) | `forge test` muestra block de fork en failures. Mejora debugging de fork-based tests (Ronin Saigon fork). |
| **ExpectRevert** | **Match EVM errors in expectRevert** (PR #16294) | `expectRevert` ahora match EVM errors (no solo custom errors). Complementa custom error assertions — útil para revert genéricos de EVM. |
| **Coverage** | **Report file-level free functions** (PR #16098) | Coverage reporta funciones free a nivel de archivo. Mejora coverage accuracy en tests con librerías inline. |

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Breaking** forge-std (SHA bf647bd6) | **"error" → "err"** — Solidity 0.8.35 reserva "error" como keyword futura. forge-std renombra cheatcode `error()` a `err()` (PR #854) | Si tenias tests usando `error(msg)`, cambia a `err(msg)`. Esto es compatibilidad futura con Solidity 0.8.35+ |
| forge-std (SHA bf647bd6) | **SOLC_LATEST bumped a 0.8.35** (PR #854) | CryptoDuels usa `solc_version = "0.8.38"` (ya migrado, Foundry 1.9.0 también usa 0.8.38). Pero nuevos proyectos pueden usar 0.8.35 |
| forge-std (SHA bf647bd6) | **`expectAndMockCall`** — expect revert + mock return en una call (PR #844) | Ideal para tests de VRF mock: verificar que se llama al coordinador y mockear el retorno simultamente |
| forge-std (SHA bf647bd6) | **`console.table(...)`** — tabla formateada en logs (PR #844) | Debug de arrays de addresses o amounts en tests de handlers |
| forge-std (SHA bf647bd6) | **`currentFilePath()`** — retorna ruta del archivo de test actual (PR #844) | Useful para logs contextuales y reporting de tests |
| Foundry nightly | **`minimize broken invariant corpus`** (PR #15854, #15867) | El corpus de invariant tests se minimiza automáticamente cuando un invariant falla — shrinkeo mas rapido |
| Foundry nightly | **`warn on bool invariant returns`** (PR #15853) | Invariant functions que retornan `bool` (en vez de `assert*`) ahora generan warning. Forzar `assert*` |
| Foundry nightly | **`verify external factory deployments`** (PR #15863) | Verificar bytecode de contratos deployados via factory — util para verificar Vault implementacion |
| Foundry nightly | **`preserve revert data when tracing`** (PR #15838) | Revert data se preserva en trace — mejor debugging de test failures |
| Foundry nightly | **`support libraries in verify-bytecode`** (PR #15856) | Biblioteca-linked bytecode ahora soportado en verify |
| Foundry nightly | **`clone proxy implementations`** (PR #15833) | Clone proxy detection — util si CryptoDuels migra a clone factories |
| Foundry nightly | **`Arbitrum transactions replay`** (PR #15877) | Replay de txs de Arbitrum en anvil — util si Ronin tiene compatibilidad futura |
| Foundry nightly | **`speed up bytecode verification`** (PR #15791) | Bytecode verification mas rapida — no impacta tests directamente |
| Best practice | **`workers = "auto"`** (PR #15726) — default desde nightly 2026-07-17 | Ya documentado en foundry.toml config. Comportamiento: usa CPU cores automaticamente |
| Best practice | **`assert_all = true`** default (PR #12587) | Ya documentado. Todas las `invariant_*` evaluadas por run |
| Best practice | **Pin foundryup releases via immutable** | Usar `foundryup --version foundry-v1.8.3` fijo para determinismo en CI — releases son inmutables (PR #14496, v1.8.0+) |
| Foundry nightly | **Storage hooks estabilizados** (PR #16286, merged 2026-08-20) | `registerSloadHook`, `registerSstoreHook`, `registerMappingSstoreHook` pasaron de experimental a stable. Crucial para invariant tests que necesitan leer/monitorear storage slots arbitrarios. Ejemplo: verificar accounting invariant leyendo storage del Vault via hook, no via ghost variables. **CryptoDuels**: si tenías invariant tests con storage hooks experimentales, ya no necesitan `unsafe` flag. |
| Foundry nightly | **`expectDelegateCall(address,bytes)`** (PR #16192, merged 2026-08-14) | Cheatcode para testar calldata ejecutada via `DELEGATECALL`. El tracker de expectations ahora keyea calldata por scheme de llamada (CALL vs DELEGATECALL). **CryptoDuels**: util para tests de UUPS proxy — verificar que `upgradeToAndCall` se ejecuta via delegatecall al implementation. |
| Foundry nightly | **`forge generate` removed** (PR #16242, merged 2026-08-19) | Breaking: command removed despues de deprecation period. **CryptoDuels**: no aplica (no usamos forge generate), pero si tenias scripts que lo usaban, migrar a templates manuales. |
| Foundry nightly | **Preserve fuzz replay runs** (PR #15996, merged 2026-08-03) | Las runs de replay de fallos persistidos NO consumen runs fuzz generados — mayor cobertura en replay de bugs |
| Foundry nightly | **Multi-profile library linking** (PR #16000, merged 2026-08-03) | Librerías compiladas bajo multiples profiles de compilador ya se enlazan correctamente sin colisionar — util si usa profiles named/optimized en foundry.toml |

## Foundry v1.7.1 Stable — Delta post-nightly (update 2026-08-11)

| Área | Novedad | Impacto en CryptoDuels |
|------|---------|------------------------|
| **Stable** | **v1.7.1 releases son inmutables** (PR #14496) | Releases ya no se sobreescriben — pin semver para determinismo total. `foundryup --version foundry-v1.8.3` en CI. |
| **Cheatcode** | **`preserve reverts under expectEmit`** (PR #14619) | Tests de eventos + revert ya no pierden revert data. **Crítico para VRF mock**: si un test usa `expectEmit` + luego revierte, el revert data se preserva. |
| **Cheatcode** | **`--fuzz-seed` efectivo en `forge coverage`** (PR #14610) | Ahora puedes pin seed en `forge coverage --fuzz-seed` para coverage reproducible. |
| **Solc** | **Keyword warning fix para 0.8.35** (PR #14615) | La warning de `error` como keyword futura ya no aparece falsamente. Confirmado compatible. |
| **EVM** | **Reverter-address enforcement for CREATE frames** (PR #14619) | CREATE frames respetan `reverterAddress`. Más preciso en pruebas de clone/factory patterns. |

## Foundry — Delta post-2026-07-21 (update 2026-08-18)

| Phase | Command | Fuzz Runs | Purpose |
|-------|---------|-----------|---------|
| During development | `forge test` | 256 (default) | Fast feedback on every save |
| Before PR | `forge test --fuzz-runs 10000` | 10,000 | Deep fuzz to catch edge cases |
| Before deploy | `forge test --fuzz-runs 100000` | 100,000 | Exhaustive pre-production sweep |
| CI daily | `forge test --fuzz-seed $DAILY_SEED --fuzz-runs 50000` | 50,000 | Reproducible daily regression |

Configure in `foundry.toml` (Foundry 1.8.0 — todos los params relevantes):

```toml
[profile.default]
solc_version = "0.8.38"          # CryptoDuels pinned solc (Foundry 1.9.0 también usa 0.8.38, PR #17743)
evm_version = "prague"           # ADR-0028: Ronin ejecuta AL MENOS Prague (EIP-7685 requestsHash). Osaka no está demostrado: no lo fijes.
dynamic_test_linking = true      # Foundry v1.7+ — recompila menos en cada test

[fuzz]
runs = 10000
seed = "0x1"                     # ⚠️ OBLIGATORIO desde Foundry 1.7+ — random seed por defecto sin esto
max_test_rejects = 65536         # Cuántos vm.assume reject antes de abortar test
show_metrics = true              # Print coverage metrics por fuzz run

[invariant]
runs = 256                       # Number of call sequences
depth = 50                       # Calls per sequence (default 15 is too shallow)
fail_on_revert = false           # true catches unexpected reverts
shrink_run_limit = 5000          # Intentos para shrinkear secuencia que falla
show_metrics = true              # Coverage por handler/selector — debug gold
corpus_dir = "test/corpus"       # Persiste secuencias interesantes (Foundry v1.3+)
workers = "auto"                 # Default desde nightly 2026-07-17 (PR #15726) — usa CPU cores
# check_interval = 10            # Opcional: runs entre checks (Foundry 1.7+ — más frecuente = más rápido)
# max_time_delay = 1 weeks       # Opcional: delay máximo en tiempo para invariants (Foundry 1.7+)
# max_block_delay = 10000        # Opcional: delay máximo en bloques para invariants (Foundry 1.7+)
```

> **Por qué `evm_version = "prague"`**: no es para habilitar EIP-7702 en tests, es paridad
> con la cadena. Ronin ejecuta **al menos** Prague — Saigon block 56,833,230 lleva `requestsHash`
> (EIP-7685) además de los campos blob de Cancun. `osaka` no se puede demostrar desde las
> cabeceras (no añade campo de bloque) y solc 0.8.28 lo rechazaba, así que no se fija.
> Fuente: `docs/adr/0028-solc-0.8.38-and-prague-evm.md`. **No bajes a `cancun`** y no fijes
> `osaka` aunque otra guía de testing lo sugiera: el bytecode que testeas tiene que ser el que
> corre en Ronin, y Osaka quedó descartado por falta de evidencia en ADR-0028.
> Amsterdam (experimental, HH3.11+/Foundry nightly) soporta EIP-7778 y EIP-7928 —
> usa `evm_version = "amsterdam"` solo si necesitas testar esos EIPs.
>
> **El `contracts/foundry.toml` real no es este snippet** — lo que manda el repo es:
> - `isolate = true` (default de 1.8+): cada call de primer nivel en su propio contexto EVM/tx.
> - `via_ir = true` + `optimizer = true` + `optimizer_runs = 200`: paridad con producción (Hardhat).
>   Sin `via_ir` el struct `Duel` de 12 campos rompe el stack.
> - `[invariant] runs = 500, depth = 100, corpus_dir = "foundry/corpus"`; `[fuzz] runs = 10000, seed = "0x1"`.
> - `skip = ["foundry/cheats/FFITests.t.sol"]` + `[profile.ffi]` para los tests con FFI (FFI fuera de CI).
> - Coverage: `pnpm --filter contracts test:coverage` = `forge coverage --report lcov --ir-minimum`.
>   `--ir-minimum` no es opcional: la instrumentación revienta el stack limit del vault incluso con `via_ir`.
>   Los umbrales 95% lines / 90% branches son objetivo, no gate (1.8.3 no tiene `--fail-under` y CI no
>   parsea el LCOV).

## Fuzz Testing Basics

Fuzz tests receive random inputs from the fuzzer. Forge calls the function many times with different values, trying to find inputs that break assertions.

### Writing a Fuzz Test

Prefix with `testFuzz_`. Each parameter gets randomized by the fuzzer.

```solidity
import {Test} from "forge-std/Test.sol";

contract FuzzDepositTest is Test {
    Vault vault;
    MockUSDC usdc;

    function setUp() public {
        usdc = new MockUSDC();
        vault = new Vault(address(usdc));
    }

    function testFuzz_deposit(uint256 amount) public {
        // bound() constrains the range without discarding inputs
        // USDC has 6 decimals — test realistic amounts
        amount = bound(amount, 1, 100_000 * 1e6); // 1 wei to 100k USDC

        address player = makeAddr("player");
        deal(address(usdc), player, amount);

        vm.startPrank(player);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        vm.stopPrank();

        assertEq(vault.balances(player), amount, "Balance must match deposit");
        assertEq(usdc.balanceOf(address(vault)), amount, "Vault USDC must match");
    }
}
```

### bound() vs vm.assume() vs vm.assumeNoRevert()

| Technique | Behavior | Use When |
|-----------|----------|----------|
| `bound(x, min, max)` | Wraps x into [min, max] range | Constraining numeric ranges (preferred) |
| `vm.assume(condition)` | Discards input if false, retries | Filtering non-numeric conditions |
| `vm.assumeNoRevert()` (forge-std v1.10+) | Discards el run actual si la siguiente call revierte | Cuando NO te importa qué inputs hacen revert (function pre-conditions) |

**Anti-pattern**: `vm.assume()` that filters >90% of inputs wastes fuzzer budget. Always prefer `bound()` for numeric ranges.

`vm.assumeNoRevert()` es el patrón moderno (Foundry 2026) para tests donde no quieres
hardcodear las pre-conditions de la función bajo test:

```solidity
function testFuzz_depositValid(uint256 amount) public {
    vm.assumeNoRevert();           // Si vault.deposit reverts, descarta este input
    vault.deposit(amount);          // Solo runs válidos asertan invariants
    assertGt(vault.balances(msg.sender), 0);
}
```

> **Cuidado**: si demasiados runs reviertan, llegarás al límite `max_test_rejects`
> (default 65536) y el test fallará. Sube el límite o estrecha con `bound()`.

```solidity
// BAD: filters most inputs
function testFuzz_bad(uint256 amount) public {
    vm.assume(amount > 1e6 && amount < 100e6); // discards ~99.99% of uint256 space
}

// GOOD: wraps into range
function testFuzz_good(uint256 amount) public {
    amount = bound(amount, 1e6, 100e6); // every input produces a valid test
}
```

### Edge Case Fixtures

Define specific values the fuzzer must include:

```solidity
uint256[] public amountFixtures = [0, 1, 1e6, type(uint96).max];

function testFuzz_withdrawEdgeCases(uint256 idx) public {
    uint256 amount = amountFixtures[bound(idx, 0, amountFixtures.length - 1)];
    // Test with known edge case values
}
```

## Invariant Testing (The Crown Jewel)

Invariant tests define properties that MUST hold regardless of how functions are called. Forge generates random sequences of calls trying to break them. This is **stateful** fuzzing: state from one call carries to the next.

Two dimensions control thoroughness:
- **runs**: Number of random call sequences generated (default 256)
- **depth**: Number of calls per sequence (default 15 — increase to 50+ for production)

### CryptoDuels Critical Invariants

| # | Invariant | Expression |
|---|-----------|------------|
| 1 | **Accounting** | `sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault)` |
| 2 | **InDuel consistency** | `inDuel[player] == true` iff player has an ACTIVE duel |
| 3 | **Fee exactness** | `fee == (2 * entryAmount * feeBps) / 10000` for every resolved duel |
| 4 | **VRF idempotency** | Each duel resolved exactly once by VRF callback |
| 5 | **No double escrow** | Player cannot enter two duels simultaneously |
| 6 | **withdraw/cancel never paused** | `withdraw()` and `cancelDuel()` succeed even when paused |

### Cobertura exigida por GGA en esta suite

- **Mutation ≥ 75% en lógica financiera** (`CryptoDuelsVault`, `GameResolver`): un invariant verde
  sobre código que nadie muta no prueba nada. El repo ya trae los runners:
  `pnpm --filter contracts mutation:vault` y `pnpm --filter contracts mutation:resolver`
  (`contracts/scripts/mutation/cli.ts`, config Gambit por target). Si el PR toca fee split, escrow
  o resolución VRF, esos dos comandos son parte del gate, no un extra.
- **Valor frontera en fee distribution**: el fee es `2 * entryAmount * feeBps / 10_000` con división
  entera y se reparte en tres receivers (`feeReceiverRON`, `feeReceiverTreasury`, `feeReceiverOps`).
  Los casos deben entrar con `bound()`, nunca `vm.assume()`:
  `feeBps ∈ {0, 1, 9999, 10_000}` más el revert por encima de `10_000`;
  `entryAmount ∈ {1, tier max, type(uint96).max}`; y el round-trip
  `feeTotal + payouts == 2 * entryAmount` (ningún wei huérfano por redondeo).
  Base actual: `contracts/foundry/invariant/FeeExactness.t.sol` (`INV3`, `INV3a`).
- **Los 4 invariantes formales tienen archivo**: `AccountingInvariant.t.sol`,
  `InDuelConsistency.t.sol`, `FeeExactness.t.sol`, `VRFIdempotency.t.sol`
  (+ `VRFTransientReentry.t.sol` para EIP-1153). Un invariante nuevo significa un handler nuevo en
  `Handler.t.sol`, no un test suelto: sin `targetContract(handler)` el fuzzer no puede romperlo.

### The Handler Pattern

Direct invariant tests call random contract functions — but real users follow logical sequences (deposit before duel, etc.). A Handler wraps your contract to enforce realistic call ordering, track ghost state, and bound inputs to realistic ranges.

> **Plantilla completa + ghost variable catalog + targetSelector/excludeSender en
> `references/handler-pattern.md`** — cargar bajo demanda al escribir un Handler nuevo.

Esqueleto mínimo:

```solidity
contract VaultHandler is Test {
    Vault public vault;
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor); _; vm.stopPrank();
    }

    function deposit(uint256 amount, uint256 seed) external useActor(seed) {
        amount = bound(amount, 1e6, 10_000e6);
        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }
    // ... withdraw, createDuel, resolveDuel ...
}

contract AccountingInvariantTest is Test {
    function setUp() public {
        // ... deploy ...
        targetContract(address(handler));   // CRITICAL: handler, not vault
    }

    function invariant_accountingBalances() public view {
        assertEq(
            usdc.balanceOf(address(vault)),
            handler.ghost_totalDeposited() - handler.ghost_totalWithdrawn()
        );
    }

    function invariant_callSummary() public view {}  // Forge prints call seq on fail
}
```

### Coverage-Guided Fuzzing (Foundry v1.3+)

Enable corpus persistence to let the fuzzer learn from previous runs:

```toml
[invariant]
corpus_dir = "test/corpus"    # Persist and mutate call sequences
```

The fuzzer stores interesting call sequences and mutates them to find new coverage paths. This significantly improves invariant discovery over pure random generation.

### Reproducible Coverage (Foundry v1.7.1+)

`--fuzz-seed` ahora es efectivo en `forge coverage` (PR #14610). Para coverage reproducible en CI:

```bash
# Mismo seed que fuzz — coverage deterministica
forge coverage --fuzz-seed $DAILY_SEED --report lcov
```

Usa el mismo seed que tu fuzz CI setup para que siempre cubra las mismas ramas.

### Time-Based Invariant Fuzzing (Foundry 1.7+)

Para invariants que dependen de tiempo (ej. timeouts de duelos), Foundry 1.7+ soporta:

```toml
[invariant]
max_time_delay = 1 weeks     # Máximo delay en tiempo entre calls (para testar timeouts)
max_block_delay = 10000      # Máximo delay en bloques entre calls
```

Esto permite al fuzzer generar secuencias donde el tiempo/bloques avanzan significativamente entre calls, probando que invariants se mantienen incluso con grandes saltos temporales.

### Storage Hooks para Invariants (Foundry nightly, estabilizado 2026-08-20)

> **PR #16286** — `registerSloadHook`, `registerSstoreHook`, `registerMappingSstoreHook` pasaron de experimental a stable.
> Los hooks permiton leer storage slots arbitrarios en tiempo de execution durante invariant fuzzing.

```solidity
function setUp() public {
    // ... deploy vault, handler ...
    targetContract(address(handler));

    // Hook para leer balance de un player especifico via storage slot del Vault
    registerSloadHook(
        address(vault),
        function(bytes32 slot, bytes32 value) {
            // Este callback se ejecuta cada vez que se lee `slot`
            // value contiene el valor del storage slot
            // Usar para verificar accounting invariants via storage real, no ghost vars
        }
    );
}
```

**CryptoDuels use case**: En vez de tracking `ghost_totalDeposited` en el handler, usar storage hooks para leer storage slots del Vault directamente. Esto elimina la posibilidad de que el handler mienta y hace el invariant mas confiable. **Nota**: Los hooks siguen clasificados como `unsafe` para scripts (sus callbacks pueden mutar state de simulacion o causar revert).

### UUPS Proxy Testing con `expectDelegateCall` (nightly 2026-08-14)

> **PR #16192** — `vm.expectDelegateCall(address, bytes)` para testar calldata ejecutada via `DELEGATECALL`.

```solidity
function testUUPS_upgradeViaDelegateCall() public {
    // El upgrade de UUPS se ejecuta via delegatecall al implementation
    // expectDelegateCall keyea calldata por scheme de llamada (CALL vs DELEGATECALL)
    expectDelegateCall(
        address(implementation),
        abi.encodeWithSelector(IUUPS.upgradeToAndCall.selector, address(newImpl))
    );

    // La call se ejecuta via delegatecall — se verifica que la calldata match
    vm.prank(owner);
    proxy.upgradeToAndCall(address(newImpl));
}
```

**CryptoDuels use case**: Verificar que `_authorizeUpgrade` y `upgradeToAndCall` se ejecutan correctamente via delegatecall al implementation en el proxy Transparent.

Forge-std (SHA bf647bd6) actualizó la interfaz `Vm` de cheatcodes para coincidir con Foundry nightly (PRs [#872](https://github.com/foundry-rs/forge-std/pull/872), [#883](https://github.com/foundry-rs/forge-std/pull/883)). **No breaking**: es una actualización de mantenimiento, mismo API. Si tus tests usan cheatcodes directamente importando `Vm.sol`, verifica que coincidan.

### stdJson key syntax clarification (forge-std bf647bd6)

PR [#832](https://github.com/foundry-rs/forge-std/pull/832) clarifica que las keys en `stdJson` deben ser strings validos (escape de comillas dobles). No afecta CryptoDuels a menos que uses `stdJson.readXXX` directamente.

## Essential Cheatcodes

| Cheatcode | Use in CryptoDuels | Example |
|-----------|-------------------|---------|
| `vm.prank(addr)` | Impersonate player for single call | `vm.prank(player); vault.deposit(100e6);` |
| `vm.startPrank(addr)` / `vm.stopPrank()` | Multi-call impersonation (operator flow) | Approve + deposit sequence |
| `deal(token, addr, amount)` | Give USDC to test players | `deal(address(usdc), player, 1000e6);` |
| `hoax(addr, value)` | Prank + deal ETH in one call | `hoax(operator, 0.01 ether);` |
| `vm.expectRevert(selector)` | Verify reverts on unauthorized ops | `vm.expectRevert(Vault.InsufficientBalance.selector);` | Foundry 1.8.0+: also matches raw EVM errors, not just custom errors (PR #16294) |
| `vm.expectEmit(t, t, f, t)` | Assert event emission | Check `DuelResolved` event fields |
| `vm.warp(timestamp)` | Advance time for timeout testing | `vm.warp(block.timestamp + 1 hours);` |
| `vm.roll(blockNumber)` | Advance blocks for VRF confirmation | `vm.roll(block.number + 10);` |
| `vm.mockCall(addr, data, ret)` | Mock VRF coordinator response | Mock `requestRandomSeed` return |
| `makeAddr(name)` | Create labeled address | `address player = makeAddr("alice");` |
| `vm.snapshotState()` | Snapshot EVM state for comparison | Verify no-op after double callback |
| `vm.assumeNoRevert()` (v1.10+) | Discards fuzz run if next call reverts | Skip pre-condition violations sin hardcodear bound |
| `vm.setSeed(uint256)` (v1.10+) | Pin RNG seed mid-test for determinismo | Reproducir bugs encontrados por fuzz |
| `vm.randomBytes(uint256)` (v1.10+) | Generate random bytes deterministically | Mock VRF seeds reproducibles |
| `vm.randomBool()` / `vm.randomInt()` (v1.10+) | Reemplazo limpio de `keccak256(abi.encode(..))` | Choices random en handlers |
| `vm.expectPartialRevert(bytes4, address)` (v1.10+) | Expect revert con error en address específica | Verificar que error vino del Vault, no de ERC20 |
| `vm.skip(bool, string)` (v1.10+) | Skip test con razón al log | Skip tests Ronin-only en CI Mainnet |
| `vm.signDelegation(addr, pk)` (EIP-7702) | Firma delegación EOA → contract | Tests si CryptoDuels añade smart accounts |
| `vm.attachDelegation(signed)` (EIP-7702) | Designa next call como tx EIP-7702 | Combina con signDelegation |
| `vm.signAndAttachDelegation(addr, pk)` (EIP-7702) | Firma + attach en un solo paso | Atajo común |
| `expectDelegateCall(addr, data)` (nightly 2026-08-14) | Assert calldata ejecutada via DELEGATECALL | UUPS proxy tests — verificar upgradeToAndCall |
| `registerSloadHook(fn)` (nightly 2026-08-20) | Registrar callback para SLOAD stabilizado | Storage hooks pasaron de experimental a stable. Invariant tests leen storage arbitrario |
| `vm.signP256(pk, digest)` (forge-std bf647bd6) | Firma secp256r1 (passkeys/WebAuthn) | Útil si CryptoDuels integra WebAuthn / social recovery |
| `vm.getSelectors(addr)` (nightly 2026-07-17) | Retorna bytes4[] con todos selectors de un contrato | Debug de handlers y coverage verification |
| `console.table(...)` (forge-std bf647bd6) | Tabla formateada en logs de test | Debug de arrays de addresses/amounts en handlers |
| `currentFilePath()` (forge-std bf647bd6) | Retorna ruta del archivo de test actual | Logs contextuales y reporting de tests |
| `expectAndMockCall(...)` (forge-std bf647bd6) | Expect revert + mock return en una call | Ideal para VRF mock: verificar llamada y mockear retorno simultaneamente |
| `err(msg)` (forge-std bf647bd6) | Renamed from `error()` — Solidity 0.8.35 reserva "error" | Si tenias `error(msg)`, cambia a `err(msg)` para compatibilidad futura |
| `vm.expectDelegateCall(target, data)` (PR #16192) | Expect delegatecall a target con data específica | **Útil para UUPS proxy tests**: verificar que `_authorizeUpgrade` hace delegatecall seguro. |
| `cast events` (PR #16238) | Consulta eventos on-chain desde CLI | Útil para verificar DuelResolved events en Saigon post-deploy. |
| `ffi` typed outputs (PR #16287) | Retorna tipos tipados (uint256, bytes32) en vez de strings | Más seguro para tests que llaman scripts externos (ej. obtener address de deploy). |
| Storage hooks (PR #16286) | Cheatcodes de storage hooks stable | No afecta CryptoDuels actualmente, pero stable para futuros tests avanzados. |
| `Vm.Gas.gasStateUsed` (v1.8.3 / Glamsterdam, PR #16387) | EIP-8037 state-gas reporting | Retorna gas consumido en state operations. Separado de regular gas. **CryptoDuels**: solo útil con `evm_version = "amsterdam"` en el futuro. |
| `vm.getSlotNumber()` (v1.8.3 / Glamsterdam, PR #16784) | EIP-7843 block slot number | Retorna slot number actual del bloque. **CryptoDuels**: no aplica hasta Ronin soporte Glamsterdam. |
| `vm.rollSlot(uint64)` (v1.8.3 / Glamsterdam, PR #16784) | Avanza slot number del bloque | Manipula slot-based block headers. **CryptoDuels**: no aplica hasta Ronin soporte Glamsterdam. |
| `Vm.Gas.gasTotalUsed` (isolate, 1.9.0+) | Gas total BEFORE refunds; `gasRefunded` separado. [HH 3.21.1 #8753](https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.1) | Con `isolate = true` en foundry.toml, leer `gasTotalUsed` da gas before refunds. Para gas neto: `gasTotalUsed - gasRefunded`. |  
| `vm.storeTransient(bytes32, bytes32)` (1.9.0, PR #17655) | Escribe en transient storage slot | Testear EIP-1153 transient storage patterns. |  
| `vm.loadTransient(bytes32)` (1.9.0, PR #17655) | Lee de transient storage slot | Complementa `storeTransient` para verificar values en storage temporal. |  

> **EIP-7702 + Ronin**: Ronin **sí** ejecuta al menos Prague desde la migración a OP Stack
> (2026-05-12; `requestsHash` presente en Saigon 56,833,230 — `docs/adr/0028-solc-0.8.38-and-prague-evm.md`).
> Lo que sigue sin soporte demostrado es **Osaka**, no Prague. Aun así, estos cheatcodes no son
> práctica del repo: ningún test usa delegación EIP-7702 y el producto no tiene smart accounts.
> No los introduzcas sin un ADR. `evm_version = "prague"` se queda por paridad de cadena,
> no por estos cheatcodes.
>
> **Amsterdam (2026-07-21)**: Hardhat 3.11+ soporta experimentalmente Amsterdam (EIP-7778, EIP-7928).
> Foundry nightly también soporta Amsterdam (PR #15682). Si necesitas testar EIP-7702 en un entorno
> compatible, usa `evm_version = "amsterdam"` en foundry.toml o `hardfork: "amsterdam"` en HH3.11+.
>
> **Foundry v1.7.1 — `preserve reverts under expectEmit`** (PR #14619): Tests que combinan
> `expectEmit` con reverts (común en tests VRF donde verificas eventos y luego confirmas state)
> ahora preservan el revert data correctamente. No necesitas workarounds extra.

### Custom Error Assertions

CryptoDuels uses custom errors (no `require` strings). Assert them by selector:

```solidity
// Contract defines: error InsufficientBalance(uint256 requested, uint256 available);
vm.expectRevert(
    abi.encodeWithSelector(Vault.InsufficientBalance.selector, 200e6, 100e6)
);
vault.withdraw(200e6);
```

> **forge-std (bf647bd6) Breaking**: `error()` cheatcode renamed to `err()`.
> Solidity 0.8.35 reserves "error" as a future keyword. If you use
> `error("message")` in tests, update to `err("message")`. The `expectRevert`
> pattern above (custom error selectors) is NOT affected — only the bare
> `error()` cheatcode for simple string assertions.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/vrf-mock-for-testing.md`](references/vrf-mock-for-testing.md): VRF Mock for Testing, Hardhat 3 Integration (GA en 2026), Test File Structure, Anti-Patterns.