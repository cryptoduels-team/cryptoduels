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

> **Verificado: 2026-09-08** -- Foundry **v1.8.1** (ultima estable): `--isolate` es **DEFAULT** ([#15226](https://github.com/foundry-rs/foundry/pull/15226)); symbolic testing nativo `forge test --symbolic` ([#14796](https://github.com/foundry-rs/foundry/pull/14796)); mutation testing `forge test --mutate` ([#13091](https://github.com/foundry-rs/foundry/pull/13091)); `forge fuzz` CLI ([#14522](https://github.com/foundry-rs/foundry/pull/14522)); fuzzer corpus seeding + ~18-19% mas rapido ([#15220](https://github.com/foundry-rs/foundry/pull/15220)). Medusa **v1.5.1**: cheatcodes `assert*` ([PR #806](https://github.com/crytic/medusa/pull/806)); memory leak fixes ([#812](https://github.com/crytic/medusa/pull/812)). Echidna v2.3.3 mantenimiento. Halmos symbolic complementario. forge-std v1.16.2, Slither 0.11.6, Hardhat 3.12.0 sin delta. Pin `foundryup --version <tag>` en CI.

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

The four formal invariants in `docs/SECURITY.md` are the primary targets for this test suite.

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

### CI determinism -- pin foundryup

Foundry release pipeline inmutable (#14496). Para CI:

```bash
foundryup --version v1.8.1   # en el workflow de CI
```

Pin la SHA del release para evitar breakage por nightly features. `foundryup` sin `--version` ok para dev-local.

### Fuzz seed determinismo en CI

Foundry v1.7.1+ cambio fuzz seed a aleatorio (#13309). Reproducir failures reportados:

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

## 10. Ghost Variables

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

## 11. Guided Fuzzing

### Cheatcodes and patterns (Foundry v1.8.1)

| Cheatcode/Feature | Use in invariant tests |
|-------------------|----------------------|
| `vm.getSelectors(address)` | Get all selectors of a contract -- useful for dynamic `targetSelector` setup |
| JSON array length (`vm.parseJson` + `.length`) | Read dynamic array lengths from JSON -- useful for variable-size player fixtures |
| **call_override reentrancy** | Foundry detecta ETH reentrancy automaticamente en invariants (#13127) |

Example -- dynamic selector targeting:

```solidity
bytes4[] memory sels = vm.getSelectors(address(handler));
targetSelector(FuzzSelector({ addr: address(handler), selectors: sels }));
```

### `forge test --symbolic` -- Native Symbolic Testing (v1.8.0, stable)

Foundry v1.8.0 promotes symbolic execution from nightly to a stable opt-in flag ([#14796](https://github.com/foundry-rs/foundry/pull/14796)). Runs Z3 locally, generates counterexamples as regression tests with `--emit-regression`.

**CryptoDuels relevance -- CRITICAL for Invariant 3 (Fee Exactness):**

```bash
# Run symbolic exploration alongside invariant fuzzing
forge test --match-path "test/invariant/**" --symbolic

# Emit counterexamples as regression tests
forge test --match-path "test/invariant/**" --symbolic --emit-regression
```

Symbolic testing proves fee math precision: `(entryA * feeBps) / 10000 + (entryB * feeBps) / 10000 == (entryA + entryB) * feeBps / 10000` holds under bounded inputs. Combined with bounded arithmetic identities and saturating mul (#16200, #16171), this provides a formal proof layer that fuzzing alone cannot guarantee.

### `forge test --mutate` -- Mutation Testing (v1.8.0, stable)

Foundry v1.8.0 adds native mutation testing ([#13091](https://github.com/foundry-rs/foundry/pull/13091)). Mutates Solidity source and checks if the test suite catches each mutation -- validates that invariant tests are actually effective.

```bash
# Run mutation testing on invariant test suite
forge test --match-path "test/invariant/**" --mutate
```

**CryptoDuels use case:** after writing the 4 invariant tests, run `--mutate` to verify each invariant catches real bugs. If a mutation survives, the invariant is too weak or the handler does not exercise the mutated code path.

### `forge fuzz` -- Corpus Replay and Inspection (v1.8.0, stable)

Foundry v1.8.0 adds the `forge fuzz` CLI for managing persisted fuzz corpora ([#14522](https://github.com/foundry-rs/foundry/pull/14522)):

```bash
forge fuzz run <test>      # replay corpus entries
forge fuzz replay <test>   # replay specific failure
forge fuzz inspect <test>  # inspect corpus entries
forge fuzz minimize <test> # minimize failing input
```

**CryptoDuels use case:** when an invariant failure is found, use `forge fuzz minimize` to get the minimal call sequence. This replaces manual shrinking and integrates with `corpus_dir` for CI replay.

### Corpus Seeding from Observed Calls (v1.8.0)

Foundry v1.8.0 improves the fuzzer with corpus seeding from observed calls during test execution ([#15220](https://github.com/foundry-rs/foundry/pull/15220)). The fuzzer now seeds the invariant corpus with function calls it observes during `setUp()` and handler execution, plus constant folding and collision-free edge coverage. Result: ~18-19% faster campaign execution and better initial coverage.

**CryptoDuels impact:** the handler `setUp()` (deploying Vault, minting USDC, creating actors) now contributes to corpus seeding -- the fuzzer starts from a more realistic initial state. No config change needed.

### Minimize broken invariant corpus (Foundry v1.7.1+)

Foundry automatically minimizes the broken invariant corpus when an assertion fails, producing a minimal call sequence that still reproduces the failure (#15867). No config change needed -- it runs automatically when an invariant fails.

---
## 11a. Foundry v1.8.1 -- Major Updates

Foundry v1.8.1 is the current stable release (regression fixes post v1.8.0). Key changes that affect invariant testing:

### BREAKING: `--isolate` is DEFAULT (v1.8.0, #15226)

**Foundry v1.8.0 changes the default execution model.** Every top-level call now runs in an isolated EVM/transaction context. This is the biggest behavioral change since v1.7.1.

```toml
# foundry.toml -- isolate is now the DEFAULT
[profile.default]
isolate = true   # explicit -- was already the default since v1.8.0
```

**Impact on CryptoDuels invariant handlers:**
- **Gas snapshots change** -- each handler call now has its own gas context; gas-heavy deposit+createDuel sequences report differently
- **CREATE addresses change** -- contracts created within isolated calls get different addresses; handlers that depend on CREATE ordering may need adjustment
- **Traces are per-tx** -- each top-level handler call gets its own trace, making multi-step flows easier to debug but harder to correlate in a single trace

```bash
# If you need the OLD shared-context behavior (rare for invariant tests):
forge test --no-isolate
# Or in foundry.toml:
# isolate = false
```

**CryptoDuels recommendation:** keep `isolate = true` (default) for invariant tests. The isolated model is safer for fund-handling contracts -- a revert in one handler call does not pollute state for the next. The VaultHandler pattern (S5) already enforces preconditions per-call, so isolation is the correct model. Only use `--no-isolate` if you explicitly need cross-call state leakage in the handler.

### BREAKING: Fuzz Seed Random by Default (#13309)

`forge test` es ahora **no-deterministico por defecto** -- cada run genera un nuevo fuzz seed aleatorio.

**Impacto en CryptoDuels:** local dev -- diferentes fuzz paths cada run (mas cobertura, pero failures no reproducibles); CI -- usar `--fuzz-seed <valor>` para reproducer, o `--fuzz-seed=counter` para secuencial deterministico.

```bash
forge test --fuzz-seed 0x1234567890abcdef      # reproduce reported failure
forge test --fuzz-seed counter                  # CI deterministico
```

Para coverage max en invariantes: no usar `--fuzz-seed` (aleatoriedad natural es mejor).

### `check_interval` Config -- 3.6x Faster Invariant Runs (#13133)

New `[invariant]` config option: `check_interval = N`. Controls how many fuzz calls occur between invariant checks.

```toml
[invariant]
runs          = 500
depth         = 100
fail_on_revert = true
check_interval = 2    # check after every 2 calls
show_metrics    = true
```

With `check_interval = 2`, campaigns run ~3.6x faster with no meaningful loss in bug-detection capability.

### Time-Based Invariant Fuzzing (#12616)

```toml
[invariant]
max_time_delay  = 0        # max seconds between blocks (0 = no cap)
max_block_delay = 0        # max blocks between calls (0 = no cap)
```

**CryptoDuels use case:** for VRF callbacks time-divergent, set `max_time_delay = 86400` (1 day) to explore sequences where hours pass between calls.

### Invariant Optimization Mode (#13196)

Invariant functions can return `int256` to specify optimization targets (worst-case mode):

```solidity
function invariant_feeDrift() external returns (int256) {
    return int256(vault.collectedFees()) - int256(handler.ghost_expectedFees());
}
```

Complements Medusa `optimizationTesting` with the same native Foundry mechanism.

### `forge test --symbolic` -- Stable (v1.8.0, #14796)

Promoted from nightly to stable. Opt-in via `--symbolic` flag. Z3 runs locally. Counterexamples emitted as regression tests with `--emit-regression`. See S11 for CryptoDuels-specific usage.

### `forge test --mutate` -- Stable (v1.8.0, #13091)

Native mutation testing. See S11 for CryptoDuels-specific usage.

### `forge fuzz` CLI -- Stable (v1.8.0, #14522)

Corpus management: run, replay, inspect, minimize. See S11 for CryptoDuels-specific usage.

### Fuzzer Improvements (v1.8.0, #15220)

Corpus seeding from observed calls, constant folding, collision-free edge coverage, campaign sharding, per-test-contract grouping. ~18-19% faster. See S11.

### v1.7.1 Patches (still in v1.8.1)

- `expectRevert` no reverter para CREATE frames (#14615)
- `expectEmit` ahora preserva reverts en todos los casos (#14615)
- `--fuzz-seed` efectivo en `forge coverage` (#14610)

### Osaka Hardfork Default (#13112)

Osaka es ahora el default hardfork. `block.number` y `block.timestamp` retornan `uint64` en vez de `uint256`. Casts uint64 -> uint256 son implicitos, tests con `block.number` como fuzz input bound no necesitan cambios.

---
## 11b. Hardhat 3.x Invariant Config

Hardhat 3.11.1 introduces new config options for Solidity tests affecting invariant/fuzz campaigns:

| Option | Purpose | Example |
|--------|---------|---------|
| `memoryLimit` | Cap memory per test (prevents OOM on long campaigns) | `memoryLimit = 104857600` (100MB) |
| `fuzz.timeout` | Max ms per fuzz run before aborting | `timeout = 30000` (30s) |
| `invariant.timeout` | Max ms per invariant campaign | `timeout = 300000` (5min) |

```ts
solidity: {
  tests: {
    memoryLimit: 104857600,
    fuzz: { timeout: 30000 },
    invariant: { timeout: 300000 },
  },
},
```

> **Hardhat 3.12.0 note:** `--grep-exclude` para Solidity y Mocha tests (#8442). Hardhat 3.12 fijo stack trace issues: Solidity test failure messages con `-vvv` ahora muestran stack trace completo (#8472).

Unguided fuzzing (no handler) wastes most runs on reverts. Guided fuzzing techniques:

| Technique | Implementation |
|-----------|---------------|
| `bound(x, min, max)` | Constrain random inputs to valid ranges |
| Actor seeding | `actors[bound(seed, 0, actors.length - 1)]` -- realistic `msg.sender` |
| `deal(token, actor, amount)` | Ensure actor always has funds before deposit |
| `assume(condition)` | Skip this call if precondition unmet (use sparingly -- triggers `max_assume_rejects`) |
| `fail_on_revert = true` | Force all handler calls to succeed -- maximizes meaningful depth |
| `corpus_dir` | Coverage-guided replay -- re-use sequences that found new code paths |
| `show_metrics = true` | Reveal which selectors are never called (detect dead test paths) |
| `afterInvariant()` | Post-campaign hook -- called once after all runs complete |

**`afterInvariant()` pattern:** Declare alongside `setUp()`. Fires after entire fuzzing campaign -- ideal for drain-all final checks too expensive per-call.

```solidity
function afterInvariant() public {
    for (uint256 i = 0; i < handler.activeDuelCount(); i++) { /* close all escrow */ }
    assertEq(usdc.balanceOf(address(vault)), 0, "Funds trapped in vault post-campaign");
}
```

Prefer `bound` over `assume`. `assume` rejections count against `max_assume_rejects` (default 65536) and abort the run when exceeded.

---

## 11f. Slither 0.11.6 -- Solidity 0.8.35 + ERC7201

Slither 0.11.6 anhade soporte para Solc 0.8.35 y el builtin comptime `ERC7201` ([#3015](https://github.com/crytic/slither/pull/3015)).

Para CryptoDuels:
- **Solc 0.8.35**: relevante si el proyecto migra a 0.8.36 (ultima compiler).
- **ERC7201 comptime**: si CryptoDuels implementa namespaces de storage via ERC7201, Slither 0.11.6 incluye rules especificas para detectar violations.

---

## 12. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| No handler contract | 99%+ calls revert -- no meaningful state | Always write a handler for complex contracts |
| Unbounded `amount` in handler | Overflow or irrelevant reverts | `bound(amount, 1e6, 1e12)` |
| `assume` for every precondition | Hits `max_assume_rejects`, run aborts | Use `bound` and `deal` instead |
| `fail_on_revert = false` sin tracking | Reverts silently skipped -- false confidence | Enable despues de handler bounded; track call counts |
| Ghost variables replican logica del contrato | Masks bugs en ambos | Read contract state directly en invariants |
| `targetContract(address(vault))` directo | Fuzzer calls internal helpers, hits access controls | Target solo el handler |
| Single actor en handler | Misses multi-player bugs | Use actor array con >=5 addresses |
| No VRF duplicate-callback test | Idempotency bug undetected | `MockVRF.fulfillTwice()` en handler |
| Testing solo happy path | Cancelacion y pausing ignorados | Add `cancelDuel`, `pause` a handler selectors |
| `depth` bajo (default 15) | No alcanza complex multi-step states | Set `depth = 100` para accounting invariants |
| No `corpus_dir` en CI | Coverage gains no replayed | Configure `corpus_dir` en `foundry.toml` |
| Invariant lee solo un player | Misses balance-shift entre players | Iterate todos los actors en cada accounting invariant |

---

### OpenZeppelin v5.6.x -- `tryGetDecimals()` (Jul 2026)

OpenZeppelin v5.6.0+ anhadio `SafeERC20.tryGetDecimals()` para obtener decimals de tokens no verificados ([#6482](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6482)). Para invariant tests con USDC verificado en Ronin no aplica (decimals=6 conocido), pero para tests reutilizables con tokens cross-chain, preferir `tryGetDecimals()` sobre `IERC20Metadata(address(token)).decimals()`.

---
## 13. Reference Map

| Topic | Resource |
|-------|----------|
| Full handler + invariant test code | `references/invariant-examples.md` |
| Medusa config + Halmos stateful patterns | `references/medusa-halmos.md` |
| Hardhat test patterns | `.opencode/skills/solidity-testing` |
| Security invariant definitions | `docs/SECURITY.md` |
| Ronin VRF interface | `.opencode/skills/solidity-ronin` |
| DeFi security audit checklist | `.opencode/skills/defi-security` |
| Foundry official invariant docs | https://getfoundry.sh/forge/advanced-testing/invariant-testing/ |
| WETH handler reference | https://github.com/horsefacts/weth-invariant-testing |
| Echidna repository | https://github.com/crytic/echidna |
| Medusa repository | https://github.com/crytic/medusa |
| Halmos (a16z symbolic) | https://github.com/a16z/halmos |
| Solidity fuzzer benchmark (devdacian/Cyfrin) | https://github.com/devdacian/solidity-fuzzing-comparison |
| Hardhat 3.12.0 release | https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.12.0 |
| **Foundry v1.8.1 release** | https://github.com/foundry-rs/foundry/releases |
| **BREAKING: --isolate default (#15226)** | https://github.com/foundry-rs/foundry/pull/15226 |
| **forge test --symbolic (#14796)** | https://github.com/foundry-rs/foundry/pull/14796 |
| **forge test --mutate (#13091)** | https://github.com/foundry-rs/foundry/pull/13091 |
| **forge fuzz CLI (#14522)** | https://github.com/foundry-rs/foundry/pull/14522 |
| **Fuzzer corpus seeding + 18-19% faster (#15220)** | https://github.com/foundry-rs/foundry/pull/15220 |
| **BREAKING: Fuzz seed random default (#13309)** | https://github.com/foundry-rs/foundry/pull/13309 |
| **check_interval speedup 3.6x (#13133)** | https://github.com/foundry-rs/foundry/pull/13133 |
| **Time-based invariant fuzzing (#12616)** | https://github.com/foundry-rs/foundry/pull/12616 |
| **Invariant optimization mode int256 (#13196)** | https://github.com/foundry-rs/foundry/pull/13196 |
| **Breaking: unresolved imports fail compile (#12848)** | https://github.com/foundry-rs/foundry/pull/12848 |
| **copyStorage/setArbitraryStorage unsafe** | https://github.com/foundry-rs/foundry/pull/13882 |
| **Osaka hardfork default (#13112)** | https://github.com/foundry-rs/foundry/pull/13112 |
| **Echidna v2.3.3 release** | https://github.com/crytic/echidna/releases/tag/v2.3.3 |
| **Echidna v2.3.3: excludeViewPure (#1552)** | https://github.com/crytic/echidna/pull/1552 |
| **Medusa v1.5.1: assert* cheatcodes (#806)** | https://github.com/crytic/medusa/pull/806 |
| **Medusa v1.5.1: memory leak fixes (#812)** | https://github.com/crytic/medusa/pull/812 |
| Foundry immutable release pipeline (#14496) | https://github.com/foundry-rs/foundry/pull/14496 |
| Foundry expectRevert CREATE frames (#14615) | https://github.com/foundry-rs/foundry/pull/14615 |
| Foundry --fuzz-seed in forge coverage (#14610) | https://github.com/foundry-rs/foundry/pull/14610 |
| Slither 0.11.6 -- Solc 0.8.35 + ERC7201 (#3015) | https://github.com/crytic/slither/pull/3015 |
| fast-check ^4.9.0 (property-based for worker/JS) | `.opencode/skills/vitest-worker-testing` |
| Foundry fuzzing metrics JSON output | https://getfoundry.sh/forge/advanced-testing/invariant-testing |
| forge-std v1.16.2: Vm interface cheatcodes (#872) | https://github.com/foundry-rs/forge-std/pull/872 |
| forge-std v1.16.1: error->err (#854) | https://github.com/foundry-rs/forge-std/pull/854 |
| Foundry: expectDelegateCall (#16192) | https://github.com/foundry-rs/foundry/pull/16192 |
| Foundry: SECP256k1 EC arithmetic (#16160) | https://github.com/foundry-rs/foundry/pull/16160 |
| Foundry: symbolic bounded arithmetic (#16200) | https://github.com/foundry-rs/foundry/pull/16200 |
| Foundry: unified campaign execution 2-3x faster (#15837) | https://github.com/foundry-rs/foundry/pull/15837 |
| Foundry: cover empty special functions (#16130) | https://github.com/foundry-rs/foundry/pull/16130 |
| Foundry: storage hooks stabilized (#16286) | https://github.com/foundry-rs/foundry/pull/16286 |
| Foundry: expectRevert match EVM errors (#16294) | https://github.com/foundry-rs/foundry/pull/16294 |
| Echidna v2.3.3: corpus workers (#1565) | https://github.com/crytic/echidna/pull/1565 |
| Echidna v2.3.3: hevm update (#1575) | https://github.com/crytic/echidna/pull/1575 |
| Echidna v2.3.0 breaking | https://github.com/crytic/echidna/releases/tag/v2.3.0 |
