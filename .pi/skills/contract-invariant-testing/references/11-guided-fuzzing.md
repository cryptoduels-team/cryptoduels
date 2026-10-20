# contract-invariant-testing — reference material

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
| Hardhat test patterns | `.pi/skills/solidity-testing` |
| Security invariant definitions | `docs/product/SECURITY.md` |
| Ronin VRF interface | `.pi/skills/solidity-ronin` |
| DeFi security audit checklist | `.pi/skills/defi-security` |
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
| **Medusa v1.5.0: corpus clean + parallel replay (#774)** | https://github.com/crytic/medusa/releases/tag/v1.5.0 |
| **Slither 0.11.6: msg-value-in-nonpayable (#3014)** | https://github.com/crytic/slither/releases/tag/0.11.6 |
| **Hardhat 3.20.0 release** | https://github.com/NomicFoundation/hardhat/releases/tag/hardhat%403.20.0 |
| **Hardhat 3.20.0: lastFrameGas breaking (#8710)** | https://github.com/NomicFoundation/hardhat/pull/8710 |
| **Hardhat Amsterdam support guide** | https://hardhat.org/docs/reference/amsterdam-support |
| **Echidna v2.3.3: excludeViewPure (#1552)** | https://github.com/crytic/echidna/pull/1552 |
| **Medusa v1.5.1: assert* cheatcodes (#806)** | https://github.com/crytic/medusa/pull/806 |
| **Medusa v1.5.1: memory leak fixes (#812)** | https://github.com/crytic/medusa/pull/812 |
| Foundry immutable release pipeline (#14496) | https://github.com/foundry-rs/foundry/pull/14496 |
| Foundry expectRevert CREATE frames (#14615) | https://github.com/foundry-rs/foundry/pull/14615 |
| Foundry --fuzz-seed in forge coverage (#14610) | https://github.com/foundry-rs/foundry/pull/14610 |
| Slither 0.11.6 -- Solc 0.8.35 + ERC7201 (#3015) | https://github.com/crytic/slither/pull/3015 |
| fast-check ^4.9.0 (property-based for worker/JS) | `.pi/skills/vitest-worker-testing` |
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
