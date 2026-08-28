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

> **Verificado: 2026-08-26** — Medusa v1.x confirmado como sucesor de Echidna (Trail of Bits priorización oficial, release 2026-03-10). Medusa scoreó **8/8** en el benchmark Cyfrin/devdacian 2026 contra 8 patrones de vulnerabilidad reales; única herramienta que captura el precision-loss bug de acumulación. Halmos (a16z) consolidado como capa symbolic complementaria. Echidna en mantenimiento activo (bug fixes únicamente). Foundry v1.7.1 (immutable release): `--fuzz-seed` efectivo en `forge coverage` para CI reproducible (#14610), `preserve reverts under expectEmit` (#14619), reverter-address enforcement for CREATE frames (#14615), pipeline de release inmutable (#14496). Foundry v1.7.0 nightly 2026-07-28: `workers = auto` default (#15726), `assert_all = true` default (#12587), cheatcode `vm.getSelectors` (#15767), JSON array length (#15793), `symbolic explore stateful-invariant-paths` (#15591), `minimize broken invariant corpus` (#15867), `warn on bool invariant returns` (#15853). Foundry 2026-08-03: fuzz replay runs preserved (#15996), multi-profile library linking (#16000). Foundry nightly 2026-08 (continuous): `expectDelegateCall` cheatcode (#16192), SECP256k1 EC arithmetic (#16160), symbolic bounded arithmetic identities + saturating mul (#16200, #16171), unified campaign execution for fuzz — 2–3x faster (#15837), `forge cover` covers empty special functions (#16130), invariant revalidation cached (#16077), storage hooks stabilized (#16286). Foundry nightly 2026-08 (late): `expectRevert` match EVM errors (no solo custom errors) (#16294). Hardhat 3.12.0: `--grep-exclude` flag (#8442), empty stack trace fix for Solidity test failures (-vvv) (#8472), invariant assertion stack trace fix (#8472). forge-std v1.16.2: Vm interface cheatcodes actualizados (#872, #883). Pin foundryup releases en CI con `foundryup --version <tag>` para determinismo. Slither 0.11.6: soporte Solc 0.8.35 + ERC7201 comptime builtin (#3015). Echidna v2.3.3: `excludeViewPure` (#1552), failure reason consistency (#1572), Foundry reproducers con events (#1550), corpus distribuido entre workers (#1565/#1583), ANSI escape disabled (#1567), TLS/Alchemy fix (#1581), hevm update con RPC retries backoff + `expectRevert` family + console.log support + Panic source location + CREATE2 prank fix + enum ABI parsing + lenient string decoding. Breaking v2.3.0: Etheno, gas estimation, concolic execution removidos. Agents-preview: MCP server con status/target/show_coverage/inject_fuzz_transactions.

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

## 3a. Breaking — Unresolved Imports Fail Compilation

Foundry v1.7.1 **falla** compilation con imports no resueltos (#12848) — antes ignoraba silenciosamente. Invariant test suites que usan `forge-std` o mocks: verificar remappings en `foundry.toml` y que los mocks existan.

Si el suite tiene imports de contratos eliminados (ej. mocks), el compile fallará.

---

## 3b. copyStorage / setArbitraryStorage Marcados Unsafe (v1.7.1)

Foundry v1.7.1 marca `copyStorage` y `setArbitraryStorage` como `unsafe` (#13882). Aún funcionan pero emiten warning. Para invariant tests:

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
runs            = 500     # call sequences per group
depth           = 100     # calls per sequence (runs × depth total)
fail_on_revert  = true    # handler must not revert
show_metrics    = true    # selector call counts (debug)
shrink_run_limit = 5000   # minimize failing sequence
corpus_dir      = "cache/invariant-corpus"  # coverage-guided replay
workers         = auto    # v1.7.1+ default
assert_all      = true    # v1.7.1+ default
check_interval  = 2       # v1.7.1+ — ~3.6x speedup (#13133)
max_time_delay  = 0       # max seconds between blocks (see §11a)
max_block_delay = 0       # max blocks between calls
```

Set `fail_on_revert = true` once handler bounds all inputs. Notes: `assert_all = true` evalúa todas las `invariant_*` por run (#12587), `check_interval = 2` es la sweet spot para CryptoDuels (#13133), workers `auto` usa todos los cores (#15726).

### `targetContract` / `targetSelector`

`targetContract(address(handler))` or selective `targetSelector(FuzzSelector{ addr, selectors })`. Never target the Vault directly — calls go through the handler which enforces preconditions.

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

Echidna (Trail of Bits) is a property-based fuzzer written in Haskell with coverage-guided mutation and a Slither-fed seed dictionary. **Status as of 2026-08**: in maintenance — Trail of Bits has shifted active development to Medusa (see §7b). Use Echidna only if your audit pipeline already depends on it; new projects should default to Medusa.

**When Echidna still fits:**
- Existing audit pipeline already uses `crytic-compile` + `echidna.yaml` and migration cost is high
- Need `dappfoundry` mode to run `invariant_*` Foundry tests through the Echidna engine
- Long multi-week campaigns (e.g., Badger DAO eBTC style) where Echidna's mature shrinking is more reliable than Medusa's incipient sequence shrinking — run both in parallel rather than pure-replacing
- Last meaningful release tracked: `2.3.3` (Aug 2026 — RPC retry improvements, Foundry reproducers)

### Echidna v2.3.3 — Latest Release (2026-07-27)

Full changelog: [v2.3.2...v2.3.3](https://github.com/crytic/echidna/compare/v2.3.2...v2.3.3)

| Change | PR | Impact CryptoDuels |
|--------|-----|-------------------|
| **`excludeViewPure` option** — skip testing view/pure functions in property mode, except those with the `test` prefix | [#1552](https://github.com/crytic/echidna/pull/1552) | **CRITICAL**: evita falsos positivos en propiedades view/pure que no son relevantes para invariants de estado. Configurar `excludeViewPure: true` en `echidna.yaml` para property mode. |
| **Consistent failure reason reporting** — failure reason (revert, property false, etc.) reported consistently across text, JSON, and UI outputs, including when no transactions needed to reproduce | [#1572](https://github.com/crytic/echidna/pull/1572) | Mejora la legibilidad de logs de invariant failures en CI. |
| **Foundry reproducers con events** — generated for assertion failures that emit events | [#1550](https://github.com/crytic/echidna/pull/1550) | Reproducers validan eventos alongside state — útil para Invariant 4 (VRF idempotency). |
| **Corpus distributed evenly across workers** + divide-by-zero fix for `workers: 0` | [#1565](https://github.com/crytic/echidna/pull/1565), [#1583](https://github.com/crytic/echidna/pull/1583) | Mejor distribución de corpus en multi-worker. |
| **ANSI escape disabled when output not TTY** — readable logs when redirected to file | [#1567](https://github.com/crytic/echidna/pull/1567) | Logs CI limpios sin escape codes. |
| **TLS/Alchemy fix** — certificate compression support via `tls` bump to 2.2.2 | [#1581](https://github.com/crytic/echidna/pull/1581) | Fix TLS handshake failures con RPC providers que usan certificate compression. |
| **hevm update** — RPC retries with exponential backoff, `expectRevert` family support, `assertApproxEqAbs/Rel` cheatcodes, `console.log` support, Panic source location, CREATE2 prank fix, enum ABI parsing, lenient string decoding | [#1575](https://github.com/crytic/echidna/pull/1575), [#1580](https://github.com/crytic/echidna/pull/1580) | Menos false negatives contra Ronin RPC (backoff en HTTP 429). `console.log` interceptado en traces. |
| **Deploying to precompile addresses rejected** | [#1585](https://github.com/crytic/echidna/pull/1585) | Error explícito en vez de comportamiento silencioso. |
| **Two memory leaks fixed** (constants dict, campaign event queue) | [#1577](https://github.com/crytic/echidna/pull/1577), [#1587](https://github.com/crytic/echidna/pull/1587) | Estabilidad en campañas largas. |
| **UI event listener started before workers** — early events no longer missed | [#1563](https://github.com/crytic/echidna/pull/1563) | Mejora UI experience. |
| **CMake 4.3+ libff header fix** | [#1573](https://github.com/crytic/echidna/pull/1573) | Build fix. |

**v2.3.0 breaking (2025-12-15):** Etheno integration, gas estimation (`--estimateGas`), and concolic execution (`--symExecConcolic`) removed. None affect CryptoDuels (never used). [Full changelog](https://github.com/crytic/echidna/releases/tag/v2.3.0).

**v2.3.2-agents-preview-1 (2026-01-20):** Experimental agent-based fuzzing with MCP server. Workers are now collaborative agents that can receive commands, reason about campaign state, and guide fuzzing. MCP commands: `status()`, `target()`, `reload_corpus()`, `dump_lcov()`, `inject_fuzz_transactions(string)`, `clear_fuzz_priorities()`, `show_coverage(string)`. Requires `--format text --server 3000`. [Release](https://github.com/crytic/echidna/releases/tag/v2.3.2-agents-preview-1).

**Property naming:** `echidna_` prefix, no arguments, returns `bool`.

> **Nota: Foundry nightly `warn on bool invariant returns`** (#15853) — Foundry emite alerta si `invariant_*` o `echidna_*` retorna `bool`. Migrar a `assertEq()` si usas `dappfoundry`.

**`echidna.yaml` config** (see full example in reference):

```yaml
testMode: "property"          # or "assertion"
testLimit: 100000             # total property evaluations
seqLen: 100                   # calls per sequence
corpusDir: "echidna-corpus"   # coverage-guided replay
coverage: true
excludeViewPure: true         # v2.3.3+ — skip view/pure in property mode
```

Echidna also supports `foundry` test mode — runs `invariant_`-prefixed functions directly from Foundry test files. Improved Foundry support since v2.3.2 (#1499): `IS_TEST` contracts get `setUp()` called in all modes, `foundry assertX` assertions supported, `forge-std` tests conditionally run based on solc version.

## 7b. Medusa (Successor — 2026 Standard)

**Medusa** (Trail of Bits, Go-based) is the parallelized successor to Echidna. **5–7x faster** on equivalent hardware via parallel workers + coverage guidance. Recommended primary fuzzer for new audit pipelines since 2026-03-10. Stable at v1.x.

The same `VaultHandler` from §5 works directly. Medusa interprets `targetContracts` like Foundry's `targetContract(address)`, runs `echidna_`-prefixed properties unchanged, and adds an `optimizationTesting` mode (find inputs that maximize a numeric return — useful for adversarial fee/escrow extraction). In the 2026 Cyfrin/devdacian benchmark (8 real-exploit patterns), Medusa scored **8/8** — the only tool to catch the precision-loss accumulation bug. Validates it as the nightly CI standard for Invariant 3 (fee exactness).

**Key differentiators vs. Echidna:** parallel workers, persistent on-disk corpus (`corpusDirectory`), `optimizationTesting` (Medusa-only), JSON config.

**Run:** `medusa fuzz --config medusa.json`

Full `medusa.json` config, Echidna→Medusa mapping table, optimization-test pattern, and CI workflow in `references/medusa-halmos.md` §1.

---

## 7c. Halmos (Symbolic — Bug Absence Proof)

**Halmos** (a16z) is a symbolic execution tool for Solidity — *complementary* for fuzzers. Fuzzers prove bug **presence** (find one counterexample); Halmos proves **absence** within bounded transaction depth.

**Strengths for CryptoDuels:** reuses Foundry test files (`check_*` prefix), catches precision-loss bugs fuzzers miss, plugs into `forge` toolchain.
**Limitations:** stateful invariants need workaround, slow (practical depth ~5–10 trxs), loops with symbolic bounds explode — keep handler loops bounded (§5).

**Invariant 3 (fee exactness) is Halmos' sweet spot** — symbolic precision-loss proof. Stateful invariants 1+2 also covered with bounded-stateful workaround.

**Run:** `halmos --contract VaultHalmosTest`

Full `check_*` examples and pre-deploy CI workflow in `references/medusa-halmos.md` §2.

---

## 7d. Tooling Decision Matrix (2026)

| Tool | Strength | CryptoDuels Role |
|------|----------|------------------|
| **Foundry `forge invariant`** | Native handler/ghost ergonomics, fast iteration | **Primary** — all 4 invariants, dev loop |
| **Foundry `forge symbolic`** | Symbolic stateful invariant paths (experimental) | **Complement** — precision-loss in invariants 1+3 |
| **Medusa** | Parallel coverage-guided fuzzing, deeper campaigns | **Audit gate** — overnight/CI campaigns, replaces Echidna |
| **Halmos** | Symbolic execution, proves bug absence | **Pre-audit gate** — invariant 3 (fee math precision), stateless properties |
| Echidna `2.3.3` | Mature Haskell engine, `dappfoundry` mode, RPC retries, Foundry reproducers, `excludeViewPure` | Optional — only if pipeline already integrated; v2.3.3 latest with full changelog (#1552/#1572/#1550/#1575) |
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

Foundry v1.7.1+ release pipeline inmutable (#14496). Para CI:

```bash
foundryup --version v1.7.1   # en el workflow de CI
```

Pin la SHA del release para evitar breakage por nightly features. `foundryup` sin `--version` ok para dev-local.

### Fuzz seed determinismo en CI

Foundry v1.7.1 cambio fuzz seed a aleatorio (#13309). Reproducir failures reportados:

```yaml
- run: forge test --match-path "test/invariant/**" -vv
- if: failure()
  run: forge test --match-path "test/invariant/**" --fuzz-seed $(grep -oP 'Fuzzer seed: \K[0-9a-f]+' test-results.txt || echo 0)
```

O `--fuzz-seed=counter` para secuencial deterministico en CI. Para coverage max: usar aleatoriedad natural (`--fuzz-seed` sin flag; flaky failures requieren pasos extra para reproducir). Para nightly features (symbolic, workers=auto): `foundryup --version nightly-2026-08-03`.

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
| `vm.getSelectors(address)` | Get all selectors of a contract — useful for dynamic `targetSelector` setup |
| JSON array length (`vm.parseJson` + `.length`) | Read dynamic array lengths from JSON — useful for variable-size player fixtures |
| **call_override reentrancy** | Foundry detecta ETH reentrancy automáticamente en invariants (#13127) — no necesitas configurar nada |

Example — dynamic selector targeting (see §4 for full pattern):

```solidity
bytes4[] memory sels = vm.getSelectors(address(handler));
targetSelector(FuzzSelector({ addr: address(handler), selectors: sels }));
```

### Symbolic stateful invariant paths (Foundry nightly)

Foundry now includes experimental symbolic execution support for stateful invariant paths (#15591). This bridges the gap between fuzzing (randomized) and symbolic (bounded exhaustive) testing within the Foundry toolchain. Use `forge symbolic` to run symbolic exploration alongside invariant fuzzing — useful for catching precision-loss bugs that random fuzzing might miss in the fee exactness invariant.

### Minimize broken invariant corpus (Foundry nightly)

Foundry now automatically minimizes the broken invariant corpus when an assertion fails, producing a minimal call sequence that still reproduces the failure (#15867). This replaces the older `shrink_run_limit` approach with a more efficient corpus-based minimization. No config change needed — it runs automatically when an invariant fails.

---

## 11b. Hardhat 3.x Invariant Config

Hardhat 3.11.1 introduces new config options for Solidity tests affecting invariant/fuzz campaigns:

| Option | Purpose | Example |
|--------|---------|---------|
| `memoryLimit` | Cap memory per test (prevents OOM on long campaigns) | `memoryLimit = 104857600` (100MB) |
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

> **Hardhat 3.9.1 note:** `--snapshot-check` es READ-ONLY — reporta differences sin reescribir `.gas-snapshot` (#8391). Usar `--snapshot` explícitamente para actualizar baselines. Previene accidental snapshot corruption en CI.

> **Hardhat 3.12.0 note — `--grep-exclude`:** Se añadió `--grep-exclude` para Solidity y Mocha tests (#8442). Permite excluir tests por nombre sin lookaheads fallidos con `--grep`. Ideal para CI con tests lentos: `hardhat test --grep-exclude "slow|integration"`. Hardhat 3.12 fijó dos stack trace issues: Solidity test failure messages con `-vvv` ahora muestran stack trace completo (#8472, kanej), y invariant failures en primer check también muestran stack trace (mismo PR).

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

**`afterInvariant()` pattern (Foundry):** Declare alongside `setUp()`. Fires after entire fuzzing campaign — ideal for drain-all final checks too expensive per-call.

```solidity
function afterInvariant() public {
    for (uint256 i = 0; i < handler.activeDuelCount(); i++) { /* close all escrow */ }
    assertEq(usdc.balanceOf(address(vault)), 0, "Funds trapped in vault post-campaign");
}
```

Prefer `bound` over `assume`. `assume` rejections count against `max_assume_rejects` (default 65536) and abort the run when exceeded.

---

## 11a. Foundry v1.7.1 — Major Updates (STABLE RELEASE)

Foundry v1.7.1 is the current stable release. Key changes that affect invariant testing:

### Osaka Hardfork Default (#13112)

Osaka es ahora el default hardfork. `block.number` y `block.timestamp` retornan `uint64` en vez de `uint256`. Para invariant tests:

```solidity
// ANTES (pre-Osaka)
uint256 blockNum = block.number;  // uint256
// DESPUÉS (Osaka+)
uint64 blockNum = block.number;   // uint64 — no overflow posible
```

Casts uint64 → uint256 son implícitos, tests con `block.number` como fuzz input bound no necesitan cambios.

### BREAKING: Fuzz Seed Random by Default (#13309)

`forge test` es ahora **no-determinístico por defecto** — cada run genera un nuevo fuzz seed aleatorio. El old behavior (determinístico) desapareció.

**Impacto en CryptoDuels:** local dev → diferentes fuzz paths cada run (más cobertura, pero failures no reproducibles); CI → usar `--fuzz-seed <valor>` para reproducer, o `--fuzz-seed=counter` para secuencial determinístico. Foundry output incluye el seed: pasarlo con `--fuzz-seed`.

```bash
forge test --fuzz-seed 0x1234567890abcdef      # reproduce reported failure
forge test --fuzz-seed counter                  # CI deterministico
```

Para coverage max en invariantes: no usar `--fuzz-seed` (aleatoriedad natural es mejor).

### `check_interval` Config — 3.6x Faster Invariant Runs (#13133)

New `[invariant]` config option: `check_interval = N`. Controls how many fuzz calls occur between invariant checks. Lower value = more frequent checks = faster failure detection but slightly more overhead.

```toml
[invariant]
runs          = 500
depth         = 100
fail_on_revert = true
check_interval = 2    # check after every 2 calls (default was check every call)
show_metrics    = true
```

With `check_interval = 2`, campaigns run ~3.6x faster with no meaningful loss in bug-detection capability. This is now the recommended default for CryptoDuels CI.

### Time-Based Invariant Fuzzing (#12616)

```toml
[invariant]
max_time_delay  = 0        # max seconds between blocks (0 = no cap)
max_block_delay = 0        # max blocks between calls (0 = no cap)
```

**CryptoDuels use case:** for VRF callbacks time-divergent, set `max_time_delay = 86400` (1 day) to explore sequences where hours pass between calls. Default 0 = no cap.

### Improved Reentrancy Detection — call_override (#13127)

Foundry detects ETH reentrancy attacks via `call_override` invariants — instruments calls to catch reentrancy bypassing the call stack. **CryptoDuels:** if Vault or handler use `call.value{...}()` without reentrancy guard, Foundry v1.7.1 detects it automatically in invariant tests. No config change.

### Invariant Optimization Mode (#13196)

Invariant functions can return `int256` to specify optimization targets (worst-case mode). Foundry maximizes the returned value over the fuzz campaign:

```solidity
function invariant_feeDrift() external returns (int256) {
    return int256(vault.collectedFees()) - int256(handler.ghost_expectedFees());
}
```

Complementa Medusa's `optimizationTesting` con el mismo mecanismo native de Foundry.

### Stateless Fuzzing in Parallel (#12713)

Foundry spawns multiple worker threads for stateless fuzz tests. Significantly speeds up `testXxx`-style fuzz tests but does NOT change how invariant tests already use workers.

### Breaking: Compilation Fails with Unresolved Imports (#12848)

Foundry now **errors on compilation** when imports cannot be resolved, rather than silently skipping them. **Fix:** ensure all imports resolvable in `foundry.toml` remappings.

### Breaking: copyStorage / setArbitraryStorage Marked Unsafe (#13882)

These cheatcodes now emit `unsafe` warnings. Still functional but flagged. **Recommended pattern:** deploy a snapshot contract that reads all state vars explicitly instead of arbitrary storage copy.

### v1.7.1 Patches

- `expectRevert` no reverter para CREATE frames (#14615) — para tests de revert en creación de contratos
- `expectEmit` ahora preserva reverts en todos los casos (#14615)
- `--fuzz-seed` efectivo en `forge coverage` (#14610) — CI reproducible con coverage

---

## 11c. Foundry 2026-08-03 — Recent Fixes

Two Foundry fixes landed on 2026-08-03 that affect invariant test campaigns:

### Fuzz Replay Runs Preserved (#15996)

Previously, persisted fuzz failure replay runs consumed the campaign's generated fuzz runs budget, reducing overall coverage and wasting reproduction metadata. The fix ensures replayed runs don't count against the generated run limit, preserving both campaign coverage and failure reproduction metadata. No config change needed — behavior applies automatically when `corpus_dir` is configured.

### Multi-Profile Library Linking (#16000)

Forge flattened library artifacts by `(path, name)` when linking, causing collisions when the same library is compiled under multiple compiler profiles. The fix tracks library addresses per artifact, giving each consumer the complete transitive address map for its selected variants. Legacy flattened APIs continue rejecting lossy mappings rather than silently selecting artifacts. This matters if the invariant test suite depends on libraries compiled with different profiles (e.g., debug vs release).

---

## 11d. Foundry Nightly 2026-08 — Continuous Updates

### `expectRevert` Match EVM Errors (#16294)

`vm.expectRevert` now matches **EVM error types** (not just custom errors). Previously it only matched custom error selectors. Now it also matches standard EVM revert reasons like `OutOfGas`, `Revert`, `InvalidJump`, `RevertN`.

```solidity
// ANTES (solo custom errors)
vm.expectRevert(Vault.NotEnoughBalance.selector);

// AHORA: también match EVM errors
vm.expectRevert(0x08c379a0);      // Error(string) — revert con mensaje
vm.expectRevert(bytes4(keccak256("OutOfGas()"))); // custom error
```

**CryptoDuels relevance:** Invariant tests que antes usaban `expectRevert` solo para custom errors ahora pueden también assert on generic EVM reverts en handler edge cases. Para el Vault, custom errors siguen siendo el pattern principal, pero es util en handler boundary conditions donde EVM-level errors (revert, out-of-gas) puedan surfear via delegatecall paths.

### Storage Hooks Stabilized (#16286)

Storage hooks (`storageSlot`, `sload` with storage proofs, storage layout verification) are now stable. **CryptoDuels relevance:** para UUPS proxy invariant tests, storage hooks allow verifying que storage layout is preserved across proxy upgrades within the fuzz campaign — util para probar que invariant 1 (accounting balance) no se rompe por storage collisions.

### `expectDelegateCall` Cheatcode (#16192)

New cheatcode for simulating delegatecall behavior in tests. Useful for invariant tests on proxy patterns where handler calls go through a TransparentProxy:

```solidity
// Test that delegatecall-targeted function calls hit expected selectors
expectDelegateCall(address(proxy), address(targetImplementation), selectors);
```

**CryptoDuels relevance:** when the transparent proxy delegates to Vault implementation, you can assert that invariants hold even when the call path goes through a delegatecall. This is particularly useful for invariant tests targeting proxy-wrapped contracts where the handler calls through the proxy.

### SECP256k1 EC Arithmetic (#16160)

Foundry now includes native SECP256k1 elliptic curve arithmetic cheatcodes. Point multiplication, addition, and signature recovery directly in Foundry.

**CryptoDuels relevance:** actualmente no usamos EC crypto en invariant tests, pero SECP256k1 abre la puerta a futuro para verificar propiedades criptográficas (signature verification, nonce replay detection) directamente en el fuzzer sin external mocks.

### Symbolic: Bounded Arithmetic Identities + Saturating Mul (#16200, #16171)

Symbolic execution ahora soporta bounded arithmetic identities (e.g., `a + b == b + a`, `(a * b) * c == a * (b * c)` within bounds) y saturating multiplication — donde overflowed results son clamped a `uint256` max en vez de wrapping.

**CryptoDuels relevance — CRITICAL for Invariant 3 (Fee Exactness):**
- Saturating mul previene que overflow corrupte fee calculations silenciosamente
- Bounded arithmetic identities prueban commutativity/associativity de fee math
- Combinado con `invariant_feeExactness`, agrega una capa de formal proof que `(entryA * feeBps) / 10000 + (entryB * feeBps) / 10000 == (entryA + entryB) * feeBps / 10000` vale bajo bounded inputs
- Use `forge symbolic explore stateful-invariant-paths` alongside fuzz campaigns

### Unified Campaign Execution for Fuzz — 2–3x Faster (#15837)

Unified campaign execution pipeline for both fuzz and invariant tests — reduces IPC overhead, improves parallel worker scheduling. 2–3x speedup on equivalent hardware.

**CryptoDuels impact:** long-running invariant campaigns (1M+ call sequences for accounting balance) completan 2–3x más rápido. No config change — faster by default. Con `workers = auto` (v1.7.1 default), CI pipelines ven reducción significativa de turnaround time.

### `forge cover` Covers Empty Special Functions (#16130)

Coverage tooling ahora instrumenta correctamente empty special functions (constructors, fallback, receive) que antes estaban excluidos. Para invariant tests, coverage reports incluyen 100% del deployed bytecode si el handler nunca alcanza certain paths en special functions.

**CryptoDuels impact:** `forge coverage --invariant` ahora incluye un picture completo de invariant test coverage, incluyendo handler special functions (fallbacks, receive) trigger indirectamente por el fuzzer via delegatecall.

### `forge cover` — `--fuzz-seed` in Coverage (#14610) [Updated Reference]

Foundry v1.7.1 makes `--fuzz-seed` effective in `forge coverage` (#14610). **Already documented in §11c.** No change needed — this is referenced in the reference map below. Updated reference from #14610 to #15996 for clarity.

---

## 11e. Foundry v1.7.1 — Immutable Release (CRITICAL)

Foundry v1.0.0+ tiene un pipeline de release **inmutable** ([#14496](https://github.com/foundry-rs/foundry/pull/14496)): cada release es definitivo, no hay nightly rollbacks para versiones patch.

```bash
foundryup --version v1.7.1   # CI — pin exact version
foundryup                     # dev-local — iteracion rapida
```

**Cambios relevantes para invariant testing** (detallados en §11a): fuzz-seed default aleatorio, check_interval 3.6x faster, time/block delay config, call_override reentrancy detection, int256 optimization mode, compilation fails on unresolved imports, copyStorage/setArbitraryStorage marked unsafe.

---

## 11f. Slither 0.11.6 — Solidity 0.8.35 + ERC7201

Slither 0.11.6 añade soporte para Solc 0.8.35 y el builtin comptime `ERC7201` ([#3015](https://github.com/crytic/slither/pull/3015)).

Para CryptoDuels:
- **Solc 0.8.35**: relevante si el proyecto migra a 0.8.36 (última compiler). Slither 0.11.6 detecta correctamente los warnings y patterns de 0.8.35+.
- **ERC7201 comptime**: si CryptoDuels implementa namespaces de storage via ERC7201 (hash de nombre de contrato para evitar storage collisions en UUPS upgradeable), Slither 0.11.6 incluye rules específicas para detectar violations de ERC7201. Por ahora no aplica — Vault no usa namespaces — pero tener Slither 0.11.6 preparado para cuando se migre.

---

## 12. Anti-Patterns

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| No handler contract | 99%+ calls revert — no meaningful state | Always write a handler for complex contracts |
| Unbounded `amount` in handler | Overflow or irrelevant reverts | `bound(amount, 1e6, 1e12)` |
| `assume` for every precondition | Hits `max_assume_rejects`, run aborts | Use `bound` and `deal` instead |
| `fail_on_revert = false` sin tracking | Reverts silently skipped — false confidence | Enable después de handler bounded; track call counts |
| Ghost variables replican lógica del contrato | Masks bugs en ambos | Read contract state directly en invariants |
| `targetContract(address(vault))` directo | Fuzzer calls internal helpers, hits access controls | Target solo el handler |
| Single actor en handler | Misses multi-player bugs | Use actor array con ≥5 addresses |
| No VRF duplicate-callback test | Idempotency bug undetected | `MockVRF.fulfillTwice()` en handler |
| Testing solo happy path | Cancelación y pausing ignorados | Add `cancelDuel`, `pause` a handler selectors |
| `depth` bajo (default 15) | No alcanza complex multi-step states | Set `depth = 100` para accounting invariants |
| No `corpus_dir` en CI | Coverage gains no replayed | Configure `corpus_dir` en `foundry.toml` |
| Invariant lee solo un player | Misses balance-shift entre players | Iterate todos los actors en cada accounting invariant |

---

### OpenZeppelin v5.6.x — `tryGetDecimals()` (Jul 2026)

OpenZeppelin v5.6.0+ añadió `SafeERC20.tryGetDecimals()` para obtener decimals de tokens no verificados ([#6482](https://github.com/OpenZeppelin/openzeppelin-contracts/pull/6482)). Para invariant tests con USDC verificado en Ronin no aplica (decimals=6 conocido), pero para tests reutilizables con tokens cross-chain, preferir `tryGetDecimals()` sobre `IERC20Metadata(address(token)).decimals()` para evitar revert en tokens sin decimals.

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
| **Foundry v1.7.1 release (Osaka + BREAKING)** | https://github.com/foundry-rs/foundry/releases |
| **BREAKING: Fuzz seed random default (#13309)** | https://github.com/foundry-rs/foundry/pull/13309 |
| **check_interval speedup 3.6x (#13133)** | https://github.com/foundry-rs/foundry/pull/13133 |
| **Time-based invariant fuzzing (#12616)** | https://github.com/foundry-rs/foundry/pull/12616 |
| **Improved reentrancy detection (#13127)** | https://github.com/foundry-rs/foundry/pull/13127 |
| **Invariant optimization mode int256 (#13196)** | https://github.com/foundry-rs/foundry/pull/13196 |
| **Breaking: unresolved imports fail compile (#12848)** | https://github.com/foundry-rs/foundry/pull/12848 |
| **copyStorage/setArbitraryStorage unsafe (v1.7.1)** | https://github.com/foundry-rs/foundry/pull/13882 |
| **Osaka hardfork default (#13112)** | https://github.com/foundry-rs/foundry/pull/13112 |
| **Echidna v2.3.3 release (full changelog)** | https://github.com/crytic/echidna/releases/tag/v2.3.3 |
| **Echidna v2.3.3: excludeViewPure (#1552)** | https://github.com/crytic/echidna/pull/1552 |
| **Echidna v2.3.3: failure reason consistency (#1572)** | https://github.com/crytic/echidna/pull/1572 |
| **Echidna v2.3.3: Foundry reproducers (#1550)** | https://github.com/crytic/echidna/pull/1550 |
| **v1.7.1: expectRevert CREATE frames fixed (#14615)** | https://github.com/foundry-rs/foundry/pull/14615 |
| Foundry v1.7.1 immutable release pipeline (#14496) | https://github.com/foundry-rs/foundry/pull/14496 |
| Foundry --fuzz-seed in forge coverage (#14610) | https://github.com/foundry-rs/foundry/pull/14610 |
| Foundry preserve reverts under expectEmit (#14619) | https://github.com/foundry-rs/foundry/pull/14619 |
| Foundry reverter-address for CREATE frames (#14615) | https://github.com/foundry-rs/foundry/pull/14615 |
| Slither 0.11.6 — Solc 0.8.35 + ERC7201 support (#3015) | https://github.com/crytic/slither/pull/3015 |
| fast-check ^4.8.0 (property-based for worker/JS layer) | `.opencode/skills/vitest-worker-testing` |
| Foundry fuzzing metrics JSON output format | https://getfoundry.sh/forge/advanced-testing/invariant-testing |
| **Foundry nightly 2026-08: expectDelegateCall (#16192)** | https://github.com/foundry-rs/foundry/pull/16192 |
| **Foundry nightly 2026-08: SECP256k1 EC arithmetic (#16160)** | https://github.com/foundry-rs/foundry/pull/16160 |
| **Foundry nightly 2026-08: symbolic bounded arithmetic + saturating mul (#16200, #16171)** | https://github.com/foundry-rs/foundry/pull/16200 |
| **Foundry nightly 2026-08: unified campaign execution 2–3x faster (#15837)** | https://github.com/foundry-rs/foundry/pull/15837 |
| **Foundry nightly 2026-08: cover empty special functions (#16130)** | https://github.com/foundry-rs/foundry/pull/16130 |
| **Foundry nightly 2026-08: invariant revalidation cached (#16077)** | https://github.com/foundry-rs/foundry/pull/16077 |
| **Foundry nightly 2026-08: storage hooks stabilized (#16286)** | https://github.com/foundry-rs/foundry/pull/16286 |
| **Foundry nightly 2026-08: expectRevert match EVM errors (#16294)** | https://github.com/foundry-rs/foundry/pull/16294 |
| **forge-std v1.16.2: Vm interface cheatcodes (#872, #883)** | https://github.com/foundry-rs/forge-std/pull/872 |
| **Echidna v2.3.3: corpus workers (#1565, #1583)** | https://github.com/crytic/echidna/pull/1565 |
| **Echidna v2.3.3: TLS/Alchemy fix (#1581)** | https://github.com/crytic/echidna/pull/1581 |
| **Echidna v2.3.3: hevm update (#1575, #1580)** | https://github.com/crytic/echidna/pull/1575 |
| **Echidna v2.3.0 breaking (Etheno/gas/concolic removed)** | https://github.com/crytic/echidna/releases/tag/v2.3.0 |
| **Echidna v2.3.2-agents-preview-1 (MCP server)** | https://github.com/crytic/echidna/releases/tag/v2.3.2-agents-preview-1 |
| **Echidna v2.3.2: Foundry support improved (#1499)** | https://github.com/crytic/echidna/pull/1499 |
| **forge-std v1.16.1: error→err (#854)** | https://github.com/foundry-rs/forge-std/pull/854 |
