---
name: contract-invariant-testing
description: >-
  Property-based and invariant testing for CryptoDuels smart contracts.
  Foundry stateful invariant tests (forge invariant), Echidna property
  testing, Hardhat fuzz integration, testing the 4 formal invariants
  (accounting balance, inDuel consistency, fee exactness, VRF idempotency),
  handler contracts, target selectors, guided vs unguided fuzzing,
  and VRF callback edge case testing.
  Triggers on invariant, fuzz, property-based, Echidna, forge invariant,
  stateful testing, accounting invariant, INV-Accounting, balance check, handler.
trigger: "cuando se implementan invariant tests o property-based tests"
verified: 2026-11-24
version: "2.2.0"
foundry_version: "1.8.3 (CI pin) / 1.10.0 latest"
forge_std_version: "bf647bd6 (= v1.16.2, repo pin) / v1.17.0 latest"
solidity_version: "0.8.38 (repo pin) / 0.8.39 latest"
hardhat_version: "3.22.0 latest / 3.21.2 installed"
echidna_version: "2.4.0 latest (maintenance mode)"
medusa_version: "1.5.1 latest"
scope: contracts
auto_invoke:
  - "Writing invariant or property-based tests"
  - "Testing accounting balance invariants"
  - "Fuzz testing VRF callback edge cases"
  - "Setting up Foundry invariant test suite"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*.t.sol"
    - "contracts/foundry/invariant/**"
    - "contracts/foundry/fuzz/**"
  priority: 80
---

> **Verificado: 2026-11-24** -- Foundry **v1.10.0** es la ultima estable (2026-11-19, https://github.com/foundry-rs/foundry/releases); **el CI y la maquina local corren v1.8.3** (`contracts-tests.yml`: `version: v1.8.3`) — 2 releases de drift. Breaking 1.10.0 relevante para el suite: snapshot fuzzing ON por defecto en invariantes (las campanas reanudan desde el estado anterior), test discovery limitado a `src|test|script` (la raiz del repo es `foundry`), `evm2` sustituye a revm (§3g). Solidity **0.8.39** (2026-11-19, https://github.com/ethereum/solidity/releases) corrige storage corruption en structs recursivos; el repo sigue en **0.8.38** (§3h). forge-std **v1.17.0** sigue siendo el tag latest; el pin del repo `bf647bd6` es **v1.16.2**. Hardhat **3.22.0** sigue siendo la ultima estable (no existe 3.23); el lockfile fija **3.21.2**. Echidna **v2.4.0** y Medusa **v1.5.1** sin cambios.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/invariant-examples.md` -- load only when writing Foundry or Echidna invariant test code
> - `references/medusa-halmos.md` -- load only when configuring Medusa (parallel fuzzer) or Halmos (symbolic execution)
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Contract Invariant Testing -- CryptoDuels

## 1. Why Invariant Testing

Unit tests verify specific execution paths with hand-chosen inputs. Invariant tests verify that a **property holds across ALL possible state sequences** -- the fuzzer generates thousands of randomized call sequences and checks the property after every call.

For a contract holding user funds, unit tests can prove "deposit then withdraw works correctly." Invariant tests prove "no sequence of calls, in any order, with any inputs, can ever break the accounting." That is a categorically stronger guarantee.

The four formal invariants in `docs/product/SECURITY.md` are the primary targets for this test suite.

---

## 2. Fuzz vs. Invariant -- Comparison

| Dimension | Fuzz Test (`testXxx`) | Invariant Test (`invariant_xxx`) |
|-----------|----------------------|----------------------------------|
| Statefulness | Stateless -- state discarded after each call | Stateful -- state persists across the entire call sequence |
| Scope | Single function, random inputs | Random sequence of multiple function calls |
| What it checks | Function-level behavior | System-wide properties after every call |
| Prefix | `test` | `invariant_` |
| Inherits | `Test` | `StdInvariant, Test` |
| Setup | Standard | Requires `targetContract(...)` |
| Config key | `[fuzz]` | `[invariant]` |
| Best for | Edge-case inputs on pure/view functions | Protocol-wide rules (accounting, state machines) |
| Calls per campaign | `runs` | `runs x depth` |

Use fuzz for individual functions; use invariant for cross-function, cross-state system correctness.

---

## 3. CryptoDuels Formal Invariants

Source of truth: `docs/product/SECURITY.md` §«Invariantes del Contrato» (normative) + the NatSpec header of `contracts/CryptoDuelsVault.sol` line 18 and `contracts/CryptoDuelsVaultIntents.sol` line 14. Both spell the same accounting identity; if the skill and the contract disagree, the contract wins.

| # | ID (normativo) | Condition | Solidity Assertion |
|---|----------------|-----------|-------------------|
| 1 | `INV-Accounting` | `sum(balances[]) + totalEscrow + sum(accumulatedFees[uniq receivers]) == USDC.balanceOf(vault)` | `assertEq(sumBalances + vault.totalEscrow() + sumFees, usdc.balanceOf(address(vault)))` |
| 2 | `INV-InDuel` | `inDuel[p] == true` iff `p` participa en un duelo `ACTIVE`; nunca dos simultaneos | `assertEq(vault.inDuel(p), hasActiveDuel(p))` |
| 3 | `INV-FeeExactness` | `fee == (pot * feeBpsAtMatch) / 10_000` con floor; `prize = pot - fee`; split 20/20/60 con resto a `feeOps` | `assertEq(vault.accumulatedFees(r) , ghost_expectedFees(r))` |
| 4 | `INV-VRFIdempotency` | el callback solo entra por `rawFulfillRandomSeed` del coordinator y exige `duel.status == ACTIVE`; duplicados/tardios son no-op | callback duplicado deja estado y accounting intactos |

Tres correcciones sobre la version anterior de esta tabla, todas verificadas en codigo:

1. **`accumulatedFees` es parte de la identidad contable.** Los fees usan pull pattern (`accumulatedFees[receiver]`, `CryptoDuelsVaultAdmin.sol:141`) y se reclaman con `claimFees`; el USDC sigue en el vault hasta el claim. Una asercion que compare solo `sum(balances) + escrows` falla en cuanto existe un fee devengado. Es la forma que hoy usa `foundry/invariant/AccountingInvariant.t.sol` (asserta `sumBalances == vaultBalance`), mas estricta que la identidad normativa: solo se sostiene mientras el handler no cree escrows. Canonizar el assert completo es la correccion pendiente; con miles de duelos concurrentes hay fees devengados por resolucion, asi que la forma estricta no puede aguantar carga real.
2. **El fee se calcula con el snapshot `feeBpsAtMatch`**, no con `tiers[tier].feeBps` (`_matchedFeeBps`, `CryptoDuelsVaultAdmin.sol:90`). Un `setTier` del admin mientras hay duelos en vuelo no cambia el fee de esos duelos. Un invariante 3 que lea el tier actual rompe en produccion bajo cualquier cambio de tier con duelos activos.
3. **El fee se parte 20/20/60** (`_distributeFee`, `CryptoDuelsVaultSkill.sol:176`): `feeRON = fee * 2_000 / 10_000`, `feeTreasury = feeRON`, `feeOps = fee - feeRON - feeTreasury` (el resto, no un 60% redondeado). El invariante debe sumar los tres receivers **deduplicados** — `feeReceiverRON`/`Treasury` son inmutables, `feeReceiverOps` es mutable y puede colisionar.

All four must be asserted in `invariant_` functions that run after every fuzzer call. `docs/product/SECURITY.md` lleva ademas `INV-StructFieldsAlignment` y `INV-NoDraw`; no son invariantes contables y los cubren `solidity-testing` (centinela `DUEL_FIELD`) y los tests de expiracion, no esta skill.

---

## 3.0 Rutas reales del repo (antes de escribir un solo test)

La raiz de tests de Foundry **no es `test/`**: `contracts/foundry.toml` declara `test = "foundry"`. Los comandos y rutas que importan:

| Lo que hay | Ruta real |
|---|---|
| Suites de invariantes | `contracts/foundry/invariant/*.t.sol` |
| Fuzz stateless | `contracts/foundry/fuzz/*.t.sol` |
| Mocks (`MockUSDC`, `MockVRFCoordinator`, `MockGameResolver`) | `contracts/foundry/mocks/` |
| Corpus de invariantes | `contracts/foundry/corpus/` (`corpus_dir`) |
| Harness compartido | `foundry/invariant/VaultInvariantBase.t.sol` (`_deployVaultCore`) |

```bash
cd contracts
forge test                                   # lo que corre el CI: todo el arbol foundry/
forge test --match-path "foundry/invariant/**" # solo invariantes
forge test --match-contract AccountingInvariantTest -vv
```

No existe `contracts/test/invariant/` ni `contracts/test/fuzz/`: `contracts/test/` es la suite de Hardhat/viem (`.test.ts`). `forge test --match-path "test/invariant/**"` no matchea nada y termina en verde sin haber ejecutado un invariante — fallo silencioso, no error.

Ademas, `VaultInvariantBase._deployVaultCore()` ya despliega el vault **detras de un `ERC1967Proxy` UUPS** con `initialize()` (`CryptoDuelsVaultSkill.initialize`), el tier de test (`setTier(1, 100e6, 200, true)`) y `OPERATOR_ROLE` al handler. Un `setUp` nuevo debe llamar a `_deployVaultCore()` en lugar de redeployar: replicar el deploy a mano es como se desincronizan storage layout y firmas de `initialize()` entre cinco copias.

## 3a. Breaking -- Unresolved Imports Fail Compilation

Foundry v1.8.1 **falla** compilation con imports no resueltos (#12848) -- antes ignoraba silenciosamente. Invariant test suites que usan `forge-std` o mocks: verificar remappings en `foundry.toml` y que los mocks existan.

Si el suite tiene imports de contratos eliminados (ej. mocks), el compile fallara.

---

## 3b. copyStorage / setArbitraryStorage Marcados Unsafe (v1.7.1+)

Foundry v1.7.1+ marca `copyStorage` y `setArbitraryStorage` como `unsafe` (#13882): siguen funcionando y emiten warning. Los invariantes de CryptoDuels no los usan — el harness lee estado real (`vault.totalEscrow()`, `vault.accumulatedFees()`) y ghosts acumulativos en el handler (S5). Si un test intermedio los usa para snapshotear estado, sustituirlo por lectura explicita de cada variable. Detalle: `references/foundry-notes.md`.

---

## 3c. forge-std v1.16.1 -- `error()` a `err()` (Solidity 0.8.35)

Solidity 0.8.35 reserva `error` como keyword: forge-std v1.16.1 renombro el cheatcode `error()` a `err()` (#854). Si un handler o invariante aun usa `error(...)`, cambia a `err(...)`. `vm.expectRevert()` no cambia de nombre. El repo compila con 0.8.38, asi que `err()` es la unica forma valida.

---

## 3d. Breaking -- `env` / `envOr` Revert on Malformed Values (v1.8.5)

Desde **v1.8.5**, `env` y `envOr` **revientan** con valores malformados en vez de caer al default ([#16924](https://github.com/foundry-rs/foundry/releases/tag/v1.8.5)). Para perfiles que leen `FOUNDRY_*`:

```solidity
// v1.8.4 y antes: default silencioso. v1.8.5+: revierte si el valor no es uint256 valido
try vm.envUint("FOUNDRY_INVARIANT_DEPTH") returns (uint256 d) { depth = d; }
catch { depth = 100; }
```

**Impacto CryptoDuels:** si el CI exporta `FOUNDRY_INVARIANT_*` o `FOUNDRY_FUZZ_SEED`, los valores deben ser decimales validos o el test revierte antes de fuzzear. Con `seed = "0x1"` fijado en `foundry.toml`, un `FOUNDRY_FUZZ_SEED` vacio en el runner ya no cae al default.

---

## 3e. forge-std v1.17.0 -- `gasStateUsed`, StdStorage Fixes, New Cheatcodes

forge-std **v1.17.0** (2026-09-30, https://github.com/foundry-rs/forge-std/releases/tag/v1.17.0):

- **`Vm.Gas` gana `gasStateUsed`** (breaking si inicializas el struct a mano): `Vm.Gas({gasConsumed: 0, gasCovered: 0, gasRefunded: 0, gasStateUsed: 0})`. Requiere Foundry >= 1.8.3.
- **StdStorage:** lecturas de short strings/`bytes` y slots `int<256` ya son fiables — menos falsos positivos al apuntar a ghosts del handler.
- **Cheatcodes nuevos:** `StdSecp256k1`, `Vm::slotNumber()` (EIP-7843), helper `eth_getProof`, helpers JSON/FFI.
- **`Vm::slotNumber()` — aviso:** depende del hardfork; en EVM pre-Amsterdam no existe `block.slotnum`. El repo compila con `evm_version = "prague"` (ADR-0028) y Ronin es OP Stack, no Amsterdam: no lo uses aqui.
- **Chain config-only mode:** algunas configuraciones de cadena pasan a read-only.

### Repo pin note: bf647bd6 is pre-v1.17.0

El repo fija forge-std al SHA **bf647bd6** en `contracts/package.json` (`github:foundry-rs/forge-std#bf647bd6...`), que corresponde a **v1.16.2** (2026-06-30, https://github.com/foundry-rs/forge-std/tags): dos tags atras de v1.17.0. Ese pin no incluye lo anterior. **No tocar `foundry.toml` ni `package.json` desde esta skill:** el bump del pin es tarea de infraestructura y va en el mismo commit que la revision de remappings (`libs = ["../node_modules", ...]` resuelve forge-std desde node_modules; no hay submódulos, asi que `forge reinit` no aplica).

---

## 3f. Breaking -- Foundry v1.9.0 (2026-11-02)

Foundry **v1.9.0** es estable ([release](https://github.com/foundry-rs/foundry/releases/tag/v1.9.0)); el CI sigue en v1.8.3 (ver §3g). Lo que toca al suite de invariantes:

| Cambio | Impacto CryptoDuels |
|---|---|
| solc default 0.8.28 → 0.8.38 (#17743) | El repo ya usa 0.8.38: sin acción |
| Gas snapshots a regenerar (#17732) | `forge snapshot --reset` al subir; las `assertEq` no cambian |
| `vm.getRecordedLogs` no devuelve logs de llamadas revertidas (#17866) | Tests de VRF idempotencia (S6): usar `vm.expectRevert` directamente |
| `gasTotalUsed` (isolate) excluye refunds; flamegraph/evm-profile igual (#17728) | Solo números de gas |
| `--debug` abre SolDB; remappings relativos al root cambian metadatos del bytecode (#17507) | Infra |

Detalle completo (SolDB, `forge properties`/`forge exploit`, fork reuse, transient storage, `--report gaps`): `references/foundry-notes.md` §«Foundry v1.9.0».

---

## 3g. Breaking -- Foundry v1.10.0 (2026-11-19) -- el pin de CI no ha llegado

Foundry **v1.10.0** es la ultima estable (2026-11-19, [release](https://github.com/foundry-rs/foundry/releases)); el CI y la maquina local corren **v1.8.3** — 2 releases de drift. No escribir tests que dependan de comportamiento de 1.10.0: pasan local y fallan en CI (o al reves) hasta que infra suba el pin. Lo que afecta directamente al suite de invariantes:

- **Snapshot fuzzing ON por defecto en invariantes.** La campana reanuda desde el estado de campanas anteriores en vez de empezar limpio desde `setUp()`. Handlers y invariantes que asumen estado fresco (`invariant_accountingBalance`, `invariant_vrfIdempotency` — INV-Accounting e INV-VRFIdempotency) pueden fallar con estado residual, o ocultar fallos reales. Al subir el pin: validar cada suite con corpus limpio y, si un handler no es idempotente, desactivarlo en `[invariant]`.
- **Test discovery solo en suites bajo `src|test|script`.** La raiz de tests del repo es `foundry` (`test = "foundry"` en `foundry.toml`): verificar que `forge test --match-path "foundry/invariant/**"` sigue discovering el suite antes de subir el pin — terminar en verde sin ejecutar un invariante es el fallo silencioso conocido de este repo (§3.0).
- **`evm2` sustituye a revm:** regenerar gas snapshots.
- **`vm.setArbitraryStorage` deja los slots frios** (sin gas).
- **Halting call bajo `vm.expectRevert` consume todo el gas forwarding** (salvo en isolate): los checks de revert con sensibilidad a gas en el handler pueden comportarse distinto.

Novedades sin breaking: counterexamples minimizados en fuzz/invariant fallidos (#18195), `invariant.call_gas_limit`, `forge equivalence`. El libro oficial de Foundry se mudó de `book.getfoundry.sh` a `www.getfoundry.sh/reference/` (las redirecciones siguen vivas).

---

## 3h. Solidity 0.8.39 (2026-11-19) -- fix de storage corruption; el repo sigue en 0.8.38

Solidity **0.8.39** (2026-11-19, [release](https://github.com/ethereum/solidity/releases)) corrige un **bug de seguridad**: storage corruption al sobreescribir (copy) un struct recursivo en storage — ahora hay runtime overlap check. Ademas: fix de tuple assignments y warnings para los limites de tamano de codigo EVM Amsterdam (64 KiB runtime / 128 KiB initcode, EIP-7954).

**Impacto CryptoDuels:** el repo pinnea **0.8.38** (`solc_version` en `foundry.toml` y `hardhat.config.ts`, ADR-0028), asi que el vault sigue expuesto a este bug mientras no se suba el pin. Antes del bump, revisar en `CryptoDuelsVault*.sol` las asignaciones de structs anidados en storage (el `struct Duel` de 12 campos, la config de tiers). El bump es de infraestructura y pasa por `pnpm --filter contracts storage:check` + `pnpm check:abi-parity`.

**Movida de org:** `github.com/ethereum/solidity` redirige ahora a `github.com/argotorg/solidity`; actualizar links directos del repo.

---

## 4. Foundry Invariant Testing

Foundry is the primary tool. Install Forge and add a `foundry.toml` to `contracts/`.

### How it works

1. Forge deploys the contracts in `setUp()`.
2. For each **run**, Forge generates a sequence of up to **depth** random function calls on the `targetContract`.
3. After every call, all `invariant_*` functions are checked.
4. If any assertion fails, Forge prints the minimal call sequence that reproduces the failure (shrinking).

### `foundry.toml` -- `[invariant]` section

Lo que hay hoy en `contracts/foundry.toml` (no inventar otra cosa; `pnpm --filter contracts exec forge config` lo confirma):

```toml
[profile.default]
src        = "contracts"
test       = "foundry"          # NO "test" — contracts/test es la suite de Hardhat
out        = "out-foundry"
solc_version = "0.8.38"
evm_version  = "prague"         # ADR-0028: Ronin no es Amsterdam
via_ir     = true               # paridad con hardhat.config.ts; el legacy pipeline desborda el stack
optimizer  = true
optimizer_runs = 200
libs       = ["../node_modules", "node_modules", "lib"]
isolate    = true               # default desde 1.8.0, explicito aqui

[invariant]
runs      = 500
depth     = 100
fail_on_revert = false          # valor actual del repo, ver nota
shrink_run_limit = 5000
show_metrics = true
corpus_dir = "foundry/corpus"   # no "cache/invariant-corpus"

[fuzz]
runs = 10000
seed = "0x1"                    # determinista: 1.7+ usa seed aleatorio por defecto
max_test_rejects = 65536
```

Set `fail_on_revert = true` once handler bounds all inputs. Notes: `assert_all = true` evalua todas las `invariant_*` por run (#12587), `check_interval = 2` es la sweet spot para CryptoDuels (#13133), workers `auto` usa todos los cores (#15726).

**Estado real y su coste:** el repo tiene `fail_on_revert = false`. Con ese valor, un handler que revierte se descarta en silencio y la campana sigue: no hay error, no hay aviso, y los invariantes se evaluan sobre secuencias mas cortas de lo que sugiere `runs x depth`. Si el handler llama a `createDuel{value: VRF_FEE}` y la cuenta no tiene ETH para el fee de VRF, esa rama nunca se ejerce y ningun invariante de escrow la ve. Regla practica: cada funcion del handler debe salir por `return` con precondiciones no cumplidas (patron que ya usa `Handler.t.sol`) y solo llamar al vault cuando la precondicion se cumple; entonces `fail_on_revert = true` es seguro y la unica forma de detectar que una rama se perdio.

### Gas Snapshot Changes in v1.8.3

v1.8.3 changed gas accounting for isolated tests with refunds ([#16864](https://github.com/foundry-rs/foundry/pull/16864), [#16442](https://github.com/foundry-rs/foundry/pull/16442), [#16490](https://github.com/foundry-rs/foundry/pull/16490)). If invariant tests use `startSnapshotGas`/`stopSnapshotGas` with refunding calls, **whole-test `forge snapshot` totals may differ from v1.8.1 baselines**. Review differences before regenerating affected baselines.

No change to invariant logic or assertions — only gas measurement numbers differ. Invariant `assertEq()` calls are unaffected.

### Invariant Failure Replay — Full Persistence (v1.8.4)

Foundry **v1.8.4** added full invariant failure replay for persisted failures ([#16953](https://github.com/foundry-rs/foundry/releases/tag/v1.8.4)). Previously, invariant failures that were written to the corpus were not fully replayable in CI. Now:

- Corpus entries from failed invariant runs are preserved
- CI can deterministically replay the exact failing sequence
- Combined with `corpus_dir = "foundry/corpus"`, this enables reproducible CI runs

```bash
# v1.8.4+ — run invariant tests with corpus replay
forge test --match-path "foundry/invariant/**" -vv
# If failure found, it's automatically replayable from corpus
ls -la foundry/corpus  # should contain failure sequences
```

This improves CI determinism significantly — invariant failures found in dev can now be reliably reproduced in CI without guessing the fuzz seed.

### `targetContract` / `targetSelector`

`targetContract(address(handler))` or selective `targetSelector(FuzzSelector{ addr, selectors })`. Never target the Vault directly -- calls go through the handler which enforces preconditions.

---

## 5. Handler Contract Pattern

The handler is the key architectural element. Without it, the fuzzer calls functions with arbitrary inputs that revert immediately (wrong approval amount, address(0) player, etc.), wasting 99%+ of runs.

The handler wraps Vault calls with:
- **Bounded inputs** via `bound(x, min, max)`
- **Actor management** -- multiple realistic players via `vm.startPrank`
- **Ghost variables** -- tracking expected state for use in invariant assertions
- **Precondition enforcement** -- mint USDC, approve, check eligibility before calling

```solidity
contract VaultHandler is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;

    // Ghost variables -- track expected state. Solo acumulativos: lo que el
    // contrato ya expone (totalEscrow, accumulatedFees) se lee del contrato.
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_expectedFees;

    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    // El harness real inyecta las dependencias despues del constructor
    // (VaultInvariantBase._deployVaultCore): el handler se despliega primero y
    // luego recibe vault/usdc/vrf, porque el vault necesita el proxy ERC1967 y
    // el handler necesita OPERATOR_ROLE sobre el vault ya inicializado.
    function setUpState(CryptoDuelsVault _vault, MockUSDC _usdc, MockVRFCoordinator _vrf) external {
        vault = _vault; usdc = _usdc; mockVRF = _vrf;
    }

    constructor() {
        for (uint256 i = 0; i < 8; i++) {           // 8 actores: 2+ concurrentes por tier
            actors.push(makeAddr(string(abi.encode("player", i))));
        }
    }

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        amount = bound(amount, 1e6, 10_000e6); // 1 USDC to 10,000 USDC (6 decimales)
        usdc.mint(currentActor, amount);
        usdc.approve(address(vault), amount);   // approve EXACTA, nunca MaxUint256
        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }
    // ... withdraw, createDuel, fulfillVrfNext, fulfillVrfTwice, reentryAttack
}
```

El handler necesita `OPERATOR_ROLE` en el vault para `createDuel` (ADR-0022: el operator no participa en el camino normal del duelo, solo break-glass y creacion; la liquidacion de skill duels es de `ATTESTOR_ROLE`). Sin ese `grantRole` en el `setUp`, `createDuel` revierte y — con `fail_on_revert = false` — la rama de escrow desaparece de la campana sin avisar. Con miles de duelos concurrentes en produccion, el escrow es justo la mitad del invariante 1 que se pierde.

Full handler and invariant test in `references/invariant-examples.md`.

---

## 6. CryptoDuels Invariant Suite Structure

### `invariant_accountingBalance`

Forma canonica (identidad completa: balances + escrow + fees devengados). Es la que asserta `foundry/invariant/VRFIdempotency.t.sol` y la que declara el NatSpec del vault:

```solidity
function invariant_accountingBalance() public view {
    address[] memory players = handler.getActors();
    uint256 sumBalances;
    for (uint256 i = 0; i < players.length; i++) {
        sumBalances += vault.balances(players[i]);
    }

    // Fees devengados (pull pattern): USDC sigue en el vault hasta claimFees().
    // Deduplicar: feeReceiverOps es mutable y puede colisionar con RON/Treasury.
    uint256 sumFees;
    address[3] memory raw = [vault.feeReceiverRON(), vault.feeReceiverTreasury(), vault.feeReceiverOps()];
    for (uint256 i = 0; i < 3; i++) {
        bool dup;
        for (uint256 j = 0; j < i; j++) if (raw[i] == raw[j]) dup = true;
        if (!dup) sumFees += vault.accumulatedFees(raw[i]);
    }

    assertEq(sumBalances + vault.totalEscrow() + sumFees, usdc.balanceOf(address(vault)), "INV1");
}
```

`totalEscrow` y `accumulatedFees` son getters publicos (`CryptoDuelsVaultAdmin.sol:140-141`): leelos del contrato en vez de acumularlos en un ghost. Un ghost de escrow que se desincronice hace fallar el invariante por el ghost, no por el contrato — y con `fail_on_revert = false` ese falso positivo se investiga tarde.

### `invariant_inDuelConsistency`

El harness real no puede inventarse `hasActiveDuel(player)`: lo deriva del estado on-chain. Ojo con la **tupla de 12 campos** del `struct Duel` (`INV-StructFieldsAlignment`): desestructurar de menos compila y lee el campo equivocado.

```solidity
function invariant_inDuelConsistency() public view {
    address[] memory players = handler.getActors();
    for (uint256 i = 0; i < players.length; i++) {
        address player = players[i];
        bool hasActive;
        uint256 total = vault.duelCounter();
        for (uint256 d = 1; d <= total && !hasActive; d++) {
            (address p1, address p2, , , , DuelStatus st, , , , , , ) = vault.duels(d);
            if (st == DuelStatus.ACTIVE && (p1 == player || p2 == player)) hasActive = true;
        }
        assertEq(vault.inDuel(player), hasActive, "INV2: inDuel inconsistent");
    }
}
```

Coste real: O(actores x duelos) por check. Con `check_interval = 2` y `duelCounter` creciendo a lo largo de la campana, esto es el check mas caro del suite. Si la campana se hace lenta con miles de duelos, acotar con un índice de duelos activos en el handler en vez de escanear historia completa — el invariante no cambia, solo el coste.

### `invariant_feeExactness`

Dos asserts, no uno: el de igualdad solo vale si el ghost se incrementa de verdad en la ruta de resolucion; el de cota superior vale siempre y es el que detecta extraccion de fees.

```solidity
function invariant_feeExactness() public view {
    // Ghost incrementado en handler.resolve()/fulfill(): si nadie lo incrementa,
    // esto compara 0 == 0 y pasa para siempre (invariante vacio).
    uint256 actual = vault.accumulatedFees(vault.feeReceiverRON())
                   + vault.accumulatedFees(vault.feeReceiverTreasury())
                   + vault.accumulatedFees(vault.feeReceiverOps());
    assertEq(actual, handler.ghost_expectedFees(), "INV3: fee mismatch");
}

function invariant_feeNoOverflow() public view {                        // cota que siempre muerde
    uint256 expected;
    uint256 total = vault.duelCounter();
    for (uint256 id = 1; id <= total; id++) {
        (,, uint256 amount, , uint8 tier, DuelStatus st, , , , , , ) = vault.duels(id);
        if (st == DuelStatus.RESOLVED) {
            (, uint16 feeBps,) = vault.tiers(tier);
            expected += (amount * 2 * feeBps) / 10_000;
        }
    }
    uint256 actual = vault.accumulatedFees(vault.feeReceiverRON())
                   + vault.accumulatedFees(vault.feeReceiverTreasury())
                   + vault.accumulatedFees(vault.feeReceiverOps());
    assertLe(actual, expected, "INV3a: fees exceed tier bps");   // <=, no ==: claimFees() pone a cero
}
```

Con duelos resueltos de por medio, `actual < expected` es legitimo (alguien reclamó), por eso la igualdad exacta exige leer el valor **antes** de cualquier claim o acumular el ghost por resolucion. El `<=` no tiene ese problema y es el que sobrevive a miles de duelos concurrentes con claims intercalados.

### `invariant_vrfIdempotency`

El assert real es la identidad contable **despues** de cualquier callback (incluido el duplicado), no un delta que el handler acumula a mano:

```solidity
function invariant_vrfIdempotency() public view {
    uint256 internalFunds;
    address[] memory players = handler.getActors();
    for (uint256 i = 0; i < players.length; i++) internalFunds += vault.balances(players[i]);
    internalFunds += vault.totalEscrow();
    // + accumulatedFees de los receivers deduplicados
    assertEq(internalFunds + sumFees, usdc.balanceOf(address(vault)), "INV4: callback broke accounting");
}
```

Dos avisos que cuestan caro en revision:

1. La idempotencia la da el **vault** (`duel.status != ACTIVE` en `_settleDuel`, que revierte `DuelNotSettleable`), no el dedupe del mock (`_alreadyFulfilled`). Si el invariante solo pasa porque el mock bloquea el segundo callback, no prueba nada del contrato.
2. `invariant_vrfResolvesToResolved` (el segundo check del suite real) cierra el hueco inverso: todo duelo con `vrfRequestHash != 0` debe estar `RESOLVED` o `CANCELLED`. Un duelo que quedo `ACTIVE` con request abierto es un inDuel colgado y un escrow congelado.

Full implementations for accounting balance and inDuel consistency in `references/invariant-examples.md`.

---

## 7. Echidna (Maintenance Mode)

Echidna (Trail of Bits) is a property-based fuzzer written in Haskell with coverage-guided mutation and a Slither-fed seed dictionary. **Status as of 2026-11**: in maintenance -- Trail of Bits has shifted active development to Medusa (see S7b). Use Echidna only if your audit pipeline already depends on it; new projects should default to Medusa.

**When Echidna still fits:**
- Existing audit pipeline already uses `crytic-compile` + `echidna.yaml` and migration cost is high
- Need `dappfoundry` mode to run `invariant_*` Foundry tests through the Echidna engine
- Long multi-week campaigns where Echidna mature shrinking is more reliable than Medusa incipient sequence shrinking
- Last release: **`v2.4.0`** (2026-11-04 -- MCP server experimental, hevm symbolic improvements; ver S7a)

### Echidna v2.4.0 -- Latest Release (2026-11-04)

Full changelog: [v2.3.3...v2.4.0](https://github.com/crytic/echidna/compare/v2.3.3...v2.4.0). Release notes: https://github.com/crytic/echidna/releases/tag/v2.4.0

| Change | Issue/PR | Impact CryptoDuels |
|--------|----------|-------------------|
| **MCP server (`--server`) experimental** | [#1607](https://github.com/crytic/echidna/pull/1607) | Inspeccionar cobertura y fallos de una campana viva desde un cliente MCP. Util para triage post-CI; APIs aun inestables. |
| **hevm simbolico: aritmetica abstracta** | [#1639](https://github.com/crytic/echidna/pull/1639) | `mulDiv` con redondeo (fee) es justo el caso que antes exigia bitvectors caros. |
| **`symExecSolverMemory` default 1024→16384 MB** | [#1642](https://github.com/crytic/echidna/pull/1642) | Consultas grandes al solver dejan de morir por memoria; cuidado con la RAM del runner en CI. |
| **Mejor compatibilidad Foundry** (nombres `invariant_*`, `expectRevert`, seleccion de tests stateless) | v2.4.0 | `dappfoundry` mode deja de tropezar con nombres de invariantes. |
| **`--server` sirve MCP, no SSE** | v2.4.0 | **BREAKING** si algo parsea el SSE anterior. |
| **Seed fijo + timeout ya no se combinan** | v2.4.0 | **BREAKING para CI:** un campaign con `--seed` fijo y `--timeout` falla. Acotar con `testLimit`/`--test-limit`. |

**v2.3.0 breaking (2025-12-15):** Etheno integration, gas estimation, and concolic execution removed. None affect CryptoDuels. [Full changelog](https://github.com/crytic/echidna/releases/tag/v2.3.0).

**Property naming:** `echidna_` prefix, no arguments, returns `bool`.

> **Nota:** Foundry emite alerta si `invariant_*` o `echidna_*` retorna `bool`. Migrar a `assertEq()` si usas `dappfoundry`.

**`echidna.yaml` config:**

```yaml
testMode: "property"
testLimit: 100000
seqLen: 100
corpusDir: "echidna-corpus"
coverage: true
excludeViewPure: true         # v2.3.3+ (sigue existiendo en 2.4.0)
```

## 7b. Medusa (Successor -- 2026 Standard)

**Medusa** (Trail of Bits, Go-based) is the parallelized successor to Echidna. **5-7x faster** on equivalent hardware via parallel workers + coverage guidance. Recommended primary fuzzer for new audit pipelines since 2026-03-10. Stable at **v1.5.1**.

The same `VaultHandler` from S5 works directly. Medusa interprets `targetContracts` like Foundry `targetContract(address)`, runs `echidna_`-prefixed properties unchanged, and adds an `optimizationTesting` mode (find inputs that maximize a numeric return -- useful for adversarial fee/escrow extraction). In the 2026 Cyfrin/devdacian benchmark (8 real-exploit patterns), Medusa scored **8/8** -- the only tool to catch the precision-loss accumulation bug.

**Key differentiators vs. Echidna:** parallel workers, persistent on-disk corpus (`corpusDirectory`), `optimizationTesting` (Medusa-only), JSON config, `assert*` cheatcodes (v1.5.1 -- assertEq/assertGte paridad con forge-std).

**Run:** `medusa fuzz --config medusa.json`

Full `medusa.json` config, Echidna->Medusa mapping table, optimization-test pattern, and CI workflow in `references/medusa-halmos.md` S1.

---

## 7c. Halmos (Symbolic -- Bug Absence Proof)

**Halmos** (a16z) is a symbolic execution tool for Solidity -- *complementary* for fuzzers. Fuzzers prove bug **presence** (find one counterexample); Halmos proves **absence** within bounded transaction depth.

**Strengths for CryptoDuels:** reuses Foundry test files (`check_*` prefix), catches precision-loss bugs fuzzers miss.
**Limitations:** stateful invariants need workaround, slow (practical depth ~5-10 trxs), loops with symbolic bounds explode -- keep handler loops bounded (S5).

**Invariant 3 (fee exactness) is Halmos sweet spot** -- symbolic precision-loss proof.

**Run:** `halmos --contract VaultHalmosTest`

Full `check_*` examples and pre-deploy CI workflow in `references/medusa-halmos.md` S2.

---

## 7d. Tooling Decision Matrix (2026)

| Tool | Strength | CryptoDuels Role |
|------|----------|------------------|
| **Foundry `forge invariant`** | Native handler/ghost ergonomics, fast iteration | **Primary** -- all 4 invariants, dev loop |
| **Foundry `forge test --symbolic`** | Symbolic stateful invariant paths (opt-in flag, Z3) | **Complement** -- precision-loss in invariants 1+3 |
| **Foundry `forge test --mutate`** | Mutation testing -- validates test suite catches bugs | **Audit complement** -- validates invariant test quality |
| **Foundry `forge fuzz`** | Corpus replay (`replay`), inspeccion (`show`), minimizado (`cmin`/`tmin`) | **Debug tool** -- reproduce + minimize invariant failures |
| **Medusa v1.5.1** | Parallel coverage-guided fuzzing, deeper campaigns | **Audit gate** -- overnight/CI campaigns, replaces Echidna |
| **Halmos** | Symbolic execution, proves bug absence | **Pre-audit gate** -- invariant 3 (fee math precision) |
| Echidna `2.4.0` | Mature Haskell engine, `dappfoundry` mode | Optional -- only if pipeline already integrated |
| Certora | Industrial formal verification | Out of scope for solo MVP |
| **Recon / create-chimera-app** | Unified scaffold running Foundry+Echidna+Medusa+Halmos | **Recommended starter** for new invariant repos |

**CryptoDuels strategy:** Foundry `forge invariant` primary in dev. `forge test --symbolic` complement for precision-loss. Medusa nightly in CI on `main`. Halmos as pre-deploy gate for fee/accounting math. Skip Echidna unless we hit a Medusa regression. No existe un subcomando `forge symbolic`: el entrypoint es `forge test --symbolic` (verificado contra `forge 1.8.3 --help`).

---

## 8. Hardhat + Foundry Hybrid

CryptoDuels uses Hardhat as the primary toolchain (deploy scripts, `hardhat-deploy`, Saigon testnet). Foundry handles invariant/fuzz testing exclusively.

**Integration approach:** Foundry tests live in `contracts/foundry/invariant/` and `contracts/foundry/fuzz/` (`test = "foundry"` in `foundry.toml`). They share the same Solidity source files via `foundry.toml` remappings.

```toml
# contracts/foundry.toml
[profile.default]
src      = "contracts"
test     = "test"
out      = "out-foundry"
libs     = ["node_modules", "lib"]
remappings = [
    "@openzeppelin/=node_modules/@openzeppelin/",
]

[invariant]
runs  = 500
depth = 100
fail_on_revert = true
```

Run invariant tests: `forge test --match-path "foundry/invariant/**"` (o `forge test` a secas, que es lo que corre el CI).
Run alongside Hardhat: `forge test` ya es un step de `.github/workflows/contracts-tests.yml` (despues de `pnpm exec turbo run test --filter=./contracts`, que es Hardhat via turbo).

Hardhat does NOT have native invariant testing -- use Foundry for that.

### Hardhat 3.18.0 -- Test Profiles y Breaking Changes

Hardhat **3.18.0 (2026-09-24, fuente: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0)**; **el lockfile del repo fija 3.21.2**.

#### Solidity Test Profiles (#8590 / PR #8590)

Hardhat 3.18.0 introduce **test profiles** -- permite definir configuraciones de testing que varian por entorno:

```js
// hardhat.config.js
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: { ... }
  },
  testProfiles: {
    default: { runners: ["hardhat"] },
    ci: { runners: ["hardhat"], coverage: true, gasReport: true }
  },
  networks: { ... }
};
```

**Impacto para invariantes:** los tests de Solidity en Hardhat podrian usar profiles distintos para dev-local vs CI (e.g. mas runs en CI, menor en dev). Para invariantes Foundry, no aplica directamente (Foundry tiene su propio `foundry.toml`), pero si hay tests Solidity en Hardhat que companion con invariantes, los profiles son utiles.

#### Breaking: Hardforks pre-Byzantium removidos (#8574 / PR #8574)

Hardhat 3.18.0 remueve los hardforks pre-Byzantium (`chainstart`, `homestead`, `dao`, `tangerineWhistle`, `spuriousDragon`) de `hardfork` y `hardforkHistory` porque el motor EDR no puede ejecutarlos. **Solo afecta si la config de Hardhat referencia explicitamente alguno de estos hardforks.** Para CryptoDuels (Ronin L2, post-Byzantium), no es impacto directo, pero si hay redes mock en CI que usan `hardfork: "chainstart"` o similar, se debe actualizar.

### Hardhat 3.19.0 -- Amsterdam Hardfork Experimental (2026-10-08)

Hardhat **3.19.0 (2026-10-08, fuente: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.19.0)**; el repo fija **3.21.2**.

#### Amsterdam hardfork (experimental) -- EIP-7976/7981/7997/8024/8037

```js
// hardhat.config.js (3.19.0+)
module.exports = {
  networks: {
    hardhat: {
      hardfork: "amsterdam"  // experimental
    }
  }
};
```

**EIP-8037** separates execution gas from state gas, significantly changing state creation gas costs. The Amsterdam hardfork is experimental — Ronin does NOT use Amsterdam.

**Impacto para CryptoDuels:** si se activa experimentalmente en config de test, los gas estimation y los resultados de `forge snapshot` pueden cambiar significativamente para operaciones de state creation. **No activar en tests que comparten configuración con deploys a Ronin** (Ronin es OP Stack post-Osaka, no Amsterdam).

> **Guía oficial:** https://hardhat.org/docs/reference/amsterdam-support

### Hardhat 3.21.x — EDR v0.25.0 + Gas Accounting Changes (2026-11-02)

Hardhat **3.21.2** (2026-11-02, fuente: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.21.2); **el lockfile del repo fija 3.21.2** (`pnpm-lock.yaml`: `hardhat@3.21.2`), aunque `contracts/package.json` declara `^3.21.2`.

#### EDR upgraded to v0.25.0

The embedded EDR (Ethereum Development Runtime) engine was upgraded to v0.25.0. Gas accounting changes from v0.25.0:
- `Vm.Gas.gasTotalUsed` changed behavior (consistent with Foundry v1.9.0 isolate mode)
- EIP-8037 state gas now properly reported in gas snapshots

#### forge-std v1.17.0 in init templates

Hardhat 3.21.x init templates now use forge-std v1.17.0 by default, which aligns with Foundry v1.9.0's forge-std pin.

> **Impacto para CryptoDuels:** si se usa Hardhat como herramienta híbrida con Foundry tests (S8), las nuevas versiones de Hardhat y Foundry convergen en EDR + forge-std v1.17.0+. Esto reduce inconsistencias entre los dos toolchains.

### Hardhat 3.22.0 — Dimensiones de gas Amsterdam + cheatcodes EIP-7843 (2026-11-12)

Hardhat **3.22.0** es la nueva ultima estable (2026-11-12, fuente: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.22.0). Lo que toca a invariantes, y por que **no** se usa aqui:

| Cambio | Efecto en CryptoDuels |
|---|---|
| `rollSlot(uint64)` / `getSlotNumber()` para `block.slotnum` (EIP-7843) | **Ambos revierten en EVM pre-Amsterdam.** El repo compila con `evm_version = "prague"` (ADR-0028) y Ronin es OP Stack: meterlos en un `invariant_*` o en un cheat test revierte el test. Advertencia, no recomendacion. |
| EIP-8038 (repricing de state access) en el Amsterdam experimental | Solo con `hardfork: "amsterdam"`, que Ronin no usa. Mueve numeros de gas, no aserciones. |
| Dimensiones EIP-8037 en `debug_traceTransaction`/`debug_traceCall` (`executionGasUsed`, `stateGasUsed`, `gasRefund`, `stateGasReservoir`) + `stateGasTracer` | Sirven para diagnosticar un invariante que muere por out-of-gas en una llamada del handler; valen cero antes de Amsterdam, asi que en este repo no aportan. |
| `isIsolateMode()` | Confirmar en test que `isolate = true` esta activo: es lo que hace que una llamada del handler = una tx (y el transient storage se limpie entre secuencias). |
| `--coverage` + `--no-compile` sin instrumentacion ahora es error | Rompe la combinacion si algun workflow la usa. El repo usa `forge coverage --ir-minimum`, no Hardhat coverage. |
| Fix `--snapshot-check` con CRLF en Windows (HHE803) | Elimina falsos positivos de snapshot check en este workspace (Windows). |

**No subir a 3.22.0 por los cheatcodes.** Mientras el repo compile en `prague`, `rollSlot`/`getSlotNumber` son una trampa que solo se descubre al ejecutar. Subir por EDR y fixes, y validar el upgrade con la suite entera (`pnpm --filter contracts test` + `forge test`), no con un smoke test.

---

### CI determinism -- pin foundryup

Foundry release pipeline inmutable (#14496). Para CI:

```bash
foundryup --version v1.10.0   # v1.10.0 es la ultima; el CI instala v1.8.3 (ver abajo)
```

**Realidad del CI (verificada 2026-11-24):** `.github/workflows/contracts-tests.yml` usa `foundry-rs/foundry-toolchain@dba66c27052e63476d886f22216e119ba7e615bf # v1.9.2` con `with: version: v1.8.3`. El step se llama «Run invariant tests (Foundry)» y ejecuta `forge test` dentro de `contracts/`. Consecuencia: los invariantes se validan con **v1.8.3**, no con v1.10.0 — 2 releases de drift. Un test que dependa de algo de 1.9.0/1.10.0 (SolDB, snapshot fuzzing, `--report gaps`, defaults nuevos) pasa en local y falla — o no compila — en CI. Subir el pin es tarea de infraestructura, no de esta skill (y exige validar discovery y snapshot fuzzing, §3g).

Pin la SHA del release para evitar breakage por nightly features. `foundryup` sin `--version` ok para dev-local.

**Security note:** v1.8.2 was pulled due to RUSTSEC-2026-0285 (rustls vulnerability, #16856). Always pin to v1.8.3+. **Breaking in v1.8.5:** `env`/`envOr` now revert on malformed values (#16924) — ensure CI env vars are valid. **Breaking in v1.9.0:** Solidity 0.8.28→0.8.38 compiler upgrade, gas snapshots must be regenerated (#17732), `vm.getRecordedLogs` no longer returns logs from reverted calls (#17866).

### Fuzz seed determinismo en CI

Foundry v1.7.1+ cambio fuzz seed a aleatorio (#13309). Reproducir failures reportados:

```bash
# Invariant corpus preservation: v1.8.3 preserves useful corpus entries (#16837)
# Previously some corpus entries were incorrectly discarded
corpus_dir = "foundry/corpus"  # persiste entre runs (ruta real del repo)
```

```yaml
- run: forge test --match-path "foundry/invariant/**" -vv
- if: failure()
  run: forge test --match-path "foundry/invariant/**" --fuzz-seed $(grep -oP 'Fuzzer seed: \K[0-9a-f]+' test-results.txt || echo 0)
```

O `--fuzz-seed=counter` para secuencial deterministico en CI. Para coverage max: usar aleatoriedad natural (`--fuzz-seed` sin flag; flaky failures requieren pasos extra para reproducir).

---

## 9. VRF Callback Edge Cases

The Ronin VRF calls the consumer through `rawFulfillRandomSeed(bytes32,uint256)` on the coordinator side (`contracts/VRFCoordinator.sol:146`), which lands in the vault's `internal override _fulfillRandomSeed(bytes32,uint256)` (`contracts/CryptoDuelsVault.sol:317`, `nonReentrant`). `_fulfillRandomSeed` es **internal**: ningun mock puede llamarlo desde fuera. Los casos limite se disparan a traves de `foundry/mocks/MockVRFCoordinator.sol`. Edge cases to test:

| Scenario | How to trigger in tests |
|----------|------------------------|
| Late callback (duel already cancelled) | Cancel duel, then fire callback from MockVRF |
| Duplicate callback (same requestId twice) | Call `MockVRF.fulfillTwice(requestId)` |
| Callback for unknown requestId | Call with a random `bytes32` |
| Callback after vault paused | Pause vault, fire callback |
| Two concurrent duels, callbacks in reverse order | Create duel A and B, fulfill B then A |

**`MockVRFCoordinator` (el del repo) fires controlled callbacks:**

```solidity
// foundry/mocks/MockVRFCoordinator.sol — firmas reales
function fulfill(bytes32 reqHash, uint256 seed) external;
function fulfill(bytes32 reqHash, uint256 seed, address consumer) external;
function fulfillTwice(bytes32 reqHash, uint256 seed) external;            // el segundo debe ser no-op
```

Un mock propio que llame a `_fulfillRandomSeed` no compila (es `internal`) y, si lo "arreglas" llamando a `rawFulfillRandomSeed` sin ser el coordinator, el vault revierte por el check de caller: el test acaba probando tu mock, no el contrato.

The VRF idempotency invariant checks that a second callback for an already-RESOLVED or CANCELLED duel changes no state (balances, escrows, inDuel flags all unchanged).

---

### Symbolic Follow-Up Improvement (v1.8.3+)

v1.8.3 added opt-in stateful branch-frontier artifacts and targeted symbolic follow-up that feeds invariant-failing sequences back into the corpus ([#16614](https://github.com/foundry-rs/foundry/pull/16614), [#16823](https://github.com/foundry-rs/foundry/pull/16823)). This improves the symbolic runner's ability to discover edge cases in invariants after initial fuzzing finds a failure.

For CryptoDuels invariant tests, this means: after `forge test --symbolic` finds an invariant violation, the symbolic follow-up can refine the failing sequence and potentially discover additional edge cases in the same property. Enable with the existing `--symbolic` flag — no config change needed.

Ghost variables live in the handler, not in the contract under test. They track the "expected" version of state so invariants can compare against on-chain actuals.

| Ghost variable | Tracks | Used in invariant |
|----------------|--------|-------------------|
| `ghost_totalDeposited` | Sum of all deposits | Cross-check accounting balance |
| `ghost_totalWithdrawn` | Sum of all withdrawals | Accounting lower bound |
| `ghost_expectedFees` | Sum of `(pot * feeBpsAtMatch) / 10_000` per resolved duel | `invariant_feeExactness` |
| `activeDuelCount` + `escrowOf[duelId]` | Duelos abiertos y su escrow | `invariant_accountingBalance` (cota) / residuo de reentry |

**El ghost solo vale si alguien lo incrementa.** Un ghost declarado y nunca escrito hace que `assertEq(actual, ghost)` pase para siempre comparando `0 == 0`: el invariante existe, corre en cada call, y no puede fallar. Pasa hoy con `ghost_expectedFees` en `foundry/invariant/Handler.t.sol` (declarado, nunca incrementado en `createDuel`/`fulfillVrfNext`). Antes de confiar en un invariante de fees, meter una mutacion a proposito (romper el split 20/20/60) y comprobar que la campana se pone roja; si sigue verde, el assert es decorativo. Eso ademas es el requisito GGA de mutation >= 75% en logica financiera: un invariante que no mata mutantes no cuenta como cobertura.

**Caution:** Ghost variables that replicate contract logic can mask bugs if both the ghost and the contract have the same bug. Prefer reading state directly from the contract wherever possible; use ghosts only for cross-call accumulation that the contract does not expose.

---

## Reference material

El contenido de profundidad de este documento vive en:

- [`references/11-guided-fuzzing.md`](references/11-guided-fuzzing.md): 11. Guided Fuzzing, 12. Anti-Patterns, 13. Reference Map.
- [`references/11a-toolchain-and-hardhat-config.md`](references/11a-toolchain-and-hardhat-config.md): 11a. Foundry v1.8.3 (updates desde v1.7.1), 11b. Hardhat 3.x Invariant Config, 11f. Slither 0.11.6.
- [`references/invariant-examples.md`](references/invariant-examples.md): `foundry.toml`, `MockVRFCoordinator.sol` y `VaultHandler.sol` completos.
- [`references/invariant-test-and-echidna-examples.md`](references/invariant-test-and-echidna-examples.md): `VaultInvariantTest.t.sol`, ghost variables de fee y property file de Echidna.
- [`references/medusa-halmos.md`](references/medusa-halmos.md): config de Medusa, mapping Echidna→Medusa, patrones Halmos `check_*`.
- [`references/foundry-notes.md`](references/foundry-notes.md): notas de versiones Foundry (v1.10.0, v1.9.0, v1.8.x) y Hardhat, anti-patrones de config.
- [`references/rules.yaml`](references/rules.yaml): reglas machine-checkable (rutas, versiones, forma de los 4 invariantes).