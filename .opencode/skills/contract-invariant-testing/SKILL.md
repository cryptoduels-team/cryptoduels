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
  stateful testing, accounting invariant, balance check, handler.
trigger: "cuando se implementan invariant tests o property-based tests"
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
    - "**/test/invariant/**"
    - "**/test/fuzz/**"
  priority: 80
---

> **Verificado: 2026-08-18** — Medusa v1.0 confirmado como sucesor de Echidna (Trail of Bits priorización oficial, release 2026-03-10). Medusa scoreó **8/8** en el benchmark Cyfrin/devdacian 2026 contra 8 patrones de vulnerabilidad reales; única herramienta que captura el precision-loss bug de acumulación. Halmos (a16z) consolidado como capa symbolic complementaria. Echidna en mantenimiento activo (bug fixes únicamente). Foundry v1.7.1 (immutable release): `--fuzz-seed` efectivo en `forge coverage` para CI reproducible (#14610), `preserve reverts under expectEmit` (#14619), reverter-address enforcement for CREATE frames (#14615), pipeline de release inmutable (#14496). Foundry v1.7.0 nightly 2026-07-28: `workers = auto` default (#15726), `assert_all = true` default (#12587), cheatcode `vm.getSelectors` (#15767), JSON array length (#15793), `symbolic explore stateful-invariant-paths` (#15591), `minimize broken invariant corpus` (#15867), `warn on bool invariant returns` (#15853). Foundry 2026-08-03: fuzz replay runs preserved (#15996), multi-profile library linking (#16000). Foundry nightly 2026-08-11+: `expectDelegateCall` cheatcode (#16192), `skip preservation after caught revert` (#16200), coverage includes file-level free functions (#16098), OP support restored (#16186). Hardhat 3.13.0: `--tolerance` for `--snapshot-check` (#8487), `configVariable` default config vars (#8453), EDR `mining.interval: 0` accepted (#8486). Hardhat 3.12.0: `--grep-exclude` flag (#8442), empty stack trace fix for Solidity test failures (-vvv) (#8472), invariant assertion stack trace fix (#8472). Solidity 0.8.36: EVM "Amsterdam" support, SSA CFG codegen experimental, EOF backend removed, storage layout annotation fix (#8.36). forge-std v1.16.2: toolchain 1.7.0→1.8.0 (#857). Pin foundryup releases en CI con `foundryup --version <tag>` para determinismo. Slither 0.11.6: soporte Solc 0.8.35 + ERC7201 comptime builtin (#3015).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/invariant-examples.md` — load only when writing Foundry or Echidna invariant test code
> - `references/medusa-halmos.md` — load only when configuring Medusa (parallel fuzzer) or Halmos (symbolic execution)
> - `references/foundry-notes.md` — load only when reviewing Foundry version changelog or anti-patterns
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Contract Invariant Testing — CryptoDuels

## 1. Why Invariant Testing

Unit tests verify specific execution paths with hand-chosen inputs. Invariant tests verify that a **property holds across ALL possible state sequences** — the fuzzer generates thousands of randomized call sequences and checks the property after every call.

For a contract holding user funds, unit tests can prove "deposit then withdraw works correctly." Invariant tests prove "no sequence of calls, in any order, with any inputs, can ever break the accounting." That is a categorically stronger guarantee.

The four formal invariants in `docs/SECURITY.md` are the primary targets for this test suite.

---

## 2. Fuzz vs. Invariant — Comparison

| Dimension | Fuzz Test (`testXxx`) | Invariant Test (`invariant_xxx`) |
|-----------|----------------------|----------------------------------|
| Statefulness | Stateless — state discarded after each call | Stateful — state persists across the entire call sequence |
| Scope | Single function, random inputs | Random sequence of multiple function calls |
| What it checks | Function-level behavior | System-wide properties after every call |
| Prefix | `test` | `invariant_` |
| Inherits | `Test` | `StdInvariant, Test` |
| Setup | Standard | Requires `targetContract(...)` |
| Config key | `[fuzz]` | `[invariant]` |
| Best for | Edge-case inputs on pure/view functions | Protocol-wide rules (accounting, state machines) |
| Calls per campaign | `runs` | `runs × depth` |

Use fuzz for individual functions; use invariant for cross-function, cross-state system correctness.

---

## 3. CryptoDuels Formal Invariants

| # | Name | Condition | Solidity Assertion |
|---|------|-----------|-------------------|
| 1 | Accounting balance | sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault) | `assertEq(sumBalances + sumEscrows, usdc.balanceOf(address(vault)))` |
| 2 | inDuel consistency | `inDuel[player] == true` iff player has an active duel | `assertEq(inDuel[p], activeDuelExists(p))` |
| 3 | Fee exactness | `fee == (2 × entryAmount × feeBps) / 10000` — no rounding loss | `assertEq(collectedFees, ghost_expectedFees)` |
| 4 | VRF idempotency | `duel.status == ACTIVE` checked before resolution — late callbacks are no-ops | Resolving a RESOLVED/CANCELLED duel changes no state |

All four must be asserted in `invariant_` functions that run after every fuzzer call.

---

## 3a. Breaking — Unresolved Imports Fail Compilation

Foundry v1.7.1 ahora **falla** cuando hay imports no resueltos, en vez de ignorarlos silenciosamente (#12848). Este breaking change es importante para invariant test suites que usan `forge-std` o mock contracts:

```bash
# ANTES (pre-v1.7.1): compilaba pero silently ignoraba imports rotos
# DESPUÉS (v1.7.1+): compilation error explícito

# Fix: verificar todas las remappings en foundry.toml
# y asegurar que los mocks/imports existen en los paths correctos
```

Si el invariant test suite tiene imports de contratos que ya no existen (ej. mocks eliminados), el compile fallará. Revisar `remappings` y paths de imports.

---

## 3b. copyStorage / setArbitraryStorage Marcados Unsafe (v1.7.1)

Foundry v1.7.1 marca `copyStorage` y `setArbitraryStorage` como `unsafe` (#13882). Estos cheatcodes aún funcionan pero emiten warning. Para invariant tests:

```solidity
// ANTES: usado para snapshot de estado
copyStorage(address(target), address(snapshot));

// AHORA: funciona pero warning
// Recomendado: patrón deep-copy manual
contract StateSnapshot {
    uint256 public balanceA;
    uint256 public balanceB;
    uint256 public escrow;
    // ... read all state vars explicitly
}
```

Para invariant tests de CryptoDuels esto no es problema — no usamos `copyStorage`/`setArbitraryStorage` (ya usamos ghost variables en el handler, §5). El warning es solo si algún test intermedio usa estos cheatcodes.

---

## 3c. forge-std v1.16.1 — `error()` → `err()` (Solidity 0.8.35)

Solidity 0.8.35 reserva `error` como keyword futura para tipos de errores personalizados. forge-std v1.16.1 renombró el cheatcode `error()` a `err()` para evitar colisión (#854):

```solidity
// ANTES (v1.16.0 — ya no compila en 0.8.35)
error("Vault: amount must be > 0");

// DESPUÉS (v1.16.1 — compatible con 0.8.28 y 0.8.35)
err("Vault: amount must be > 0");
```

Si los tests aún usan `error()` en handlers o invariantes, actualizar a `err()`. Esto no afecta handlers que usan `vm.expectRevert()` — ese cheatcode no cambia de nombre.

---

## 3d. Solidity 0.8.36 — EVM "Amsterdam" + EOF Removal

Solidity 0.8.36 introduce cambios significativos:

| Change | Impacto en CryptoDuels |
|--------|----------------------|
| **EVM "Amsterdam"** — nueva versión de EVM con mejoras de gas | Actualizar `evm_version` en `foundry.toml` para compatibilidad con Ronin post-hardfork |
| **SSA CFG codegen experimental** — generación de código intermedio SSA | No afecta tests actuales, cambia cómo se compilan patrones avanzados |
| **EOF backend removed** — backend de EOF eliminado | BREAKING: si tests usan EOF experimental, migrar a EOF v1 (mainstream) |
| **PostTypeContractLevelChecker fix** — `linearizedBaseContracts` annotation reversal fix | Critical bugfix para UUPS upgrades con herencia — storage layout correcto en 0.8.36+ |

```toml
# foundry.toml — actualizar EVM version para 0.8.36
[profile.default]
solc_version = "0.8.36"
evm_version  = "amsterdam"
```

Si el proyecto aún está en Solidity 0.8.28 (project pin), los tests siguen compilando sin cambios. Para testear 0.8.36+, añadir un profile separado:

```toml
[profile.latest]
solc_version = "0.8.36"
evm_version  = "amsterdam"
```

---

## 3e. forge-std v1.16.2 — Toolchain 1.8.0

forge-std v1.16.2 actualiza la toolchain de Foundry de 1.7.0 a 1.8.0 (#857). El cheatcode `err()` (renombrado de `error()` en v1.16.1) se mantiene. No hay breaking changes detectados que afecten invariant tests de CryptoDuels.

---

## 3f. Foundry nightly 2026-08-11+ — cheatcodes y fixes

### `vm.expectDelegateCall` (#16192)

Nuevo cheatcode para probar llamadas via DELEGATECALL — útil para invariant tests que verifican que las llamadas al Vault se hacen via UUPS proxy:

```solidity
// Verificar que handler llama al Vault via DELEGATECALL del proxy
vm.expectDelegateCall(address(vault), ...);
```

### `skip` preservation after caught revert (#16200)

Antes de este fix, un `vm.skip(true)` activo + caught revert en invariant handler podía corromper el skip state. Ahora skip state se preserva correctamente. Afecta si usas `vm.skip()` en handlers que pueden revertir.

### Coverage: file-level free functions (#16098)

La cobertura de `forge coverage` ahora incluye funciones free de nivel archivo. Para invariant tests que usan free functions en handlers, el coverage report ahora es más completo.

### OP support restored (#16186)

Soporte para OP Stack chains restaurado en nightly. Ronin es OP Stack-based, esto mejora la compatibilidad de testing contra RPCs que simulan OP Stack.

---

## 3g. Hardhat 3.13 — `--tolerance` + `configVariable`

### `--tolerance` para `--snapshot-check` (#8487)

Nuevo flag: `--tolerance <value>` en `--snapshot-check` permite definir la tolerancia de diferencias entre snapshots:

```bash
hardhat test --parallel --snapshot --snapshot-check --tolerance 0.01
```

Útil para CI donde ciertos cambios de gas no son deterministas entre runs.

### `configVariable` — default config variables (#8453)

Permite definir variables por defecto en `.hardhat.config.json` para compartir configuraciones entre herramientas. Para invariant tests en CI simplifica la configuración compartida.

---

## 4. Foundry Invariant Testing

Foundry is the primary tool. Install Forge and add a `foundry.toml` to `contracts/`.

### How it works

1. Forge deploys the contracts in `setUp()`.
2. For each **run**, Forge generates a sequence of up to **depth** random function calls on the `targetContract`.
3. After every call, all `invariant_*` functions are checked.
4. If any assertion fails, Forge prints the minimal call sequence that reproduces the failure (shrinking).

### `foundry.toml` — `[invariant]` section

```toml
[invariant]
runs            = 500    # number of call sequences per invariant group
depth           = 100    # calls per sequence (total calls = runs × depth)
fail_on_revert  = true   # require handler functions to not revert
show_metrics    = true   # print selector call counts (debug aid)
shrink_run_limit = 5000  # attempts to minimize failing sequence
corpus_dir      = "cache/invariant-corpus"  # coverage-guided replay
workers         = auto   # default since v1.7.1; set explicit for CI determinism
assert_all      = true   # default since v1.7.1; evaluates ALL invariant_* per run
check_interval  = 2      # v1.7.1+ — calls between invariant checks; ~3.6x speedup over 1 (#13133)
max_time_delay  = 0      # v1.7.1+ — max seconds between blocks (0 = no cap)
max_block_delay = 0      # v1.7.1+ — max blocks between calls (0 = no cap)
```

Set `fail_on_revert = true` once your handler properly bounds all inputs — this forces every call to succeed and gives you confidence the fuzzer is reaching meaningful state.

> **Nota: `assert_all = true` por defecto** — Foundry v1.7.1 evalúa automáticamente todas las funciones `invariant_*` en cada run del fuzzer (#12587). Más de una invariant se verifica por llamada del fuzzer.

> **Nota: `check_interval = 2` recomendado** — Foundry v1.7.1 introdujo esta opción (#13133). Con `check_interval = 2` las campañas corren ~3.6x más rápido con pérdida mínima de detección de bugs. Valor default era 1 (check cada llamada). Para CryptoDuels, `2` es la sweet spot.

> **Nota: workers `auto` por defecto** — Foundry v1.7.1 cambia default de workers a `auto` (#15726), usando todos los cores disponibles. Para CI determinista, usa `workers = 2` o `--fuzz-seed counter`.

> **Nota: `max_time_delay` / `max_block_delay`** — Foundry v1.7.1 permite controlar delays temporales en fuzzing de invariants (#12616). Para tests de VRF que exploran secuencias largas entre callbacks, set `max_time_delay = 86400` (1 día). Default 0 = sin límite. Para la mayoría de invariants de CryptoDuels, 0 es correcto.

### `targetContract` and `targetSelector`

```solidity
// Target all functions on the handler
targetContract(address(handler));

// Or target specific selectors only
bytes4[] memory selectors = new bytes4[](3);
selectors[0] = VaultHandler.deposit.selector;
selectors[1] = VaultHandler.withdraw.selector;
selectors[2] = VaultHandler.createDuel.selector;
targetSelector(FuzzSelector({ addr: address(handler), selectors: selectors }));
```

Excluding the real Vault from targets is intentional — all calls go through the handler, which enforces realistic preconditions.

---

## 5. Handler Contract Pattern

The handler is the key architectural element. Without it, the fuzzer calls functions with arbitrary inputs that revert immediately (wrong approval amount, address(0) player, etc.), wasting 99%+ of runs.

The handler wraps Vault calls with:
- **Bounded inputs** via `bound(x, min, max)`
- **Actor management** — multiple realistic players via `vm.startPrank`
- **Ghost variables** — tracking expected state for use in invariant assertions
- **Precondition enforcement** — mint USDC, approve, check eligibility before calling

```solidity
contract VaultHandler is Test {
    Vault public vault;
    IERC20Metadata public usdc;

    // Ghost variables — track expected state
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_expectedFees;
    uint256 public ghost_activeDuels;

    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    constructor(Vault _vault, IERC20Metadata _usdc) {
        vault = _vault;
        usdc = _usdc;
        for (uint256 i = 0; i < 5; i++) {
            actors.push(makeAddr(string(abi.encode("player", i))));
        }
    }

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        amount = bound(amount, 1e6, 10_000e6); // 1 USDC to 10,000 USDC
        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }
    // ... withdraw, createDuel, resolveDuel, cancelDuel
}
```

Full handler and invariant test in `references/invariant-examples.md`.

---

## 6. CryptoDuels Invariant Suite Structure

### `invariant_accountingBalance`

```solidity
function invariant_accountingBalance() public {
    uint256 sumBalances;
    uint256 sumEscrows;
    address[] memory players = handler.getActors();
    for (uint256 i = 0; i < players.length; i++) {
        sumBalances += vault.balances(players[i]);
    }
    for (uint256 i = 0; i < handler.activeDuelCount(); i++) {
        sumEscrows += handler.escrowOf(i);
    }
    assertEq(sumBalances + sumEscrows, usdc.balanceOf(address(vault)));
}
```

### `invariant_inDuelConsistency`

```solidity
function invariant_inDuelConsistency() public {
    address[] memory players = handler.getActors();
    for (uint256 i = 0; i < players.length; i++) {
        bool flag = vault.inDuel(players[i]);
        bool hasActive = handler.hasActiveDuel(players[i]);
        assertEq(flag, hasActive, "inDuel flag inconsistent");
    }
}
```

### `invariant_feeExactness`

```solidity
function invariant_feeExactness() public {
    // Ghost tracks expected fees from each resolved duel
    assertEq(vault.collectedFees(), handler.ghost_expectedFees());
}
```

### `invariant_vrfIdempotency`

```solidity
function invariant_vrfIdempotency() public {
    // After mock VRF fires duplicate callbacks, state must be identical
    // Handler tracks pre/post state snapshots around duplicate resolve
    assertEq(handler.ghost_duplicateResolveDelta(), 0);
}
```

---

## 7. Echidna (Maintenance Mode)

Echidna (Trail of Bits) is a property-based fuzzer written in Haskell with coverage-guided mutation and a Slither-fed seed dictionary. **Status as of 2026-08**: in maintenance — Trail of Bits has shifted active development to Medusa (see §7b). Use Echidna only if your audit pipeline already depends on it; new projects should default to Medusa.

**When Echidna still fits:**
- Existing audit pipeline already uses `crytic-compile` + `echidna.yaml` and migration cost is high
- Need `dappfoundry` mode to run `invariant_*` Foundry tests through the Echidna engine
- Long multi-week campaigns (e.g., Badger DAO eBTC style) where Echidna's mature shrinking is more reliable than Medusa's incipient sequence shrinking — run both in parallel rather than pure-replacing
- Last meaningful release tracked: `2.3.3` (Aug 2026 — RPC retry improvements, Foundry reproducers)

### Echidna v2.3.3 — Latest Changes

Echidna v2.3.3 is the latest release. Key changes:

| Change | Impact on CryptoDuels |
|--------|----------------------|
| **RPC retries with exponential backoff** (#1575) | Improves reliability when running against Ronin RPC; fewer false negatives from transient RPC failures |
| **Foundry console.log support** (#1575) | `console.log` output now captured in Echidna runs — useful for debugging property failures |
| **Foundry reproducers with events** (#1550) | Generated counterexample reproducers now include event emission checks — validates event invariants alongside state |
| **Dynamic args in symbolic mode** (#1575) | Better handling of dynamic-size arguments in symbolic contexts |

### Breaking Changes (v2.3.0)

Echidna v2.3.0 introduced breaking changes that affect older pipelines:

- **Etheno removed** — no longer bundled; use external node monitoring
- **Gas estimation removed** — gas analysis is no longer a first-class feature
- **Concolic execution removed** — pure symbolic fuzzing only

These removals do NOT affect CryptoDuels invariant testing workflows (we never used Etheno, gas estimation, or concolic execution).

### Breaking Changes (v2.3.3)

None — v2.3.3 is a maintenance release with bug fixes and new features only.

**Property naming:** `echidna_` prefix, no arguments, returns `bool`.

> **Nota: Foundry nightly `warn on bool invariant returns`** — desde 2026-07-28, Foundry emite alerta si una función `invariant_*` (o `echidna_*`) retorna `bool` en lugar de usar `assert*()` (#15853). Este warning se aplica también a los tests Echidna ejecutados vía `dappfoundry` mode. Si usas `dappfoundry`, migrar a assertions: cambiar `return sum == expected` por `assertEq(sum, expected)`.

```solidity
// In echidna test contract
function echidna_accounting_balance() external returns (bool) {
    uint256 sum;
    for (uint256 i = 0; i < actors.length; i++) {
        sum += vault.balances(actors[i]);
    }
    return sum <= usdc.balanceOf(address(vault));
}
```

**`echidna.yaml` configuration:**

```yaml
testMode: "property"          # or "assertion" for assert()-based tests
testLimit: 100000             # total property evaluations
seqLen: 100                   # calls per sequence (equivalent to depth)
corpusDir: "echidna-corpus"   # coverage-guided replay
coverage: true
filterFunctions:
  - "deposit(uint256)"
  - "withdraw(uint256)"
  - "createDuel(address,uint256,uint8)"
```

**Echidna also supports `foundry` test mode** — it can run `invariant_`-prefixed functions directly from a Foundry test file, bridging the two toolchains.

---

## 7b. Medusa (Successor — 2026 Standard)

**Medusa** (Trail of Bits, Go-based) is the parallelized successor to Echidna. **5–7x faster** on equivalent hardware via parallel workers + coverage guidance. As of 2026-03-10 it is the recommended primary fuzzer for new audit pipelines. Medusa is at v1.x and stable.

**For CryptoDuels:** the same `VaultHandler` from §5 works directly. Medusa interprets `targetContracts` like Foundry's `targetContract(address)`, runs `echidna_`-prefixed properties unchanged, and adds an `optimizationTesting` mode (find inputs that maximize a numeric return — useful for adversarial fee/escrow extraction). In the 2026 Cyfrin/devdacian benchmark (8 real-exploit patterns), Medusa scored **8/8** — the only tool to catch the precision-loss accumulation bug, validating it as the nightly CI standard for Invariant 3 (fee exactness). Near-term roadmap includes ML-guided mutation; watch for `medusa@2.x` releases.

**Key differentiators vs. Echidna:**
- Parallel workers (set `fuzzing.workers` to CPU core count)
- Persistent on-disk corpus (`corpusDirectory`)
- `optimizationTesting` (Medusa-only) — finds worst-case fee accounting drift
- JSON config instead of YAML

**Run:** `medusa fuzz --config medusa.json`

Full `medusa.json` config, Echidna→Medusa mapping table, optimization-test pattern, and CI workflow in `references/medusa-halmos.md` §1.

---

## 7c. Halmos (Symbolic — Bug Absence Proof)

**Halmos** (a16z) is a symbolic execution tool for Solidity — *complementary, not a replacement* for fuzzers. Where fuzzers prove the **presence** of a bug (find one), Halmos proves its **absence** within bounded transaction depth by checking invariants against the **whole range of valid inputs**.

**Strengths for CryptoDuels:**
- Reuses Foundry test files (`check_*` prefix) — zero rewrite for stateless properties
- Catches precision-loss bugs and accumulation errors that fuzzers miss in default config
- Plugs into existing `forge` toolchain

**Limitations:**
- Stateful invariants need a workaround pattern (a16z published guide — see reference)
- Slow vs. fuzzing — practical depth ~5–10 transactions
- Loops with symbolic bounds explode — keep handler loops bounded (we already do, §5)

**Coverage of the 4 CryptoDuels invariants:**

| Invariant | Fuzzer (Foundry/Medusa) | Halmos | Foundry Symbolic | Verdict |
|-----------|-------------------------|--------|------------------|---------|
| 1 — Accounting balance | Strong | Stronger (proves no counterexample) | Stateful paths (experimental) | Halmos + symbolic as audit gate |
| 2 — inDuel consistency | Adequate | Cheap to add | Stateful paths (experimental) | Both |
| 3 — Fee exactness (precision loss) | Often misses | Catches | Stateful paths (experimental) | **Halmos + symbolic critical** |
| 4 — VRF idempotency | Adequate | Hard (stateful) | Stateful paths (experimental) | Fuzzer primary, symbolic complement |

**Run:** `halmos --contract VaultHalmosTest`

Full `check_*` examples (stateless + bounded-stateful workaround) and pre-deploy CI workflow in `references/medusa-halmos.md` §2.

---

## 7d. Tooling Decision Matrix (2026)

| Tool | Strength | CryptoDuels Role |
|------|----------|------------------|
| **Foundry `forge invariant`** | Native handler/ghost ergonomics, fast iteration | **Primary** — all 4 invariants, dev loop |
| **Foundry `forge symbolic`** | Symbolic stateful invariant paths (experimental) | **Complement** — precision-loss in invariants 1+3 |
| **Medusa** | Parallel coverage-guided fuzzing, deeper campaigns | **Audit gate** — overnight/CI campaigns, replaces Echidna |
| **Halmos** | Symbolic execution, proves bug absence | **Pre-audit gate** — invariant 3 (fee math precision), stateless properties |
| Echidna `2.3.3` | Mature Haskell engine, `dappfoundry` mode, RPC retries, Foundry reproducers | Optional — only if pipeline already integrated; v2.3.3 latest with bug fixes (#1575) |
| Certora | Industrial formal verification | Out of scope for solo MVP (commercial license, hours of setup per spec) |
| **Recon / create-chimera-app** | Unified scaffold + VS Code extension running Foundry+Echidna+Medusa+Halmos in parallel | **Recommended starter** for new invariant repos — zero config wiring |

**CryptoDuels strategy:** Foundry `forge invariant` primary in dev. Foundry `forge symbolic` complement for precision-loss. Medusa nightly in CI on `main`. Halmos as pre-deploy gate for fee/accounting math. Skip Echidna unless we hit a Medusa regression.

---

## 8. Hardhat + Foundry Hybrid

CryptoDuels uses Hardhat as the primary toolchain (deploy scripts, `hardhat-deploy`, Saigon testnet). Foundry handles invariant/fuzz testing exclusively.

**Integration approach:** Foundry tests live in `contracts/test/invariant/` and `contracts/test/fuzz/`. They share the same Solidity source files via `foundry.toml` remappings.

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

Run invariant tests: `forge test --match-path "test/invariant/**"`
Run alongside Hardhat: add `forge test` as a step in CI after `npx hardhat test`.

Hardhat does NOT have native invariant testing — use Foundry for that.

### CI determinism — pin foundryup

Foundry v1.7.1+ usa un pipeline de release **inmutable** (#14496): cada release es definitivo, no hay rollbacks. Para CI, fijar la versión exacta:

```bash
# En el workflow de CI, antes de correr tests:
foundryup --version v1.7.1
```

O pin la SHA del release. Esto evita que `forge test` falle por un feature nuevo en nightly que rompe la compatidad de los tests (ej. `error()` → `err()` en forge-std v1.16.1, o compilación que falla con imports rotos en v1.7.1). Para dev-local, `foundryup` sin `--version` está bien.

### Fuzz seed determinismo en CI

Foundry v1.7.1 cambia el fuzz seed a aleatorio por defecto (#13309). Para reproducir failures reportados en CI:

```yaml
# .github/workflows/forge-invariant.yml
- name: run invariant tests
  run: forge test --match-path "test/invariant/**" -vv
- name: re-run with seed (if failure found)
  if: failure()
  run: >
    forge test --match-path "test/invariant/**"
    --fuzz-seed $(grep -oP 'Fuzzer seed: \K[0-9a-f]+' test-results.txt || echo "0")
```

O usa `--fuzz-seed=counter` para secuencial deterministico en CI. Sin embargo, para coverage max en las invariant tests, la aleatoriedad natural (`--fuzz-seed` sin flag) es preferible — el tradeoff es que las flaky failures requieren extra steps para reproducir.

Para nightly features (symbolic execution, workers=auto):

```bash
foundryup --version nightly-2026-08-03
```

> **Nota `--fuzz-seed` en coverage:** Foundry v1.7.1 hace `--fuzz-seed` efectivo en `forge coverage` (#14610). Para CI reproducible, añadir `--fuzz-seed <valor>` al workflow de coverage para que los resultados de coverage sean idénticos entre runs con el mismo corpus.

---

## 9. VRF Callback Edge Cases

The Ronin VRF sends a callback to `_fulfillRandomSeed(bytes32 requestId, uint256 seed)`. Edge cases to test:

| Scenario | How to trigger in tests |
|----------|------------------------|
| Late callback (duel already cancelled) | Cancel duel, then fire callback from MockVRF |
| Duplicate callback (same requestId twice) | Call `MockVRF.fulfillTwice(requestId)` |
| Callback for unknown requestId | Call with a random `bytes32` |
| Callback after vault paused | Pause vault, fire callback |
| Two concurrent duels, callbacks in reverse order | Create duel A and B, fulfill B then A |

**MockVRF** fires controlled callbacks:

```solidity
contract MockVRF {
    function fulfill(bytes32 requestId, uint256 seed, address consumer) external {
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
    }
    function fulfillTwice(bytes32 requestId, uint256 seed, address consumer) external {
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed); // must be no-op
    }
}
```

The VRF idempotency invariant checks that a second callback for an already-RESOLVED or CANCELLED duel changes no state (balances, escrows, inDuel flags all unchanged).

---

## 10. Ghost Variables

Ghost variables live in the handler, not in the contract under test. They track the "expected" version of state so invariants can compare against on-chain actuals.

| Ghost variable | Tracks | Used in invariant |
|----------------|--------|-------------------|
| `ghost_totalDeposited` | Sum of all deposits | Cross-check accounting balance |
| `ghost_totalWithdrawn` | Sum of all withdrawals | Accounting lower bound |
| `ghost_expectedFees` | Sum of `(2 × entry × feeBps) / 10000` per resolved duel | `invariant_feeExactness` |
| `ghost_activeDuels` | Set of active duel IDs | `invariant_inDuelConsistency` |
| `ghost_duplicateResolveDelta` | State delta after duplicate VRF callback | `invariant_vrfIdempotency` |

**Caution:** Ghost variables that replicate contract logic can mask bugs if both the ghost and the contract have the same bug. Prefer reading state directly from the contract wherever possible; use ghosts only for cross-call accumulation that the contract does not expose.

---

## 11. Guided Fuzzing

### New cheatcodes and patterns (Foundry v1.7.1)

| Cheatcode/Feature | Use in invariant tests |
|-------------------|----------------------|
| `vm.getSelectors(address)` | Get all selectors of a contract — useful for dynamic `targetSelector` setup without hardcoding |
| JSON array length (`vm.parseJson` + array `.length`) | Read dynamic array lengths from JSON — useful for reading test fixtures with variable-size player lists |
| **Osaka block semantics** | `block.number` y `block.timestamp` son `uint64` — no overflow, pero check tipos si comparas contra `uint256` constants |
| **call_override reentrancy** | Foundry detecta ETH reentrancy automáticamente en invariants (#13127) — no necesitas configurar nada, las llamadas maliciosas son capturadas |

Example — dynamic selector targeting:

```solidity
function setUp() public {
    address[] memory selectors = new address[](1);
    selectors[0] = address(handler);
    for (uint i = 0; i < selectors.length; i++) {
        bytes4[] memory sels = vm.getSelectors(selectors[i]);
        targetSelector(FuzzSelector({ addr: selectors[i], selectors: sels }));
    }
}
```

### Symbolic stateful invariant paths (Foundry nightly)

Foundry now includes experimental symbolic execution support for stateful invariant paths (#15591). This bridges the gap between fuzzing (randomized) and symbolic (bounded exhaustive) testing within the Foundry toolchain. Use `forge symbolic` to run symbolic exploration alongside invariant fuzzing — useful for catching precision-loss bugs that random fuzzing might miss in the fee exactness invariant.

### Minimize broken invariant corpus (Foundry nightly)

Foundry now automatically minimizes the broken invariant corpus when an assertion fails, producing a minimal call sequence that still reproduces the failure (#15867). This replaces the older `shrink_run_limit` approach with a more efficient corpus-based minimization. No config change needed — it runs automatically when an invariant fails.

---

## 11b. Hardhat 3.x Invariant Config

Hardhat 3.11.1 introduces new config options for Solidity tests that affect invariant/fuzz campaigns:

| Option | Purpose | Example |
|--------|---------|---------|
| `memoryLimit` | Cap memory usage per test (prevents OOM on long campaigns) | `memoryLimit = 104857600` (100MB) |
| `fuzz.timeout` | Max ms per fuzz run before aborting | `timeout = 30000` (30s) |
| `invariant.timeout` | Max ms per invariant campaign | `timeout = 300000` (5min) |

Example `hardhat.config.ts`:

```ts
solidity: {
  tests: {
    memoryLimit: 104857600,
    fuzz: { timeout: 30000 },
    invariant: { timeout: 300000 },
  },
},
```

> **Hardhat 3.9.1 note:** `--snapshot-check` is now READ-ONLY — it reports differences without rewriting `.gas-snapshot` (#8391). Use `--snapshot` explicitly to update baselines. This prevents accidental snapshot corruption in CI pipelines.

> **Hardhat 3.12.0 note — `--grep-exclude`:** Se añadió la bandera `--grep-exclude` para Solidity y Mocha tests (#8442). Permite excluir tests por nombre sin usar lookaheads fallidos con `--grep`. Ideal para CI cuando hay tests lentos que se quiere saltar: `hardhat test --grep-exclude "slow|integration"`. Además, Hardhat 3.12 fijó dos problemas de stack traces: las failure messages de Solidity tests con `-vvv` ahora muestran stack trace completo (#8472, kanej), y las invariant failures que fallan en el primer check también muestran stack trace (mismo PR).

Unguided fuzzing (no handler) wastes most runs on reverts. Guided fuzzing techniques:

| Technique | Implementation |
|-----------|---------------|
| `bound(x, min, max)` | Constrain random inputs to valid ranges |
| Actor seeding | `actors[bound(seed, 0, actors.length - 1)]` — realistic `msg.sender` |
| `deal(token, actor, amount)` | Ensure actor always has funds before deposit |
| `assume(condition)` | Skip this call if precondition unmet (use sparingly — triggers `max_assume_rejects`) |
| `fail_on_revert = true` | Force all handler calls to succeed — maximizes meaningful depth |
| `corpus_dir` | Coverage-guided replay — re-use sequences that found new code paths |
| `show_metrics = true` | Reveal which selectors are never called (detect dead test paths) |
| `afterInvariant()` | Post-campaign hook — called once after all runs complete; use for final state assertions (e.g., close all positions, assert total withdrawable == total deposited) |

**`afterInvariant()` pattern (Foundry):** Declare it in the invariant test contract alongside `setUp()`. It fires after the entire fuzzing campaign, not after each run — ideal for drain-all style final checks that would be too expensive to assert after every call.

```solidity
function afterInvariant() public {
    // Close all open duels at campaign end
    for (uint256 i = 0; i < handler.activeDuelCount(); i++) {
        // ensure all escrow is fully returnable
    }
    assertEq(usdc.balanceOf(address(vault)), 0, "Funds trapped in vault post-campaign");
}
```

Prefer `bound` over `assume`. `assume` rejections count against `max_assume_rejects` (default 65536) and abort the run when exceeded.

---

## 11b. Foundry — Version Notes & Anti-Patterns (Detailed)

Para el changelog completo de Foundry (v1.7.1 Osaka, fuzz seed random, `check_interval`, `expectDelegateCall`, immutable release, Slither, anti-patterns, OpenZeppelin), ver `references/foundry-notes.md`.

Resumen rápido:

| Category | Key Updates |
|----------|-------------|
| Osaka hardfork (v1.7.1) | `block.number` + `block.timestamp` → `uint64` (#13112) |
| Fuzz seed random (BREAKING) | `--fuzz-seed` + `--fuzz-seed counter` para CI determinista (#13309) |
| `check_interval` | 3.6x más rápido con `check_interval = 2` (#13133) |
| Time/block delay | `max_time_delay 0` default, usar para VRF testing (#12616) |
| Reentrancy detection | `call_override` automatic (#13127) |
| Optimization mode | Invariant return `int256` para worst-case (#13196) |
| Stateless parallel | Workers para fuzz tests (#12713) |
| Unresolved imports | Compilation error explícito (#12848) |
| `copyStorage` unsafe | Warning, usar deep-copy manual (#13882) |
| Immutable release | `foundryup --version` para CI (#14496) |
| `expectDelegateCall` | Nuevo cheatcode para proxy testing (#16192) |
| Skip preservation | Fix para caught revert (#16200) |
| Coverage free functions | Incluye file-level free functions (#16098) |
| OP support restored | OP Stack chain testing (#16186) |
| Slither 0.11.6 | Solc 0.8.35 + ERC7201 comptime (#3015) |

---

## 12. Reference Map

| Topic | Resource |
|-------|----------|
| Full handler + invariant test code | `references/invariant-examples.md` |
| Medusa config + Halmos stateful patterns | `references/medusa-halmos.md` |
| Foundry version notes & anti-patterns | `references/foundry-notes.md` |
| Hardhat test patterns | `.opencode/skills/solidity-testing` |
| Security invariant definitions | `docs/SECURITY.md` |
| Ronin VRF interface | `.opencode/skills/solidity-ronin` |
| DeFi security audit checklist | `.opencode/skills/defi-security` |
| Foundry official invariant docs | https://getfoundry.sh/forge/advanced-testing/invariant-testing/ |
| Echidna repository | https://github.com/crytic/echidna |
| Medusa repository | https://github.com/crytic/medusa |
| Halmos (a16z symbolic) | https://github.com/a16z/halmos |
| Halmos stateful guide | https://a16zcrypto.com/posts/article/implementing-stateful-invariant-testing-with-halmos/ |
| Solidity fuzzer benchmark | https://github.com/devdacian/solidity-fuzzing-comparison |
| Foundry fuzzing metrics JSON | https://getfoundry.sh/forge/advanced-testing/invariant-testing |
