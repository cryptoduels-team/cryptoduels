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

> **Verificado: 2026-09-29** -- Foundry **v1.8.3** (ultima estable): security patch rustls 0.23.45 (RUSTSEC-2026-0285, v1.8.2 retirado, #16856); gas snapshot accounting actualizada para isolated tests con refunds (`startSnapshotGas`/`stopSnapshotGas` baselines pueden cambiar, #16864); symbolic follow-up mejorado con stateful branch-frontier artifacts (#16614, #16823); invariant corpus preservation fix (#16837); separated corpus paths for overloaded fuzz tests (#16307); symbolic `expectCall`/`expectRevert` alignment con concrete execution (#16579, #16668, #16735). v1.8.1 features mantenidas: `--isolate` DEFAULT (#15226), `--symbolic` (#14796), `--mutate` (#13091), `forge fuzz` (#14522), corpus seeding (#15220). Medusa **v1.5.1**, Echidna v2.3.3, Halmos complementario. forge-std pin en SHA bf647bd6, Slither 0.11.6. Hardhat **3.18.0 latest (2026-09-24, fuente: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0); proyecto instala 3.17.0** — test profiles y remocion de hardforks pre-Byzantium. Pin `foundryup --version v1.8.3` en CI.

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

| # | Name | Condition | Solidity Assertion |
|---|------|-----------|-------------------|
| 1 | Accounting balance | sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault) | `assertEq(sumBalances + sumEscrows, usdc.balanceOf(address(vault)))` |
| 2 | inDuel consistency | `inDuel[player] == true` iff player has an active duel | `assertEq(inDuel[p], activeDuelExists(p))` |
| 3 | Fee exactness | `fee == (2 x entryAmount x feeBps) / 10000` -- no rounding loss | `assertEq(collectedFees, ghost_expectedFees)` |
| 4 | VRF idempotency | `duel.status == ACTIVE` checked before resolution -- late callbacks are no-ops | Resolving a RESOLVED/CANCELLED duel changes no state |

All four must be asserted in `invariant_` functions that run after every fuzzer call.

---

## 3a. Breaking -- Unresolved Imports Fail Compilation

Foundry v1.8.1 **falla** compilation con imports no resueltos (#12848) -- antes ignoraba silenciosamente. Invariant test suites que usan `forge-std` o mocks: verificar remappings en `foundry.toml` y que los mocks existan.

Si el suite tiene imports de contratos eliminados (ej. mocks), el compile fallara.

---

## 3b. copyStorage / setArbitraryStorage Marcados Unsafe (v1.7.1+)

Foundry v1.7.1+ marca `copyStorage` y `setArbitraryStorage` como `unsafe` (#13882). Aun funcionan pero emiten warning. Para invariant tests:

```solidity
// ANTES: usado para snapshot de estado
copyStorage(address(target), address(snapshot));

// AHORA: funciona pero warning
// Recomendado: patron deep-copy manual
contract StateSnapshot {
    uint256 public balanceA;
    uint256 public balanceB;
    uint256 public escrow;
    // ... read all state vars explicitly
}
```

Para invariant tests de CryptoDuels esto no es problema -- no usamos `copyStorage`/`setArbitraryStorage` (ya usamos ghost variables en el handler, S5). El warning es solo si algun test intermedio usa estos cheatcodes.

---

## 3c. forge-std v1.16.1 -- `error()` a `err()` (Solidity 0.8.35)

Solidity 0.8.35 reserva `error` como keyword futura para tipos de errores personalizados. forge-std v1.16.1 renombro el cheatcode `error()` a `err()` para evitar colision (#854):

```solidity
// ANTES (v1.16.0 -- ya no compila en 0.8.35)
error("Vault: amount must be > 0");

// DESPUES (v1.16.1 -- compatible con 0.8.28 y 0.8.35)
err("Vault: amount must be > 0");
```

Si los tests aun usan `error()` en handlers o invariantes, actualizar a `err()`. Esto no afecta handlers que usan `vm.expectRevert()` -- ese cheatcode no cambia de nombre.

---

## 4. Foundry Invariant Testing

Foundry is the primary tool. Install Forge and add a `foundry.toml` to `contracts/`.

### How it works

1. Forge deploys the contracts in `setUp()`.
2. For each **run**, Forge generates a sequence of up to **depth** random function calls on the `targetContract`.
3. After every call, all `invariant_*` functions are checked.
4. If any assertion fails, Forge prints the minimal call sequence that reproduces the failure (shrinking).

### `foundry.toml` -- `[invariant]` section

```toml
[invariant]
runs            = 500     # call sequences per group
depth           = 100     # calls per sequence (runs x depth total)
fail_on_revert  = true    # handler must not revert
show_metrics    = true    # selector call counts (debug)
shrink_run_limit = 5000   # minimize failing sequence
corpus_dir      = "cache/invariant-corpus"  # coverage-guided replay + v1.8.0 corpus seeding
workers         = auto    # v1.7.1+ default
assert_all      = true    # v1.7.1+ default
check_interval  = 2       # v1.7.1+ -- ~3.6x speedup (#13133)
max_time_delay  = 0       # max seconds between blocks (see S11a)
max_block_delay = 0       # max blocks between calls
```

Set `fail_on_revert = true` once handler bounds all inputs. Notes: `assert_all = true` evalua todas las `invariant_*` por run (#12587), `check_interval = 2` es la sweet spot para CryptoDuels (#13133), workers `auto` usa todos los cores (#15726).

### Gas Snapshot Changes in v1.8.3

v1.8.3 changed gas accounting for isolated tests with refunds ([#16864](https://github.com/foundry-rs/foundry/pull/16864), [#16442](https://github.com/foundry-rs/foundry/pull/16442), [#16490](https://github.com/foundry-rs/foundry/pull/16490)). If invariant tests use `startSnapshotGas`/`stopSnapshotGas` with refunding calls, **whole-test `forge snapshot` totals may differ from v1.8.1 baselines**. Review differences before regenerating affected baselines.

No change to invariant logic or assertions — only gas measurement numbers differ. Invariant `assertEq()` calls are unaffected.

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
    Vault public vault;
    IERC20Metadata public usdc;

    // Ghost variables -- track expected state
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
    assertEq(vault.collectedFees(), handler.ghost_expectedFees());
}
```

### `invariant_vrfIdempotency`

```solidity
function invariant_vrfIdempotency() public {
    assertEq(handler.ghost_duplicateResolveDelta(), 0);
}
```

Full implementations for accounting balance and inDuel consistency in `references/invariant-examples.md`.

---

## 7. Echidna (Maintenance Mode)

Echidna (Trail of Bits) is a property-based fuzzer written in Haskell with coverage-guided mutation and a Slither-fed seed dictionary. **Status as of 2026-09**: in maintenance -- Trail of Bits has shifted active development to Medusa (see S7b). Use Echidna only if your audit pipeline already depends on it; new projects should default to Medusa.

**When Echidna still fits:**
- Existing audit pipeline already uses `crytic-compile` + `echidna.yaml` and migration cost is high
- Need `dappfoundry` mode to run `invariant_*` Foundry tests through the Echidna engine
- Long multi-week campaigns where Echidna mature shrinking is more reliable than Medusa incipient sequence shrinking
- Last meaningful release tracked: `2.3.3` (Aug 2026 -- RPC retry improvements, Foundry reproducers)

### Echidna v2.3.3 -- Latest Release (2026-07-27)

Full changelog: [v2.3.2...v2.3.3](https://github.com/crytic/echidna/compare/v2.3.2...v2.3.3)

| Change | PR | Impact CryptoDuels |
|--------|-----|-------------------|
| **`excludeViewPure` option** | [#1552](https://github.com/crytic/echidna/pull/1552) | **CRITICAL**: evita falsos positivos en propiedades view/pure. Configurar `excludeViewPure: true` en `echidna.yaml`. |
| **Consistent failure reason reporting** | [#1572](https://github.com/crytic/echidna/pull/1572) | Mejora la legibilidad de logs de invariant failures en CI. |
| **Foundry reproducers con events** | [#1550](https://github.com/crytic/echidna/pull/1550) | Reproducers validan eventos alongside state -- util para Invariant 4 (VRF idempotency). |
| **Corpus distributed evenly across workers** | [#1565](https://github.com/crytic/echidna/pull/1565), [#1583](https://github.com/crytic/echidna/pull/1583) | Mejor distribucion de corpus en multi-worker. |
| **TLS/Alchemy fix** | [#1581](https://github.com/crytic/echidna/pull/1581) | Fix TLS handshake failures con RPC providers. |
| **hevm update** -- RPC retries with exponential backoff, `expectRevert` family support | [#1575](https://github.com/crytic/echidna/pull/1575), [#1580](https://github.com/crytic/echidna/pull/1580) | Menos false negatives contra Ronin RPC (backoff en HTTP 429). |
| **Two memory leaks fixed** | [#1577](https://github.com/crytic/echidna/pull/1577), [#1587](https://github.com/crytic/echidna/pull/1587) | Estabilidad en campanas largas. |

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
excludeViewPure: true         # v2.3.3+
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
| **Foundry `forge symbolic`** | Symbolic stateful invariant paths (opt-in preview, Z3) | **Complement** -- precision-loss in invariants 1+3 |
| **Foundry `forge test --mutate`** | Mutation testing -- validates test suite catches bugs | **Audit complement** -- validates invariant test quality |
| **Foundry `forge fuzz`** | Corpus replay, inspection, minimization | **Debug tool** -- reproduce + minimize invariant failures |
| **Medusa v1.5.1** | Parallel coverage-guided fuzzing, deeper campaigns | **Audit gate** -- overnight/CI campaigns, replaces Echidna |
| **Halmos** | Symbolic execution, proves bug absence | **Pre-audit gate** -- invariant 3 (fee math precision) |
| Echidna `2.3.3` | Mature Haskell engine, `dappfoundry` mode | Optional -- only if pipeline already integrated |
| Certora | Industrial formal verification | Out of scope for solo MVP |
| **Recon / create-chimera-app** | Unified scaffold running Foundry+Echidna+Medusa+Halmos | **Recommended starter** for new invariant repos |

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

Hardhat does NOT have native invariant testing -- use Foundry for that.

### Hardhat 3.18.0 -- Test Profiles y Breaking Changes

Hardhat **3.18.0 latest (2026-09-24, fuente: https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.18.0)**; proyecto instala **3.17.0**.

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

### CI determinism -- pin foundryup

Foundry release pipeline inmutable (#14496). Para CI:

```bash
foundryup --version v1.8.3   # en el workflow de CI
```

Pin la SHA del release para evitar breakage por nightly features. `foundryup` sin `--version` ok para dev-local.

**Security note:** v1.8.2 was pulled due to RUSTSEC-2026-0285 (rustls vulnerability, #16856). Always pin to v1.8.3+.

### Fuzz seed determinismo en CI

Foundry v1.7.1+ cambio fuzz seed a aleatorio (#13309). Reproducir failures reportados:

```bash
# Invariant corpus preservation: v1.8.3 preserves useful corpus entries (#16837)
# Previously some corpus entries were incorrectly discarded
corpus_dir = "cache/invariant-corpus"  # persists between runs
```

```yaml
- run: forge test --match-path "test/invariant/**" -vv
- if: failure()
  run: forge test --match-path "test/invariant/**" --fuzz-seed $(grep -oP 'Fuzzer seed: \K[0-9a-f]+' test-results.txt || echo 0)
```

O `--fuzz-seed=counter` para secuencial deterministico en CI. Para coverage max: usar aleatoriedad natural (`--fuzz-seed` sin flag; flaky failures requieren pasos extra para reproducir).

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

### Symbolic Follow-Up Improvement (v1.8.3+)

v1.8.3 added opt-in stateful branch-frontier artifacts and targeted symbolic follow-up that feeds invariant-failing sequences back into the corpus ([#16614](https://github.com/foundry-rs/foundry/pull/16614), [#16823](https://github.com/foundry-rs/foundry/pull/16823)). This improves the symbolic runner's ability to discover edge cases in invariants after initial fuzzing finds a failure.

For CryptoDuels invariant tests, this means: after `forge test --symbolic` finds an invariant violation, the symbolic follow-up can refine the failing sequence and potentially discover additional edge cases in the same property. Enable with the existing `--symbolic` flag — no config change needed.

Ghost variables live in the handler, not in the contract under test. They track the "expected" version of state so invariants can compare against on-chain actuals.

| Ghost variable | Tracks | Used in invariant |
|----------------|--------|-------------------|
| `ghost_totalDeposited` | Sum of all deposits | Cross-check accounting balance |
| `ghost_totalWithdrawn` | Sum of all withdrawals | Accounting lower bound |
| `ghost_expectedFees` | Sum of `(2 x entry x feeBps) / 10000` per resolved duel | `invariant_feeExactness` |
| `ghost_activeDuels` | Set of active duel IDs | `invariant_inDuelConsistency` |
| `ghost_duplicateResolveDelta` | State delta after duplicate VRF callback | `invariant_vrfIdempotency` |

**Caution:** Ghost variables that replicate contract logic can mask bugs if both the ghost and the contract have the same bug. Prefer reading state directly from the contract wherever possible; use ghosts only for cross-call accumulation that the contract does not expose.

---

## Reference material

El contenido de profundidad de este documento vive en [`references/11-guided-fuzzing.md`](references/11-guided-fuzzing.md): 11. Guided Fuzzing, 11a. Foundry v1.8.3 -- Updates from v1.7.1 to v1.8.3, 11b. Hardhat 3.x Invariant Config, 11f. Slither 0.11.6 -- Solidity 0.8.35 + ERC7201, 12. Anti-Patterns, 13. Reference Map.