# Medusa & Halmos — Detailed Reference

> Companion reference for `contract-invariant-testing` SKILL.md.
> Load when configuring Medusa (parallel coverage-guided fuzzer) or Halmos (symbolic execution).
> See SKILL.md §7d for the tool decision matrix.
> **Medusa v1.2.0** — branch coverage, `startPrank`/`stopPrank`/`getCode` cheatcodes, `PruneFrequency`, external libs.

---

## 1. Medusa — Parallel Coverage-Guided Fuzzer (Successor to Echidna)

**Medusa** (Trail of Bits) is the Go-based, parallelized successor to Echidna. Current stable: **v1.2.0**. Parallel execution + branch coverage-guided mutation find bugs **5–7x faster** than Echidna on equivalent hardware.

**v1.2.0 changelog:**
- `startPrank`, `stopPrank`, `getCode` cheatcodes nativos — el `useActor` modifier funciona sin adaptaciones
- **Branch coverage** (reemplaza PC coverage) — mejor exploración de condicionales, marcada mejora de velocidad
- Revert reports — secuencias que revierten son registradas y visibles en output
- `PruneFrequency` — poda corpus automáticamente para mantenerlo eficiente
- Soporte librerías externas — elimina necesidad de `PredeployedContracts`/`--compile-libraries`
- `go install github.com/crytic/medusa@latest` funciona en todos los SO sin configuración extra

### 1.1 Why Medusa for CryptoDuels

- Parallel workers — uses all CPU cores natively (Echidna single-threaded)
- Coverage-guided mutation with persistent corpus on disk (`corpus/` directory)
- Three test modes: `assertion`, `property`, and `optimization` (find inputs that maximize a numeric property — useful for fee/escrow extraction tests)
- Compatible test harness with Echidna `echidna_` properties — easy migration path
- Extensible Go API for custom test methodology (uncommon need; ignore for MVP)

### 1.2 `medusa.json` Configuration (CryptoDuels Invariant Suite)

```jsonc
{
  "fuzzing": {
    "workers": 8,                           // parallel fuzz workers
    "workerResetLimit": 50,                 // reset worker after N sequences
    "timeout": 0,                           // 0 = unlimited; CI: 1800 (30min)
    "testLimit": 0,                         // 0 = unlimited; CI: 100000
    "callSequenceLength": 100,              // depth equivalent
    "corpusDirectory": "medusa-corpus",     // persistent coverage replay
    "coverageEnabled": true,
    "pruneFrequency": 50,                   // v1.2.0+: prune corpus every N sequences (0 = disabled)
    "targetContracts": ["VaultHandler"],
    "targetContractsBalances": ["0x0"],
    "constructorArgs": {},
    "deployerAddress": "0x30000",
    "senderAddresses": ["0x10000", "0x20000", "0x30000"],
    "blockNumberDelayMax": 60480,           // ~1 week of blocks
    "blockTimestampDelayMax": 604800,
    "transactionGasLimit": 12500000,
    "testing": {
      "stopOnFailedTest": false,            // collect all failures, don't bail early
      "stopOnFailedContractMatching": false,
      "stopOnNoTests": true,
      "testAllContracts": false,
      "traceAll": false,
      "assertionTesting": { "enabled": true, "testViewMethods": false },
      "propertyTesting":  { "enabled": true, "testPrefixes": ["echidna_", "property_"] },
      "optimizationTesting": { "enabled": false, "testPrefixes": ["optimize_"] }
    }
  },
  "compilation": {
    "platform": "crytic-compile",
    "platformConfig": { "target": ".", "solcVersion": "0.8.28" }
  }
}
```

**Run:** `medusa fuzz --config medusa.json`

**Install:** `go install github.com/crytic/medusa@latest` (AGPL-3.0)

### 1.3 Migration Path from Echidna to Medusa

1. Keep `echidna_` properties as-is — Medusa runs them via `propertyTesting.testPrefixes`
2. Translate `echidna.yaml` → `medusa.json` (mapping below)
3. Add Medusa to CI as a separate job; keep Echidna only if multi-day campaigns require Haskell engine quirks
4. Consider `optimizationTesting` for adversarial fee-extraction discovery

### 1.4 Echidna → Medusa Config Mapping

| Echidna (`echidna.yaml`) | Medusa (`medusa.json`) | Notes |
|--------------------------|------------------------|-------|
| `testMode: "property"` | `propertyTesting.enabled: true` | Default in Medusa |
| `testMode: "assertion"` | `assertionTesting.enabled: true` | Both can coexist |
| `testLimit: 100000` | `fuzzing.testLimit: 100000` | Same semantics |
| `seqLen: 100` | `fuzzing.callSequenceLength: 100` | Same semantics |
| `corpusDir: "echidna-corpus"` | `fuzzing.corpusDirectory: "medusa-corpus"` | Use distinct dirs to avoid collision |
| `coverage: true` | `fuzzing.coverageEnabled: true` | Same semantics |
| `deployer: "0x30000"` | `fuzzing.deployerAddress: "0x30000"` | Same semantics |
| `sender: ["0x10000", ...]` | `fuzzing.senderAddresses: [...]` | Same semantics |
| `filterFunctions: [...]` | `fuzzing.targetContracts: ["..."]` | Medusa filters by contract; use handler pattern instead |
| (none) | `fuzzing.workers: 8` | Medusa-only — set to CPU core count |
| (none) | `optimizationTesting` | Medusa-only — finds inputs that maximize a return value |
| (none) | `fuzzing.pruneFrequency: 50` | v1.2.0+ — prune corpus every N sequences to limit disk/memory |

### 1.5 Optimization Testing — CryptoDuels Adversarial Discovery

`optimizationTesting` is unique to Medusa. It hunts for call sequences that **maximize** a numeric return value. Useful for discovering worst-case fee/escrow extraction:

```solidity
// In VaultHandler — Medusa optimization test
function optimize_feeAccountingDelta() external view returns (int256) {
    // Returns absolute deviation between actual fees and ghost-tracked expected fees.
    // Medusa will try to find call sequences that maximize this delta.
    int256 actual   = int256(vault.collectedFees());
    int256 expected = int256(ghost_expectedFees);
    int256 delta    = actual - expected;
    return delta < 0 ? -delta : delta;
}
```

If Medusa finds any sequence where this returns > 0, it indicates fee accounting drift. The bigger the delta, the more severe the bug.

### 1.6 Medusa CI Integration

```yaml
# .github/workflows/medusa-nightly.yml (nightly only — too slow for PRs)
name: medusa-invariants
on:
  schedule: [{ cron: "0 2 * * *" }]   # 02:00 UTC nightly
  workflow_dispatch: {}
jobs:
  medusa:
    runs-on: ubuntu-latest-8-cores     # parallel fuzz needs cores
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with: { go-version: "1.23" }
      - run: go install github.com/crytic/medusa@latest
      - uses: pnpm/action-setup@v4
      - run: pnpm install --frozen-lockfile
      - working-directory: contracts
        run: medusa fuzz --config medusa.json --timeout 1800
      - uses: actions/upload-artifact@v4
        if: failure()
        with: { name: medusa-corpus, path: contracts/medusa-corpus }
```

For CryptoDuels: PR CI runs `forge test --match-path "test/invariant/**"` (fast). Medusa runs nightly on `main` (slow, deeper coverage).

---

## 2. Halmos — Symbolic Execution (Bug Absence Proof)

**Halmos** (a16z) is a symbolic execution tool for Solidity — *complementary, not a replacement* for fuzzers. It checks invariants against the **whole range of valid inputs** instead of random samples. When Foundry/Medusa/Echidna can prove the **presence** of a bug (find one), only Halmos (or Certora) can prove its **absence** within bounded transaction depth.

### 2.1 Strengths

- Stateless invariant testing native (resets state between cases)
- Reuses Foundry property tests (`check_*` prefix or standard `invariant_*`) — zero rewrite for stateless checks
- Plugs into existing `forge` toolchain — runs side-by-side without separate compile
- Catches precision-loss bugs and accumulation errors that fuzzers miss in basic config (per devdacian/Cyfrin solidity-fuzzing-comparison benchmark)

### 2.2 Limitations Relevant to CryptoDuels

- Stateful invariants require workaround patterns (see §2.5)
- Symbolic execution slow vs. fuzzing — practical bound is ~5–10 transactions deep
- `bytes`/dynamic arrays harder to symbolically reason about — not a CryptoDuels concern (USDC amounts are `uint256`)
- Loops with symbolic bounds explode — keep handler loops bounded (we already do, see SKILL.md §5)

### 2.3 When Halmos Pays Off for CryptoDuels

| Invariant | Fuzzer (Foundry/Medusa) | Halmos | Verdict |
|-----------|-------------------------|--------|---------|
| 1 — Accounting balance | Strong (5 actors, depth 100) | Stronger (proves no input exists) | Halmos as audit gate |
| 2 — inDuel consistency | Adequate | Cheap to add | Both |
| 3 — Fee exactness (precision loss) | Often misses | Catches | **Halmos critical here** |
| 4 — VRF idempotency | Adequate (handler triggers duplicates) | Hard (stateful) | Fuzzer only |

### 2.4 Minimal Halmos Stateless Check (Re-uses Foundry Test)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

/// @notice Same file as Foundry tests; add `check_` prefix functions.
///         Halmos only runs `check_*`; Foundry only runs `test_*` / `invariant_*`.
contract VaultHalmosTest is Test {
    function check_feeExactness(uint256 entry, uint256 feeBps) external pure {
        vm.assume(entry > 0 && entry < 1e30);
        vm.assume(feeBps > 0 && feeBps <= 1000); // up to 10%

        uint256 fee = (2 * entry * feeBps) / 10000;

        // Halmos proves these for ALL (entry, feeBps) — fuzzer only samples
        assertLe(fee, 2 * entry);

        // No silent precision loss: fee * 10000 must equal nominal product
        // when nominal product is divisible by 10000
        uint256 nominal = 2 * entry * feeBps;
        if (nominal % 10000 == 0) {
            assertEq(fee * 10000, nominal);
        }
    }

    function check_accountingBoundsTwoPlayers(
        uint256 balanceA,
        uint256 balanceB,
        uint256 escrow
    ) external pure {
        vm.assume(balanceA < type(uint128).max);
        vm.assume(balanceB < type(uint128).max);
        vm.assume(escrow   < type(uint128).max);

        uint256 sum = balanceA + balanceB + escrow;

        // No overflow possible given bounds
        assertGe(sum, balanceA);
        assertGe(sum, balanceB);
        assertGe(sum, escrow);
    }
}
```

**Run:**
```bash
halmos --contract VaultHalmosTest --function check_feeExactness
halmos --contract VaultHalmosTest --function check_accountingBoundsTwoPlayers
```

### 2.5 Halmos Stateful Pattern (a16z Workaround)

Halmos lacks native stateful invariant support, but a16z published a pattern that simulates bounded statefulness. The trick: write a single `check_*` function that takes a symbolic call sequence as input, executes it, then asserts the invariant.

```solidity
contract VaultHalmosStatefulTest is Test {
    Vault     internal vault;
    MockERC20 internal usdc;

    function setUp() public {
        usdc  = new MockERC20();
        vault = new Vault(address(usdc), address(0xMockVRF), 100);
    }

    /// @notice Bounded stateful symbolic check.
    ///         Halmos enumerates all possible (action, amount, actor) tuples
    ///         for `numCalls` steps and asserts the accounting invariant after.
    /// @dev    Keep numCalls <= 5 — symbolic blowup otherwise.
    function check_accountingAfterBoundedCalls(
        uint8[5] memory actions,    // 0=deposit, 1=withdraw, 2=createDuel
        uint128[5] memory amounts,
        uint8[5] memory actorIdx
    ) external {
        address[3] memory actors = [address(0x10000), address(0x20000), address(0x30000)];

        for (uint256 i = 0; i < 5; i++) {
            address actor  = actors[actorIdx[i] % 3];
            uint256 amount = uint256(amounts[i]);
            vm.assume(amount > 0 && amount < 1e24);

            uint8 action = actions[i] % 3;
            if (action == 0) {
                deal(address(usdc), actor, amount);
                vm.startPrank(actor);
                usdc.approve(address(vault), amount);
                vault.deposit(amount);
                vm.stopPrank();
            } else if (action == 1) {
                if (vault.balances(actor) >= amount) {
                    vm.prank(actor);
                    vault.withdraw(amount);
                }
            }
            // ... handle action == 2 (createDuel) — omitted for brevity
        }

        // Assert the accounting invariant after the bounded call sequence
        uint256 sumBalances;
        for (uint256 i = 0; i < actors.length; i++) {
            sumBalances += vault.balances(actors[i]);
        }
        assertLe(sumBalances, usdc.balanceOf(address(vault)));
    }
}
```

### 2.6 Halmos in CI (Pre-Deploy Gate)

Halmos is slow and not suitable for every PR. Recommended cadence:

| Trigger | Tests Run | Why |
|---------|-----------|-----|
| Every PR | `forge test --match-path "test/invariant/**"` | Fast feedback |
| Nightly on `main` | `medusa fuzz --timeout 1800` | Deeper coverage |
| Pre-deploy / pre-audit | `halmos --contract VaultHalmosTest` | Bug absence proof for fee math |

```yaml
# .github/workflows/halmos-pre-deploy.yml
name: halmos-pre-deploy
on:
  workflow_dispatch: {}
  push:
    tags: ["v*"]
jobs:
  halmos:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: foundry-rs/foundry-toolchain@v1
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install halmos
      - working-directory: contracts
        run: halmos --contract VaultHalmosTest
```

---

## 3. Recon / create-chimera-app Starter

**Recon-Fuzz** maintains `create-chimera-app`, a one-command starter that scaffolds a Solidity project with Foundry + Medusa + Echidna + Halmos all wired up:

```bash
npx create-chimera-app cryptoduels-invariants
cd cryptoduels-invariants
forge install
medusa fuzz       # parallel coverage-guided fuzzing
echidna .         # property-based fuzzing
halmos            # symbolic execution
forge test        # unit + invariant
```

**Why consider it:** zero-config wiring of all four tools. The Recon VS Code extension also lets you convert Halmos/Medusa counterexamples into Foundry reproducers automatically.

**Why we don't use it for CryptoDuels MVP:** we already have Hardhat + `hardhat-deploy` set up for Saigon deployment, and the chimera scaffold opinionates the layout. We integrate Foundry/Medusa/Halmos manually under `contracts/test/invariant/` while keeping Hardhat as the deploy toolchain (see SKILL.md §8).

Reference: <https://github.com/Recon-Fuzz/create-chimera-app>

---

## 3. Echidna 2.3 — Symbolic Execution Mode

**Echidna 2.3.0** (last commit 2026-05-06) introduces formal verification capabilities alongside traditional fuzzing. This section covers the new symbolic features; the main fuzzing configuration is unchanged from 2.2.x.

### 3.1 New Modes

| Mode | Behavior | CryptoDuels use |
|------|----------|----------------|
| **Verification** | Exhaustive single-transaction analysis (stateless, like Halmos) | `check_feeExactness`, `check_accountingBounds` — formal proofs without extra tooling |
| **Traditional hybrid** | Classic corpus-based fuzzing + symbolic exploration of corpus states | Default campaign mode — replaces the old `property` mode |

Verification mode runs solvers (Bitwuzla, cvc5, or Z3) to prove **absence** of failures in single-transaction code paths. When a test passes under verification mode, no counterexample exists within the transaction boundary — equivalent to Halmos for stateless checks.

### 3.2 Configuration Changes (2.3.0)

```yaml
# echidna.yaml — 2.3.0 compatible
testMode: "property"          # still valid; "assertion" also supported
testLimit: 100000
seqLen: 100
corpusDir: "echidna-corpus"
coverage: true
# symExecConcolic: true      # REMOVED in 2.3.0 — delete if present
# estimateGas: true          # REMOVED in 2.3.0
# initialize: ...            # REMOVED (Etheno) in 2.3.0
```

**Breaking change warning**: if your `echidna.yaml` uses `symExecConcolic`, `estimateGas`, or `initialize`, remove those keys before upgrading to 2.3.0.

### 3.3 Running Verification Mode

```bash
# Run property-based fuzzing (default)
echidna contracts/test/invariant/EchidnaVaultTest.sol --config echidna.yaml --contract EchidnaVaultTest

# Run symbolic verification on a specific property
echidna contracts/test/invariant/EchidnaVaultTest.sol --config echidna.yaml --contract EchidnaVaultTest --test-mode verification
```

### 3.4 Echidna vs. Halmos for CryptoDuels (2026 Guidance)

| Criterion | Echidna 2.3 verification | Halmos |
|-----------|--------------------------|--------|
| Stateless proofs | Yes | Yes |
| Stateful invariants | No (single-tx only) | No (bounded workaround) |
| Toolchain | Haskell — needs separate install | Python pip — lightweight |
| Foundry integration | Reproducer generation | Native `check_*` prefix |
| Recommendation | Use if Echidna already installed | Use if Halmos already wired |

For CryptoDuels: if you are running Echidna campaigns, enabling `--test-mode verification` for the fee-exactness property is free. If you only need symbolic proofs and no Echidna fuzzing, Halmos remains simpler.

**Reference:** https://github.com/crytic/echidna/releases/tag/v2.3.0

---

## 4. Fuzzer Comparison Benchmark

Maintained by `devdacian` / Cyfrin: <https://github.com/devdacian/solidity-fuzzing-comparison>

Key 2026 findings:

- **Foundry & Echidna in default config** can break the easier "critical exploit" invariant but miss harder "high/medium" invariants
- **Medusa v1.2.0** (branch coverage) outperforms both via parallel coverage-guidance — branch coverage en v1.2.0 supera a PC coverage de versiones anteriores
- **Halmos & Certora** are the only tools that reliably prove bug **absence** — they win precision-loss benchmarks
- **Recommended stack 2026:** Medusa for stateful invariants + Foundry for unit properties + Halmos for stateless precision proofs + Slither for static analysis
- **Foundry v1.6.0-rc1** añade fuzzing paralelo con workers multi-core — a considerar para CI de alta velocidad

For CryptoDuels: this validates our strategy of Foundry primary (dev loop) + Medusa nightly (audit-grade depth) + Halmos pre-deploy (fee math absence proof).
