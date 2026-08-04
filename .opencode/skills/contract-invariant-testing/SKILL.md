---
name: contract-invariant-testing
description: >-
  Property-based and invariant testing for CryptoDuels smart contracts.
  Foundry stateful invariant tests (forge invariant), Echidna property
  testing, Hardhat fuzz integration, testing the 4 formal invariants
  (accounting balance, inDuel consistency, fee exactness, VRF idempotency),
  handler contracts, target selectors, guided vs unguided fuzzing,
  instrumented storage hooks, corpus persistence, and VRF callback edge
  case testing.
  Triggers on invariant, fuzz, property-based, Echidna, forge invariant,
  stateful testing, accounting invariant, balance check, handler, corpus,
  storage hooks, parseJson comments, grep-exclude.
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

> **Verificado: 2026-08-03** — Foundry **v1.8.0** (2026-08-01) es la versión estable actual. Nuevas features para invariant/fuzz: instrumented storage hooks (`vm::hook*`) (#15954), preserve fuzz replay runs (#15996), JSON comments en `vm.parseJson` (#15987), unified fuzz input pipeline (#15835). forge-std v1.16.1: `console.table()` y `currentFilePath()` #854. Hardhat 3.12: `--grep-exclude` para excluir tests por nombre (#8442). Medusa v1.0 sigue siendo sucesor de Echidna, Halmos consolidado como capa symbolic. Pin foundryup releases en CI con `foundryup --version <tag>` para determinismo.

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

Foundry nightly features cambian frecuentemente. Para CI, fijar la versión exacta de foundryup para evitar breaks entre compiles:

```bash
# En el workflow de CI, antes de correr tests:
foundryup --version nightly-2026-07-28
```

O pin la SHA del release. Esto evita que `forge test` falle por un feature nuevo en nightly que rompe la compatidad de los tests (ej. `error()` → `err()` en forge-std v1.16.1). Para dev-local, `foundryup` sin `--version` está bien.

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

## 11a. Foundry v1.8.0 — Instrumented Storage Hooks

Foundry v1.8.0 introduce cheatcodes para **instrumented storage analysis** en fuzz/invariant tests, permitiendo leer y rastrear cambios de storage durante campañas de fuzzing (#15954). Esto es especialmente útil para invariants que verifican que ciertas slots de storage no se modifican bajo condiciones específicas:

```solidity
// Hook storage access — registra todos los SLOAD/SSTORE durante fuzz
// vm::hook_* cheatcodes (Foundry 1.8.0+, #15954)
// Instrumented storage analysis para invariant tests:
// - Hooks permiten analizar qué slots accede cada llamada
// - Útil para detectar patrones de acceso sospechosos (front-running, storage collisions)
// - Compatible con fuzz y invariant campaigns

// Ejemplo: verificar que un invariant no accede slots de otros jugadores
function invariant_accountingBalance() public {
    // Con hooks activos, Foundry registra los SLOAD/SSTORE
    // y las métricas del corpus reflejan coverage de storage
    uint256 sumBalances;
    address[] memory players = handler.getActors();
    for (uint256 i = 0; i < players.length; i++) {
        sumBalances += vault.balances(players[i]);
    }
    assertEq(sumBalances + handler.sumEscrows(), usdc.balanceOf(address(vault)));
}
```

> **Nota:** Los storage hooks se activan automáticamente durante fuzz/invariant. No requieren configuración manual para el caso básico. Para análisis avanzados de storage patterns, consulta [forge-std storage hooks docs](https://github.com/foundry-rs/foundry/pull/15954).

---

## 11b. Corpus Persistence para Fuzz Campaigns

La persistencia de corpus es clave para mantener coverage entre runs y campañas largas. Foundry guarda un corpus basándose en coverage de path que se replaya automáticamente (#15867):

```toml
[invariant]
corpus_dir      = "cache/invariant-corpus"  # coverage-guided replay automático
shrink_run_limit = 5000                      # minimiza corpus cuando fails
```

Cuando un invariant falla, Foundry automáticamente minimiza el corpus roto para producir la secuencia de llamadas mínima que reproduce el fallo (#15867), reemplazando el enfoque anterior basado en `shrink_run_limit`. Para fuzz tests, usa `--fuzz-corpus-dir` para persistir corpus de fuzz:

```bash
# Persistir corpus de fuzz entre runs de CI
forge test --match-contract FuzzTest --fuzz-corpus-dir cache/fuzz-corpus

# Invariant con corpus persistente
forge test --match-contract InvariantTest --corpus-dir cache/invariant-corpus
```

> **Nota:** La preservación de tmin (minimum test case) para fuzz replay failures se corrigió en nightly 2026-07-28 (#15868). Esto asegura que los casos mínimos encontrados se conservan entre runs, mejorando la efectividad de regresión.

---

## 11c. forge-std v1.16.1 — `console.table()` y `currentFilePath()`

forge-std v1.16.1 añade utilidades de debug que mejoran la legibilidad de output en invariant/fuzz tests:

```solidity
// console.table() — imprime arrays/tablas formateadas (forge-std v1.16.1)
function testConsoleTable() public {
    address[5] memory players = [
        makeAddr("alice"),
        makeAddr("bob"),
        makeAddr("charlie"),
        makeAddr("dave"),
        makeAddr("eve")
    ];
    uint256[5] memory balances = [
        vault.balances(players[0]),
        vault.balances(players[1]),
        vault.balances(players[2]),
        vault.balances(players[3]),
        vault.balances(players[4])
    ];
    console.table(players, balances);  // imprime tabla legible de balances
}

// currentFilePath() — retorna la ruta del archivo de test actual (forge-std v1.16.1)
function testCurrentFilePath() public {
    console.log("Running from:", currentFilePath());
    // Output: Running from: /path/to/test/invariant/VaultInvariant.t.sol
}
```

Útiles para:
- **Debug de invariants**: tablas formateadas muestran balances/estado sin parsear logs
- **Identificación de test**: `currentFilePath()` ayuda a rastrear de qué archivo proviene el log en tests paralelos con `workers = auto`

---

## 11d. JSON Comments en `vm.parseJson` (Foundry v1.8.0)

Foundry v1.8.0 permite comentarios en JSON, tanto `//` como `/* */`, facilitando fixture files con anotaciones (#15987):

```solidity
string memory jsonWithComments = vm.parseJson(
    vm.readFile("fixtures/test.json")
);
// test.json puede ahora contener:
// "// This is a comment" or "/* block comment */"
// Antes de v1.8.0, vm.parseJson fallaba con JSON parse errors
```

---

## 11e. Hardhat 3.x Invariant Config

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

> **Hardhat 3.12 note:** `--grep-exclude` permite excluir tests por nombre usando patrón regex (#8442). Útil para excluir tests de invariants específicos durante CI rápido:
>
> ```bash
> # Ejecutar todos los tests excepto los de invariant
> npx hardhat test --grep ".*" --grep-exclude "(?i)invariant"
>
> # Excluir tests de un archivo específico
> npx hardhat test --grep-exclude "Vault.t.sol"
> ```
>
> El flag se aplica solo al subtask que lo declara (solidity-test). Mocha y node:test runners lo ignoran.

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
| fast-check ^4.8.0 (property-based for worker/JS layer) | `.opencode/skills/vitest-worker-testing` |
| Foundry fuzzing metrics JSON output format | https://getfoundry.sh/forge/advanced-testing/invariant-testing |
| Foundry v1.8.0 storage hooks (#15954) | https://github.com/foundry-rs/foundry/pull/15954 |
| Foundry v1.8.0 preserve fuzz replay (#15996) | https://github.com/foundry-rs/foundry/pull/15996 |
| Foundry v1.8.0 JSON comments (#15987) | https://github.com/foundry-rs/foundry/pull/15987 |
| Foundry v1.8.0 unified fuzz pipeline (#15835) | https://github.com/foundry-rs/foundry/pull/15835 |
| Corrupted tmin replay fix (#15868) | https://github.com/foundry-rs/foundry/pull/15868 |
| Foundry v1.8.0 release (2026-08-01) | https://github.com/foundry-rs/foundry/releases |
| forge-std v1.16.1 (#854 → #855) | https://github.com/foundry-rs/forge-std/pull/854 |
| Hardhat 3.12 --grep-exclude (#8442) | https://github.com/NomicFoundation/hardhat/pull/8442 |
