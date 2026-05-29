---
name: contract-invariant-testing
description: >-
  Property-based and invariant testing for CryptoDuels smart contracts.
  Foundry stateful invariant tests (forge invariant), Echidna property
  testing, Hardhat fuzz integration, testing the 5 formal invariants
  (accounting balance+accumulatedFees, inDuel consistency, VRF idempotency,
  fee exactness, struct fields sentinel), handler contracts, target selectors,
  guided vs unguided fuzzing, and VRF callback edge case testing.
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

> **Verificado: 2026-05-29** — **Medusa v1.2.0**: branch coverage, `startPrank`/`stopPrank` nativos, `PruneFrequency`, 8/8 benchmark Cyfrin/devdacian 2026. **Echidna 2.3.0**: `--sym-exec true` (Bitwuzla/cvc5/Z3), zero reescritura. **Foundry v1.6.0-rc1**: workers paralelos (3.6x), `check_interval`, Osaka default; v1.5.0 multi-replay shrinking; v1.4.0 elimina `proptest` (+11.41% perf), corpus scoped per suite; `timeout`+`corpus_dir` desde v1.3.0.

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
| 1 | Accounting balance | `sum(balances[]) + sum(activeEscrows[]) + sum(accumulatedFees[]) == USDC.balanceOf(contract)` — pull-pattern fees included | `assertEq(sumBalances + sumEscrows + sumFees, usdc.balanceOf(address(vault)))` |
| 2 | inDuel consistency | `inDuel[player] == true` iff player has an active duel | `assertEq(inDuel[p], activeDuelExists(p))` |
| 3 | VRF idempotency | `duel.status == ACTIVE` checked before resolution — late callbacks are no-ops | Resolving a RESOLVED/CANCELLED duel changes no state |
| 4 | Fee exactness | `fee == (2 × entryAmount × feeBps) / 10000` — floor division, remainder absorbed by winner prize | `assertEq(collectedFees, ghost_expectedFees)` |
| 5 | Struct fields sentinel | TypeScript constant `DUEL_FIELD` indices match on-chain `struct Duel` field order | TS sentinel test (`duel-field.sentinel.test.ts`) — NOT a `forge invariant_*` function |

Invariants 1–4 must be asserted in `invariant_` functions that run after every fuzzer call. Invariant 5 is a Hardhat/TS sentinel — see `docs/SECURITY.md §INV-StructFieldsAlignment`.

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
runs             = 500    # number of call sequences per invariant group
depth            = 100    # calls per sequence (total calls = runs × depth)
fail_on_revert   = true   # require handler functions to not revert
show_metrics     = true   # print selector call counts (debug aid)
shrink_run_limit = 5000   # v1.5.0+: replays múltiples hasta completar todos los shrinks
corpus_dir       = "cache/invariant-corpus"  # v1.3.0+: coverage-guided replay
timeout          = 0      # v1.3.0+: time-based campaign (seconds, 0 = run-count mode)
check_interval   = 1      # v1.6.0+: assert invariants each N calls (default 1; mayor = +velocidad)
# extra_output = ["storageLayout"]  # v1.3.0+: type-aware value generation (typed storage sampling)
```

Set `fail_on_revert = true` once your handler properly bounds all inputs — this forces every call to succeed and gives you confidence the fuzzer is reaching meaningful state.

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
    uint256 sumFees;
    address[] memory players = handler.getActors();
    address[] memory feeReceivers = handler.getFeeReceivers();
    for (uint256 i = 0; i < players.length; i++) {
        sumBalances += vault.balances(players[i]);
    }
    for (uint256 i = 0; i < handler.activeDuelCount(); i++) {
        sumEscrows += handler.escrowOf(i);
    }
    for (uint256 i = 0; i < feeReceivers.length; i++) {
        sumFees += vault.accumulatedFees(feeReceivers[i]);
    }
    assertEq(sumBalances + sumEscrows + sumFees, usdc.balanceOf(address(vault)));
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

## 7. Echidna 2.3 (Active — Symbolic Mode Added)

Echidna (Trail of Bits) is a property-based fuzzer written in Haskell. **Status as of 2026-05-06**: active development — v2.3.0 adds symbolic execution + verification mode (Bitwuzla/cvc5/Z3 solvers). No longer maintenance-only.

**New in Echidna 2.3.0:**
- **Verification mode**: exhaustive single-transaction analysis (similar to Halmos), provides formal guarantees
- **Traditional hybrid mode**: classic fuzzing augmented by symbolic corpus exploration
- **Foundry reproducer generation**: failed assertions produce `forge test`-compatible files
- **Removed**: Etheno integration, `estimateGas`, `symExecConcolic` — check before upgrading
- Full detail in `references/medusa-halmos.md` §3

**When Echidna 2.3 fits for CryptoDuels:**
- Want verification mode for stateless invariants without a separate Halmos pipeline
- Existing `echidna.yaml` + `crytic-compile` already in the pipeline
- Long multi-week campaigns where mature shrinking + symbolic search adds value

**Property naming:** `echidna_` prefix, no arguments, returns `bool`.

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

## 7b. Medusa v1.2.0 (Successor — 2026 Standard)

**Medusa v1.2.0** (Trail of Bits, Go-based) es el sucesor paralelo de Echidna. **5–7x más rápido** en hardware equivalente. Cambios clave frente a v1.1.1: `startPrank`/`stopPrank`/`getCode` nativos, branch coverage (mejor que PC coverage), revert reports, corpus pruning (`PruneFrequency`), soporte librerías externas. Detalle completo en `references/medusa-halmos.md` §1.

**Para CryptoDuels:** el `VaultHandler` del §5 funciona directamente. `targetContracts` equivale a `targetContract(address)` de Foundry. Propiedades `echidna_`-prefixed funcionan sin cambios. `optimizationTesting` busca la secuencia que maximiza el delta de fees — ideal para Invariante 3. En el benchmark 2026 Cyfrin/devdacian (8 patrones de exploit reales), Medusa scored **8/8** — único que captura el precision-loss de acumulación.

**Key differentiators vs. Echidna:** parallel workers, branch coverage-guided mutation, `PruneFrequency`, `optimizationTesting` (adversarial fee drift), `startPrank`/`stopPrank` nativos, JSON config.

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

**Coverage of the forge invariants 1–4 (#5 is a TS sentinel):**

| Invariant | Fuzzer (Foundry/Medusa) | Halmos | Verdict |
|-----------|-------------------------|--------|---------|
| 1 — Accounting balance | Strong | Stronger (proves no counterexample) | Halmos as audit gate |
| 2 — inDuel consistency | Adequate | Cheap to add | Both |
| 3 — Fee exactness (precision loss) | Often misses (Foundry/Medusa) | Catches | **Halmos or Echidna 2.3 verification mode** |
| 4 — VRF idempotency | Adequate | Hard (stateful) | Fuzzer only |

**Run:** `halmos --contract VaultHalmosTest`

Full `check_*` examples (stateless + bounded-stateful workaround) and pre-deploy CI workflow in `references/medusa-halmos.md` §2.

---

## 7d. Tooling Decision Matrix (2026)

| Tool | Strength | CryptoDuels Role |
|------|----------|------------------|
| **Foundry `forge invariant`** | Native handler/ghost ergonomics, fast iteration; v1.6.0+ parallelized | **Primary** — all 4 invariants, dev loop |
| **Medusa v1.2.0** | Branch coverage-guided, parallel, `startPrank` nativo, corpus pruning | **Audit gate** — overnight/CI campaigns, replaces Echidna |
| **Halmos** | Symbolic execution, proves bug absence | **Pre-audit gate** — invariant 3 (fee math precision), stateless properties |
| Echidna 2.3 | Mature Haskell engine + **symbolic verification mode** | Opt-in — stateless formal proofs without separate Halmos install |
| Certora | Industrial formal verification | Out of scope for solo MVP (commercial license, hours of setup per spec) |
| **Recon / create-chimera-app** | Unified scaffold + VS Code extension running Foundry+Echidna+Medusa+Halmos in parallel | **Recommended starter** for new invariant repos — zero config wiring |

**CryptoDuels strategy:** Foundry primary in dev. Medusa nightly in CI on `main`. Halmos as pre-deploy gate for fee/accounting math. Skip Echidna unless we hit a Medusa regression.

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
| `ghost_accumulatedFees` | Expected sum of `accumulatedFees[receiver]` across fee receivers | `invariant_accountingBalance` |
| `ghost_duplicateResolveDelta` | State delta after duplicate VRF callback | `invariant_vrfIdempotency` |

**Caution:** Ghost variables that replicate contract logic can mask bugs if both the ghost and the contract have the same bug. Prefer reading state directly from the contract wherever possible; use ghosts only for cross-call accumulation that the contract does not expose.

---

## 11. Guided Fuzzing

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
| `check_interval` | v1.6.0+: assert invariants every N calls instead of every call — reduce overhead on expensive assertions; `check_interval = 10` da ~3.6x speedup en campañas largas |
| Parallel workers (v1.6.0+) | `forge test` distribuye runs en workers multi-core; cada worker mantiene su propio corpus y sincroniza con corpus maestro |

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

## 13. Reference Map

| Topic | Resource |
|-------|----------|
| Full handler + invariant test code | `references/invariant-examples.md` |
| Medusa config + Halmos stateful patterns | `references/medusa-halmos.md` |
| Hardhat test patterns | `.claude/skills/solidity-testing` |
| Security invariant definitions | `docs/SECURITY.md` |
| Ronin VRF interface | `.claude/skills/solidity-ronin` |
| DeFi security audit checklist | `.claude/skills/defi-security` |
| Foundry official invariant docs | https://getfoundry.sh/forge/advanced-testing/invariant-testing/ |
| WETH handler reference | https://github.com/horsefacts/weth-invariant-testing |
| Echidna repository | https://github.com/crytic/echidna |
| Medusa repository | https://github.com/crytic/medusa |
| Halmos (a16z symbolic) | https://github.com/a16z/halmos |
| Halmos stateful invariants guide | https://a16zcrypto.com/posts/article/implementing-stateful-invariant-testing-with-halmos/ |
| Recon / create-chimera-app starter | https://github.com/Recon-Fuzz/create-chimera-app |
| Solidity fuzzer benchmark (devdacian/Cyfrin) — 2026 Medusa 8/8 result | https://github.com/devdacian/solidity-fuzzing-comparison |
| Echidna 2.3.0 release notes (symbolic execution) | https://github.com/crytic/echidna/releases/tag/v2.3.0 |
| Foundry v1.3.0 release (timeout + corpus_dir + storageLayout) | https://github.com/foundry-rs/foundry/releases/tag/v1.3.0 |
| Foundry v1.4.0 release (proptest removal, +11.41% perf, corpus scoping) | https://github.com/foundry-rs/foundry/releases/tag/v1.4.0 |
| Foundry v1.5.0 release (multi-replay shrinking) | https://github.com/foundry-rs/foundry/releases/tag/v1.5.0 |
| Foundry v1.6.0-rc1 (parallel workers, check_interval, Osaka default) | https://github.com/foundry-rs/foundry/releases/tag/v1.6.0-rc1 |
| Medusa v1.2.0 release (branch coverage, startPrank, PruneFrequency) | https://github.com/crytic/medusa/releases |
| fast-check ^4.8.0 (property-based for worker/JS layer) | `.claude/skills/vitest-worker-testing` |
| Foundry fuzzing metrics JSON output format | https://getfoundry.sh/forge/advanced-testing/invariant-testing |
