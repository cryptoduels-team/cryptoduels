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

> **Verificado: 2026-08-11** — Medusa v1.0 confirmado como sucesor de Echidna (Trail of Bits priorización oficial, release 2026-03-10). Medusa scoreó **8/8** en el benchmark Cyfrin/devdacian 2026 contra 8 patrones de vulnerabilidad reales; única herramienta que captura el precision-loss bug de acumulación. Halmos (a16z) consolidado como capa symbolic complementaria. Echidna en mantenimiento activo (bug fixes únicamente). Foundry v1.7.1 (immutable release): `--fuzz-seed` efectivo en `forge coverage` para CI reproducible (#14610), `preserve reverts under expectEmit` (#14619), reverter-address enforcement for CREATE frames (#14615), pipeline de release inmutable (#14496). Foundry v1.7.0 nightly 2026-07-28: `workers = auto` default (#15726), `assert_all = true` default (#12587), cheatcode `vm.getSelectors` (#15767), JSON array length (#15793), `symbolic explore stateful-invariant-paths` (#15591), `minimize broken invariant corpus` (#15867), `warn on bool invariant returns` (#15853). Foundry 2026-08-03: fuzz replay runs preserved (#15996), multi-profile library linking (#16000). Hardhat 3.12.0: `--grep-exclude` flag (#8442), empty stack trace fix for Solidity test failures (-vvv) (#8472), invariant assertion stack trace fix (#8472). forge-std v1.16.1: `error()` renombrado a `err()` por Solidity 0.8.35 (#854). Pin foundryup releases en CI con `foundryup --version <tag>` para determinismo. Slither 0.11.6: soporte Solc 0.8.35 + ERC7201 comptime builtin (#3015).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/invariant-examples.md` — load only when writing Foundry or Echidna invariant test code
> - `references/medusa-halmos.md` — load only when configuring Medusa (parallel fuzzer) or Halmos (symbolic execution)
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

## 3b. forge-std v1.16.1 — `error()` → `err()` (Solidity 0.8.35)

Solidity 0.8.35 reserva `error` como keyword futura para tipos de errores personalizados. forge-std v1.16.1 renombró el cheatcode `error()` a `err()` para evitar colisión (#854):

```solidity
// ANTES (v1.16.0 — ya no compila en 0.8.35)
error("Vault: amount must be > 0");

// DESPUÉS (v1.16.1 — compatible con 0.8.28 y 0.8.35)
err("Vault: amount must be > 0");
```

Si los tests aún usan `error()` en handlers o invariantes, actualizar a `err()`. Esto no afecta handlers que usan `vm.expectRevert()` — ese cheatcode no cambia de nombre.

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
workers         = auto   # default since nightly 2026-07-15 (#15726); set explicit core count for determinism
assert_all      = true   # default since nightly 2026-07-15 (#12587); evaluates ALL invariant_* per run
```

Set `fail_on_revert = true` once your handler properly bounds all inputs — this forces every call to succeed and gives you confidence the fuzzer is reaching meaningful state.

> **Nota: `assert_all = true` por defecto** — Foundry nightly desde 2026-07-15 evalúa automáticamente todas las funciones `invariant_*` en cada run del fuzzer (#12587), en lugar de ejecutar solo una por run. Esto no afecta la semántica de las pruebas existentes; solo significa que más de una invariant se verifica por llamada del fuzzer. Si tienes invariants que leen la red (e.g. RPC calls), considera aislarse en `vm.createFork` antes de un deploy a mainnet.

> **Nota: workers `auto` por defecto** — Foundry nightly desde 2026-07-15 cambia el default de invariant workers a `auto` (#15726), que usa todos los cores disponibles. Para CI determinista, fija un valor explícito (ej. `workers = 2`) o usa `auto` con `RUST_LOG` para ver el paralelismo. El fast-path handler success gate (#15265) ya está en nightly, mejorando rendimiento ~2x en campañas largas.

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

Echidna (Trail of Bits) is a property-based fuzzer written in Haskell with coverage-guided mutation and a Slither-fed seed dictionary. **Status as of 2026-05**: in maintenance — Trail of Bits has shifted active development to Medusa (see §7b). Use Echidna only if your audit pipeline already depends on it; new projects should default to Medusa.

**When Echidna still fits:**
- Existing audit pipeline already uses `crytic-compile` + `echidna.yaml` and migration cost is high
- Need `dappfoundry` mode to run `invariant_*` Foundry tests through the Echidna engine
- Long multi-week campaigns (e.g., Badger DAO eBTC style) where Echidna's mature shrinking is more reliable than Medusa's incipient sequence shrinking — run both in parallel rather than pure-replacing
- Last meaningful release tracked: `2.2.x` series (Jan 2026 maintenance update)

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

**Medusa** (Trail of Bits, Go-based) is the parallelized successor to Echidna. **5–7x faster** on equivalent hardware via parallel workers + coverage guidance. As of 2026-03-10 it is the recommended primary fuzzer for new audit pipelines.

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
| Echidna | Mature Haskell engine, `dappfoundry` mode | Optional — only if pipeline already integrated |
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

Para nightly features (symbolic execution, workers=auto):

```bash
foundryup --version nightly-2026-08-03
```

Esto evita que `forge test` falle por un feature nuevo que rompe la compatidad de los tests (ej. `error()` → `err()` en forge-std v1.16.1). Para dev-local, `foundryup` sin `--version` está bien.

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

### New cheatcodes (Foundry nightly ≥2026-07-17)

| Cheatcode | Use in invariant tests |
|-----------|----------------------|
| `vm.getSelectors(address)` | Get all selectors of a contract — useful for dynamic `targetSelector` setup without hardcoding |
| JSON array length (`vm.parseJson` + array `.length`) | Read dynamic array lengths from JSON — useful for reading test fixtures with variable-size player lists |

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

## 11a. Foundry 2026-08-03 — Recent Fixes

Two Foundry fixes landed on 2026-08-03 that affect invariant test campaigns:

### Fuzz Replay Runs Preserved (#15996)

Previously, persisted fuzz failure replay runs consumed the campaign's generated fuzz runs budget, reducing overall coverage and wasting reproduction metadata. The fix ensures replayed runs don't count against the generated run limit, preserving both campaign coverage and failure reproduction metadata. No config change needed — behavior applies automatically when `corpus_dir` is configured.

### Multi-Profile Library Linking (#16000)

Forge flattened library artifacts by `(path, name)` when linking, causing collisions when the same library is compiled under multiple compiler profiles. The fix tracks library addresses per artifact, giving each consumer the complete transitive address map for its selected variants. Legacy flattened APIs continue rejecting lossy mappings rather than silently selecting artifacts. This matters if the invariant test suite depends on libraries compiled with different profiles (e.g., debug vs release).

---

## 11c. Foundry v1.7.1 — Immutable Release (CRITICAL)

Foundry v1.0.0+ lanzado con pipeline de release **inmutable** ([#14496](https://github.com/foundry-rs/foundry/pull/14496)). Esto significa que cada release es definitivo — no hay nightly rollbacks, no versions mutables. Para CI y determinismo absoluto:

```bash
# CI — pin exact version (inmutable, no cambia)
foundryup --version v1.7.1

# Dev-local — ok para iteracion rapida
foundryup
```

**Cambios relevantes para invariant testing:**

| Change | Impacto en CryptoDuels | Fuente |
|--------|----------------------|--------|
| `--fuzz-seed` efectivo en `forge coverage` | CI reproducible: fijar seed en workflow de coverage para resultados consistentes entre runs. Ideal para regression de invariants fallidas. | [#14610](https://github.com/foundry-rs/foundry/pull/14610) |
| `preserve reverts under expectEmit` | Tests de eventos con `expectEmit` + revert ya no pierden datos del emit. **Crítico para VRF callback tests**: si un handler hace `expectEmit` del `RandomnessFulfilled` antes de un revert, el evento se preserva. | [#14615](https://github.com/foundry-rs/foundry/pull/14619) |
| Reverter-address enforcement for CREATE frames | Tests de VRF mock con CREATE validan el address correcto. Si el MockVRF usa CREATE para instanciar un contract, Foundry fuerza el address esperado. | [#14619](https://github.com/foundry-rs/foundry/pull/14615) |

---

## 11d. Slither 0.11.6 — Solidity 0.8.35 + ERC7201

Slither 0.11.6 añade soporte para Solc 0.8.35 y el builtin comptime `ERC7201` ([#3015](https://github.com/crytic/slither/pull/3015)).

Para CryptoDuels:
- **Solc 0.8.35**: relevante si el proyecto migra a 0.8.36 (última compiler). Slither 0.11.6 detecta correctamente los warnings y patterns de 0.8.35+.
- **ERC7201 comptime**: si CryptoDuels implementa namespaces de storage via ERC7201 (hash de nombre de contrato para evitar storage collisions en UUPS upgradeable), Slither 0.11.6 incluye rules específicas para detectar violations de ERC7201. Por ahora no aplica — Vault no usa namespaces — pero tener Slither 0.11.6 preparado para cuando se migre.

---

## 12. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| No handler contract | 99%+ of calls revert — no meaningful state reached | Always write a handler for complex contracts |
| Unbounded `amount` in handler | Arithmetic overflow or irrelevant reverts | `bound(amount, 1e6, 1e12)` |
| `assume` for every precondition | Hits `max_assume_rejects`, run aborts | Use `bound` and `deal` instead |
| `fail_on_revert = false` without tracking | Reverts silently skipped — false confidence | Enable after handler is bounded; track call counts |
| Ghost variables replicating contract logic | Masks bugs present in both | Read contract state directly in invariants |
| `targetContract(address(vault))` directly | Fuzzer calls internal helpers, hits access controls | Target only the handler |
| Single actor in handler | Misses multi-player interaction bugs | Use actor array with at least 5 addresses |
| No VRF duplicate-callback test | Idempotency bug undetected | `MockVRF.fulfillTwice()` in handler |
| Testing only happy path sequences | Cancellation, pausing paths ignored | Add `cancelDuel`, `pause` to handler selectors |
| Low `depth` (default 15) | Doesn't reach complex multi-step states | Set `depth = 100` for accounting invariants |
| No `corpus_dir` in CI | Coverage gains not replayed across runs | Configure `corpus_dir` in `foundry.toml` |
| Invariant function that reads only one player | Misses balance-shift between players | Iterate all actors in every accounting invariant |

---

### OpenZeppelin v5.6.x — `tryGetDecimals()` (Jul 2026)

OpenZeppelin v5.6.0+ añadió `SafeERC20.tryGetDecimals()` como patrón seguro para obtener decimals de tokens no verificados ([PR #6482](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6482)). Para invariant tests con USDC verificado en Ronin no aplica (USDC decimals = 6 conocido), pero si los tests se reutilizan con tokens cross-chain o no verificados, preferir `tryGetDecimals()` sobre `IERC20Metadata(address(token)).decimals()` para evitar revert en tokens sin decimals.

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
| Halmos stateful invariants guide | https://a16zcrypto.com/posts/article/implementing-stateful-invariant-testing-with-halmos/ |
| Recon / create-chimera-app starter | https://github.com/Recon-Fuzz/create-chimera-app |
| Solidity fuzzer benchmark (devdacian/Cyfrin) — 2026 Medusa 8/8 result | https://github.com/devdacian/solidity-fuzzing-comparison |
| Hardhat 3.12.0 release (grep-exclude, stack trace fixes) | https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.12.0 |
| Foundry fuzz replay runs preserved (#15996) | https://github.com/foundry-rs/foundry/pull/15996 |
| Foundry multi-profile library linking (#16000) | https://github.com/foundry-rs/foundry/pull/16000 |
| Foundry v1.7.1 immutable release pipeline (#14496) | https://github.com/foundry-rs/foundry/pull/14496 |
| Foundry --fuzz-seed in forge coverage (#14610) | https://github.com/foundry-rs/foundry/pull/14610 |
| Foundry preserve reverts under expectEmit (#14619) | https://github.com/foundry-rs/foundry/pull/14619 |
| Foundry reverter-address for CREATE frames (#14615) | https://github.com/foundry-rs/foundry/pull/14615 |
| Slither 0.11.6 — Solc 0.8.35 + ERC7201 support (#3015) | https://github.com/crytic/slither/pull/3015 |
| fast-check ^4.8.0 (property-based for worker/JS layer) | `.opencode/skills/vitest-worker-testing` |
| Foundry fuzzing metrics JSON output format | https://getfoundry.sh/forge/advanced-testing/invariant-testing |
