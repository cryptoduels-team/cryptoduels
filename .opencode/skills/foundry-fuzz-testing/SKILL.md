---
name: foundry-fuzz-testing
description: >-
  Fuzz and invariant testing for CryptoDuels contracts using Foundry forge.
  Covers: fuzz test patterns, invariant definitions, cheatcodes (vm.prank,
  vm.deal, vm.expectRevert, vm.assumeNoRevert, EIP-7702 sign/attachDelegation),
  Hardhat 3 native Solidity tests interop, VRF mock for testing, Foundry v1.0.0
  breaking changes, optimizer parity, new lints, Solidity 0.8.36 SSA.
triggers:
  - fuzz
  - invariant test
  - forge test
  - foundry test
  - property testing
  - fuzzing solidity
  - forge debug
  - foundry upgrade
verified: 2026-07-28
foundry_version: "1.0.0"
forge_std_version: "1.12.0"
hardhat_version: "3.11"
solidity_version: "0.8.36"
scope: contracts
auto_invoke:
  - "Use when relevant: Fuzz and invariant testing for CryptoDuels contracts using Foundry forge"
---

# Foundry Fuzz & Invariant Testing

> **Verificado: 2026-07-28** — Foundry v1.0.0 stable (2026-02-10), nightly activo diario (Jul 2026). Breaking changes críticos: optimizer disabled by default, `testFail*` removed, `expectRevert` disabled for internal calls, `forge debug` subcommand removed. Solidity 0.8.36 SSA experimental gains. forge-std v1.12.0, Hardhat 3.11 Amsterdam (experimental).
> **Skill paralela**: `contract-invariant-testing` cubre invariants formales en profundidad
> (Medusa, Echidna, formal property catalog, `afterInvariant()` hook). Esta skill se enfoca en **fuzz patterns + cheatcodes
> + foundry tooling**. `solidity-testing` cubre Hardhat 3 + node:test estándar (no fuzz).

## Foundry v1.0.0 — Breaking Changes CRÍTICOS (2026-02-10)

> **Estable: v1.0.0** (2026-02-10). Releases ahora **inmutables** (no se sobreescriben).
> Pin `foundryup --version 1.0.0` reproducible en CI.

| Breaking | Impacto en CryptoDuels | Acción |
|----------|------------------------|--------|
| **Optimizer disabled by default** | Gas reports de tests NO reflejan producción. Parity perdida con Hardhat 3. | Agregar `optimizer = true` + `optimizer_runs` en `foundry.toml` — BLOCKER si no se hace. |
| **`testFail*` pattern removed** | Tests con prefix `testFail_` fallan con error de compilación. | Renombrar a `test_revert*` o usar `vm.expectRevert()` con assert. |
| **`expectRevert` disabled for internal calls** | `vm.expectRevert` no funciona para llamadas internas (internal functions). | Usar `vm.expectRevert` solo para calls externas; para internal, usar try/catch o reestructurar. |
| **`forge debug` subcommand removed** | `forge debug <tx>` ya no existe. | Usar `forge test --debug` o `forge script --debug` en su lugar. |
| **`forge bind --ethers` removed** | Solo `--alloy` bindings disponibles. | Si usabas `--ethers`, migrar a `--alloy`. |
| **Legacy console.sol signatures removed** | `console.log` old signatures (e.g. `log_string`) removed. | Usar nuevas signatures (e.g. `log(string)`). |

### Optimizer Parity (CRITICO)

```toml
[profile.default]
solc_version = "0.8.28"          # CryptoDuels pinned (ver Solidity 0.8.36 abajo)
optimizer = true                 # REQUIRED: v1.0.0 lo deshabilita por defecto
optimizer_runs = 200             # Parity con Hardhat 3 default
evm_version = "cancun"           # Ronin actual — ver EVM versioning abajo
```

Sin `optimizer = true`, los gas reports de Foundry tests NO coinciden con producción.
Esto afecta: estimación de gas para operator tx, validación de fee calculations,
y cualquier test que asuma gas budgets fijos.

## Solidity 0.8.36 — SSA Gains (Jul 2026)

| Cambio | Impacto |
|--------|---------|
| **SSA CFG experimental** — stack-to-memory spilling | Soluciona `stack-too-deep` en SSA backend. Affects complex fuzz tests con muchas variables. |
| `solc_version = "0.8.36"` en foundry.toml | Opcional — si quieres SSA gains. CryptoDuels pin 0.8.28 por compatibilidad con OZ v5.6.1. |

> **Nota**: OZ v5.6.1 tested con 0.8.28. Upgrade a 0.8.36 requiere verificar
> compatibilidad con OZ upgradeable contracts antes de cambiar.

## EVM Versioning (Ronin vs Foundry)

| EVM | Soporte | Uso en CryptoDuels |
|-----|---------|-------------------|
| `cancun` | Ronin mainnet, stable | Default — coincide con Ronin actual |
| `prague` | Foundry stable | Necesario si usas EIP-7702 cheatcodes (`vm.signDelegation`) |
| `amsterdam` | HH 3.11+ experimental, Foundry nightly | EIP-7778, EIP-7928 — experimental, no default |

```toml
# Opción A: Coincidir con Ronin (recomendado)
evm_version = "cancun"

# Opción B: Si necesitas EIP-7702 cheatcodes en tests
evm_version = "prague"

# Opción C: Experimental — Amsterdam (HH 3.11+, Foundry nightly)
# foundry.toml: evm_version = "amsterdam"
# hardhat.config.ts: hardfork: "amsterdam"
```

## Nightly 2026 — Features Relevantes

| Área | Novedad | Fuente | Impacto |
|------|---------|--------|---------|
| `[invariant]` | **`workers = "auto"`** (PR #15726, 2026-07-17) | [foundry#15726](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | Reemplaza fixed `workers=N` por `"auto"` en foundry.toml |
| `[invariant]` | **`assert_all = true`** por defecto (PR #12587) | [foundry#12587](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | Evalúa TODAS las `invariant_*` por run. Comportamiento stable futuro. |
| cheatcode | **`vm.getSelectors(address)`** (PR #15767) | [foundry#15767](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | Debug de handlers y coverage verification |
| cheatcode | **Script sender nonce override** (PR #15783) | [foundry#15783](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | Test de nonce gaps y transaction order dependency |
| cheatcode | **`cast mktx` con signatures** (PR #15782) | [foundry#15782](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | Testing de txs firmadas sin node |
| cheatcode | **`vm.skip(bool, string)`** (PR #15795) | [foundry#15795](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | Skip tests con razón en logs |
| cheatcode | **Debugger storage + transient** (PR #15753, #15708) | [foundry#15753](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | Debug de test failures complejos |
| anvil | **`eth_callBundle`** (PR #15691) | [foundry#15691](https://github.com/foundry-rs/foundry/releases/tag/nightly-d81f81fc38e30830f2c7ebf57e84f7b5d3d4d6a1) | Testing de frontrunning / MEV scenarios |
| anvil | **`eth_simulateV1` support** (PR #15869) | [foundry#15869](https://github.com/foundry-rs/foundry/releases/tag/nightly-d81f81fc38e30830f2c7ebf57e84f7b5d3d4d6a1) | Simulación de deploy desde anvil |
| anvil | **External factory deployment verification** (PR #15863) | [foundry#15863](https://github.com/foundry-rs/foundry/releases/tag/nightly-12ababa03706a95a37945ca60df162fc18074308) | `forge verify` para factories externas |
| new lints | **protected-vars, unsafe ecrecover, unsafe ERC721 mint, selector collisions, enumerable loop removal, boundary tautology, balance reentrancy** | [nightly-5aff6cd](https://github.com/foundry-rs/foundry/releases/tag/nightly-5aff6cd84d44310087aacca088500cc147f5a0bf) | Nuevos lints en `forge build --diagnostic` — revisar antes de deploy |

## When to Run

| Phase | Command | Fuzz Runs | Purpose |
|-------|---------|-----------|---------|
| During development | `forge test` | 256 (default) | Fast feedback on every save |
| Before PR | `forge test --fuzz-runs 10000` | 10,000 | Deep fuzz to catch edge cases |
| Before deploy | `forge test --fuzz-runs 100000` | 100,000 | Exhaustive pre-production sweep |
| CI daily | `forge test --fuzz-seed $DAILY_SEED --fuzz-runs 50000` | 50,000 | Reproducible daily regression |

Configure in `foundry.toml` (Foundry v1.0.0+ — todos los params relevantes):

```toml
[profile.default]
solc_version = "0.8.28"          # CryptoDuels pinned solc (OZ v5.6.1 compatible)
evm_version = "cancun"           # Ronin actual — ver EVM versioning arriba
optimizer = true                 # v1.0.0 lo deshabilita por defecto — REQUIRED
optimizer_runs = 200             # Parity con Hardhat 3 default
dynamic_test_linking = true      # Foundry v1.0+ — recompila menos en cada test

[fuzz]
runs = 10000
seed = "0x1"                     # Pin seed para reproducibilidad en CI
max_test_rejects = 65536         # Cuántos vm.assume reject antes de abortar test
show_metrics = true              # Print coverage metrics por fuzz run

[invariant]
runs = 500                       # Number of call sequences
depth = 100                      # Calls per sequence (CryptoDuels: 50+ recommended)
fail_on_revert = false           # true catches unexpected reverts — false mientras handler es WIP
shrink_run_limit = 5000          # Intentos para shrinkear secuencia que falla
show_metrics = true              # Coverage por handler/selector — debug gold
corpus_dir = "test/corpus"       # Persiste secuencias interesantes (Foundry v1.3+)
workers = "auto"                 # Default desde nightly 2026-07-17 (PR #15726) — usa CPU cores
```

## Fuzz Testing Basics

Fuzz tests receive random inputs from the fuzzer. Forge calls the function many times with different values, trying to find inputs that break assertions.

### Writing a Fuzz Test

Prefix with `testFuzz_`. Each parameter gets randomized by the fuzzer.

```solidity
import {Test} from "forge-std/Test.sol";

contract FuzzDepositTest is Test {
    Vault vault;
    MockUSDC usdc;

    function setUp() public {
        usdc = new MockUSDC();
        vault = new Vault(address(usdc));
    }

    function testFuzz_deposit(uint256 amount) public {
        // bound() constrains the range without discarding inputs
        // USDC has 6 decimals — test realistic amounts
        amount = bound(amount, 1, 100_000 * 1e6); // 1 wei to 100k USDC

        address player = makeAddr("player");
        deal(address(usdc), player, amount);

        vm.startPrank(player);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        vm.stopPrank();

        assertEq(vault.balances(player), amount, "Balance must match deposit");
        assertEq(usdc.balanceOf(address(vault)), amount, "Vault USDC must match");
    }
}
```

### bound() vs vm.assume() vs vm.assumeNoRevert()

| Technique | Behavior | Use When |
|-----------|----------|----------|
| `bound(x, min, max)` | Wraps x into [min, max] range | Constraining numeric ranges (preferred) |
| `vm.assume(condition)` | Discards input if false, retries | Filtering non-numeric conditions |
| `vm.assumeNoRevert()` (forge-std v1.10+) | Discards el run actual si la siguiente call revierte | Cuando NO te importa qué inputs hacen revert (function pre-conditions) |

**Anti-pattern**: `vm.assume()` that filters >90% of inputs wastes fuzzer budget. Always prefer `bound()` for numeric ranges.

`vm.assumeNoRevert()` es el patrón moderno (Foundry 2026) para tests donde no quieres
hardcodear las pre-conditions de la función bajo test:

```solidity
function testFuzz_depositValid(uint256 amount) public {
    vm.assumeNoRevert();           // Si vault.deposit reverts, descarta este input
    vault.deposit(amount);          // Solo runs válidos asertan invariants
    assertGt(vault.balances(msg.sender), 0);
}
```

> **Cuidado**: si demasiados runs reviertan, llegarás al límite `max_test_rejects`
> (default 65536) y el test fallará. Sube el límite o estrecha con `bound()`.

```solidity
// BAD: filters most inputs
function testFuzz_bad(uint256 amount) public {
    vm.assume(amount > 1e6 && amount < 100e6); // discards ~99.99% of uint256 space
}

// GOOD: wraps into range
function testFuzz_good(uint256 amount) public {
    amount = bound(amount, 1e6, 100e6); // every input produces a valid test
}
```

### Edge Case Fixtures

Define specific values the fuzzer must include:

```solidity
uint256[] public amountFixtures = [0, 1, 1e6, type(uint96).max];

function testFuzz_withdrawEdgeCases(uint256 idx) public {
    uint256 amount = amountFixtures[bound(idx, 0, amountFixtures.length - 1)];
    // Test with known edge case values
}
```

## Invariant Testing (The Crown Jewel)

Invariant tests define properties that MUST hold regardless of how functions are called. Forge generates random sequences of calls trying to break them. This is **stateful** fuzzing: state from one call carries to the next.

Two dimensions control thoroughness:
- **runs**: Number of random call sequences generated (default 256)
- **depth**: Number of calls per sequence (default 15 — increase to 50+ for production)

### CryptoDuels Critical Invariants

| # | Invariant | Expression |
|---|-----------|------------|
| 1 | **Accounting** | `sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault)` |
| 2 | **InDuel consistency** | `inDuel[player] == true` iff player has an ACTIVE duel |
| 3 | **Fee exactness** | `fee == (2 * entryAmount * feeBps) / 10000` for every resolved duel |
| 4 | **VRF idempotency** | Each duel resolved exactly once by VRF callback |
| 5 | **No double escrow** | Player cannot enter two duels simultaneously |
| 6 | **withdraw/cancel never paused** | `withdraw()` and `cancelDuel()` succeed even when paused |

### The Handler Pattern

Direct invariant tests call random contract functions — but real users follow logical sequences (deposit before duel, etc.). A Handler wraps your contract to enforce realistic call ordering, track ghost state, and bound inputs to realistic ranges.

> **Plantilla completa + ghost variable catalog + targetSelector/excludeSender en
> `references/handler-pattern.md`** — cargar bajo demanda al escribir un Handler nuevo.

Esqueleto mínimo:

```solidity
contract VaultHandler is Test {
    Vault public vault;
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor); _; vm.stopPrank();
    }

    function deposit(uint256 amount, uint256 seed) external useActor(seed) {
        amount = bound(amount, 1e6, 10_000e6);
        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }
    // ... withdraw, createDuel, resolveDuel ...
}

contract AccountingInvariantTest is Test {
    function setUp() public {
        // ... deploy ...
        targetContract(address(handler));   // CRITICAL: handler, not vault
    }

    function invariant_accountingBalances() public view {
        assertEq(
            usdc.balanceOf(address(vault)),
            handler.ghost_totalDeposited() - handler.ghost_totalWithdrawn()
        );
    }

    function invariant_callSummary() public view {}  // Forge prints call seq on fail
}
```

### Coverage-Guided Fuzzing (Foundry v1.3+)

Enable corpus persistence to let the fuzzer learn from previous runs:

```toml
[invariant]
corpus_dir = "test/corpus"    # Persist and mutate call sequences
```

The fuzzer stores interesting call sequences and mutates them to find new coverage paths. This significantly improves invariant discovery over pure random generation.

## Essential Cheatcodes

| Cheatcode | Use in CryptoDuels | Example |
|-----------|-------------------|---------|
| `vm.prank(addr)` | Impersonate player for single call | `vm.prank(player); vault.deposit(100e6);` |
| `vm.startPrank(addr)` / `vm.stopPrank()` | Multi-call impersonation (operator flow) | Approve + deposit sequence |
| `deal(token, addr, amount)` | Give USDC to test players | `deal(address(usdc), player, 1000e6);` |
| `hoax(addr, value)` | Prank + deal ETH in one call | `hoax(operator, 0.01 ether);` |
| `vm.expectRevert(selector)` | Verify reverts on unauthorized ops | `vm.expectRevert(Vault.InsufficientBalance.selector);` |
| `vm.expectEmit(t, t, f, t)` | Assert event emission | Check `DuelResolved` event fields |
| `vm.warp(timestamp)` | Advance time for timeout testing | `vm.warp(block.timestamp + 1 hours);` |
| `vm.roll(blockNumber)` | Advance blocks for VRF confirmation | `vm.roll(block.number + 10);` |
| `vm.mockCall(addr, data, ret)` | Mock VRF coordinator response | Mock `requestRandomSeed` return |
| `makeAddr(name)` | Create labeled address | `address player = makeAddr("alice");` |
| `vm.snapshotState()` | Snapshot EVM state for comparison | Verify no-op after double callback |
| `vm.assumeNoRevert()` (v1.10+) | Discards fuzz run if next call reverts | Skip pre-condition violations sin hardcodear bound |
| `vm.setSeed(uint256)` (v1.10+) | Pin RNG seed mid-test for determinismo | Reproducir bugs encontrados por fuzz |
| `vm.randomBytes(uint256)` (v1.10+) | Generate random bytes deterministically | Mock VRF seeds reproducibles |
| `vm.randomBool()` / `vm.randomInt()` (v1.10+) | Reemplazo limpio de `keccak256(abi.encode(..))` | Choices random en handlers |
| `vm.expectPartialRevert(bytes4, address)` (v1.10+) | Expect revert con error en address específica | Verificar que error vino del Vault, no de ERC20 |
| `vm.skip(bool, string)` (v1.10+) | Skip test con razón al log | Skip tests Ronin-only en CI Mainnet |
| `vm.signDelegation(addr, pk)` (EIP-7702) | Firma delegación EOA → contract | Tests si CryptoDuels añade smart accounts |
| `vm.attachDelegation(signed)` (EIP-7702) | Designa next call como tx EIP-7702 | Combina con signDelegation |
| `vm.signAndAttachDelegation(addr, pk)` (EIP-7702) | Firma + attach en un solo paso | Atajo común |
| `vm.signP256(pk, digest)` (forge-std v1.10+) | Firma secp256r1 (passkeys/WebAuthn) | Útil si CryptoDuels integra WebAuthn / social recovery |
| `vm.getSelectors(addr)` (nightly 2026-07-17) | Retorna bytes4[] con todos selectors de un contrato | Debug de handlers y coverage verification |

> **EIP-7702 + Ronin**: Ronin mainnet **NO soporta Prague** todavía (mayo 2026).
> Estos cheatcodes son útiles solo si CryptoDuels migra a una L2 con EIP-7702 o
> simulas escenarios futuros. Para tests actuales mantén `evm_version = "cancun"`.
>
> **Amsterdam (2026-07-21)**: Hardhat 3.11+ soporta experimentalmente Amsterdam (EIP-7778, EIP-7928).
> Foundry nightly también soporta Amsterdam (PR #15682). Si necesitas testar EIP-7702 en un entorno
> compatible, usa `evm_version = "amsterdam"` en foundry.toml o `hardfork: "amsterdam"` en HH3.11+.

### Custom Error Assertions

CryptoDuels uses custom errors (no `require` strings). Assert them by selector:

```solidity
// Contract defines: error InsufficientBalance(uint256 requested, uint256 available);
vm.expectRevert(
    abi.encodeWithSelector(Vault.InsufficientBalance.selector, 200e6, 100e6)
);
vault.withdraw(200e6);
```

## VRF Mock for Testing

Ronin VRF uses `msg.value` payment (no subscriptions). For testing, create a mock that immediately fulfills.

```solidity
contract MockVRFCoordinator {
    uint256 private _nextRequestId;
    mapping(uint256 => address) public requestToConsumer;

    function requestRandomSeed(uint256 /* callbackGasLimit */)
        external
        payable
        returns (bytes32 requestId)
    {
        _nextRequestId++;
        requestId = bytes32(_nextRequestId);
        requestToConsumer[uint256(requestId)] = msg.sender;
    }

    /// Test helper: fulfill with deterministic seed
    function fulfillDeterministic(bytes32 requestId, uint256 duelId) external {
        uint256 seed = uint256(keccak256(abi.encodePacked(duelId, requestId)));
        address consumer = requestToConsumer[uint256(requestId)];
        IVRFConsumer(consumer).rawFulfillRandomSeed(requestId, seed);
    }

    /// Test helper: fulfill with specific seed for reproducible results
    function fulfillWithSeed(bytes32 requestId, uint256 seed) external {
        address consumer = requestToConsumer[uint256(requestId)];
        IVRFConsumer(consumer).rawFulfillRandomSeed(requestId, seed);
    }
}
```

### VRF Edge Case Tests

```solidity
function test_lateCallback_afterCancel() public {
    // Setup: create duel, cancel it, then fulfill VRF
    bytes32 requestId = _createAndCancelDuel();

    // Late callback should be silently ignored (check duel.status != ACTIVE)
    mockVRF.fulfillDeterministic(requestId, duelId);

    // Duel status must remain CANCELLED
    assertEq(uint256(vault.getDuelStatus(duelId)), uint256(Status.CANCELLED));
}

function test_doubleCallback_isNoop() public {
    bytes32 requestId = _createDuel();

    // First fulfill resolves the duel
    mockVRF.fulfillDeterministic(requestId, duelId);
    assertEq(uint256(vault.getDuelStatus(duelId)), uint256(Status.RESOLVED));

    // Second fulfill is a no-op (no revert, no state change)
    uint256 snapshotId = vm.snapshotState();
    mockVRF.fulfillDeterministic(requestId, duelId);
    // State unchanged — balances identical
}

function test_vrfPayment_exactAmount() public {
    uint256 vrfCost = 0.001 ether;
    // Operator must send exact msg.value for VRF
    vm.deal(operator, vrfCost);
    vm.prank(operator);
    vault.createDuel{value: vrfCost}(player1, player2, tier);
}
```

## Hardhat 3 Integration (GA en 2026)

Hardhat 3 ya está GA. Soporta **Solidity tests nativos** Foundry-compatible: mismo formato `.t.sol`,
mismos cheatcodes via `forge-std`, sin plugin. Permite mantener un único repo de tests que corre
en ambos runners (forge para velocidad, hardhat para integración con TS/scripts deploy).

### Setup

HH3 detecta `.t.sol` automáticamente. Usa `forge-std` instalado vía npm o forge.

```bash
# Instalar forge-std en proyecto Hardhat 3
npm install --save-dev github:foundry-rs/forge-std

# Run all Solidity tests
npx hardhat test

# Run con coverage (built-in en HH3, NO necesita plugin)
npx hardhat test --coverage

# Run contra chain específica (Ronin = chain-type custom)
npx hardhat test --chain-type optimism   # built-in: l1, optimism
```

### Configuración HH3 declarativa

> **Hardhat 3.10+**: `memoryLimit` (max MB) y `timeout` (ms por call) disponibles en `test.solidity`.
> Previenen OOM kills y hangs en CI con fuzz/invariant tests pesados.

```ts
// hardhat.config.ts (HH3 — declarativo, sin side-effects)
import type { HardhatUserConfig } from "hardhat/config";

const config: HardhatUserConfig = {
  solidity: { version: "0.8.28", settings: { evmVersion: "cancun" } },
  test: {
    solidity: {
      timeout: 60_000,       // ms max por call (fuzz/invariant)
      memoryLimit: 4096,     // MB — previene OOM en invariant tests pesados
      // Hardhat 3 lee mismos params que foundry.toml [fuzz]/[invariant]
    },
  },
};
export default config;
```

### Import Compatibility

```solidity
// Works in both Foundry and Hardhat 3
import {Test} from "forge-std/Test.sol";

contract MyTest is Test {
    function testFuzz_example(uint256 x) public {
        x = bound(x, 1, 1000);
        // Cheatcodes work identically: vm.prank, vm.deal, vm.warp, etc.
    }
}
```

### Key Differences from Foundry

| Feature | Foundry (`forge`) | Hardhat 3 (`npx hardhat test`) |
|---------|-------------------|-------------------------------|
| Speed | Faster (Rust-native) | Slower but integrates with HH ecosystem |
| FFI cheatcode | Enabled by default | Disabled by default (security) |
| Config | `foundry.toml` | `hardhat.config.ts` -> `test.solidity` |
| Deploy scripts | Solidity scripts | `hardhat-deploy` (JS/TS) |
| Cheatcode import | `forge-std/Test.sol` | Same — uses `forge-std` |
| Invariant testing | Full support | Supported (same `.t.sol` format) |
| Snapshot check | N/A | **READ-ONLY by default** (v3.9.1+) — `--snapshot-check=force` para actualizar |
| Memory/timeout | `[fuzz] timeout` | `memoryLimit` + `fuzz.timeout` / `invariant.timeout` (v3.10+) |

### Hardhat 3 Breaking Changes (2026)

| Breaking | Version | Impact |
|----------|---------|--------|
| `--snapshot-check` READ-ONLY | v3.9.1 (PR #8391) | Cambiar snapshot sin bandera = error. Usa `--snapshot-check=force` explícito |
| EIP-712 name resolution stricter | v3.10 (PR #8417) | Names deben resolver exactamente; breaks con aliases |
| `hardhat node` CLI options broken | v3.9.1 → fixed v3.10 | `--chain-id`, `--fork`, `--fork-block-number` ahora funcionan correctamente (PR #8438) |
| Amsterdam hardfork experimental | v3.11 (PR #8447) | EIP-7778, EIP-7928 disponibles con `hardfork: "amsterdam"` — NO default |

### Recommended Workflow for CryptoDuels

```bash
# Fast iteration during development (Foundry)
forge test --match-contract FuzzDeposit -vvv

# Full suite including TS integration tests (Hardhat)
npx hardhat test

# Pre-deploy exhaustive fuzz (Foundry)
forge test --fuzz-runs 100000 --match-path "test/invariants/*"
```

## Test File Structure

```
contracts/test/
  invariants/
    AccountingInvariant.t.sol    # sum(balances) + sum(escrows) == USDC.balanceOf(vault)
    InDuelConsistency.t.sol      # inDuel[player] iff active duel exists
    FeeExactness.t.sol           # fee formula correctness
    Handler.t.sol                # Shared handler with ghost variables
  security/
    Reentrancy.t.sol             # Reentrancy on withdraw/cancel
    VRFCallbackSafety.t.sol      # Late/double/failed VRF callbacks
    SelfMatch.t.sol              # Player cannot duel themselves
    PauseSafety.t.sol            # withdraw/cancel work when paused
  fuzz/
    FuzzDeposit.t.sol            # Random deposit amounts, 6-decimal USDC
    FuzzWithdraw.t.sol           # Withdraw up to balance, never more
    FuzzFeeCalculation.t.sol     # Fee formula across all tiers
    FuzzDuelLifecycle.t.sol      # Create -> resolve -> payout sequence
  mocks/
    MockUSDC.sol                 # 6-decimal ERC20 for testing
    MockVRFCoordinator.sol       # Instant deterministic VRF fulfillment
```

## Anti-Patterns

| Anti-Pattern | Why It Is Bad | Fix |
|-------------|---------------|-----|
| `vm.assume()` filtering >90% of inputs | Wastes fuzzer budget, most runs discarded | Use `bound()` for numeric ranges |
| Invariant tests without a Handler | Direct calls bypass realistic sequences | Always use a Handler with `targetContract()` |
| Only 256 fuzz iterations | Default is too low for production security | 10,000+ for PRs, 100,000+ pre-deploy |
| Testing with 18-decimal amounts | USDC has 6 decimals — masks overflow bugs | Always use `1e6` scale in USDC tests |
| Mocking VRF happy path only | Misses late/double/failed callback bugs | Test cancel-then-fulfill, double-fulfill, gas-limit fail |
| No ghost variables in Handler | Cannot verify cumulative invariants | Track deposits, withdrawals, escrows in ghost vars |
| `fail_on_revert = true` too early | Blocks exploration of valid revert paths | Start `false`, enable `true` once handlers are stable |
| Skipping `invariant_callSummary` | Hard to debug which call sequence broke invariant | Always include — Forge prints it on failure |
| Hardcoded fuzz seed in CI | Same inputs every run, no new coverage | Rotate seed weekly: `seed = keccak256(weekNumber)` |
| Not testing operator permissions | Operator key compromise is a critical risk | Fuzz unauthorized callers on `onlyOperator` functions |
| Invariant depth = 15 (default) | Too shallow for complex state transitions | Set depth to 50+ in `foundry.toml` |
| Conditional logic in invariants | Creates false positives — invariants should be unconditional | Split into separate invariant functions per condition |
| `optimizer = false` en foundry.toml | Gas reports NO reflejan producción (Foundry v1.0.0) | Agregar `optimizer = true` + `optimizer_runs = 200` |
| `testFail_` prefix en tests | Foundry v1.0.0 eliminó el pattern — compilation error | Renombrar a `test_revert*` + usar `vm.expectRevert()` |
| `expectRevert` en calls internas | Foundry v1.0.0 deshabilita internal calls por defecto | Usar try/catch o reestructurar para calls externas |
| `forge debug` subcommand | Foundry v1.0.0 eliminó `forge debug` — reemplazado por `--debug` flag | Usar `forge test --debug` o `forge script --debug` |
