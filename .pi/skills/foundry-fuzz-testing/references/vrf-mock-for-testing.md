# foundry-fuzz-testing — material de referencia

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

> **Foundry v1.7.1 — `preserve reverts under expectEmit`** (PR #14619): Si tu test usa
> `expectEmit` (espera eventos VRF) y luego realiza assertion que podría revertir, el revert
> data se preserva correctamente en v1.7.1+. No necesitas workarounds — las tests existentes
> de VRF mock con expectEmit + revert ya funcionan.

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

### VRF Mock con `expectAndMockCall` (forge-std v1.16.0+)

Forge-std v1.16.0 añadió `expectAndMockCall` que combina expect revert + mock return
en una sola call. Ideal para VRF mock:

```solidity
function testVRF_mockWithExpectAndMockCall() public {
    // Espera que se llame a requestRandomSeed Y mockea el retorno
    bytes32 expectedRequestId = bytes32(uint256(42));
    expectAndMockCall(
        address(mockVRF),
        abi.encodeWithSelector(
            IVRFCoordinator.requestRandomSeed.selector, 500000
        ),
        abi.encode(expectedRequestId)
    );

    // La call returna el mockeado requestId
    bytes32 requestId = mockVRF.requestRandomSeed{value: 0.001 ether}(500000);
    assertEq(requestId, expectedRequestId);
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
| `--grep-exclude` para tests | v3.12 (PR #8442, merged 2026-07-30) | Excluir tests por nombre: `npx hardhat test --grep-exclude "integration"` — soportado en solidity-test y mocha runners |
| `--tolerance` para `--snapshot-check` | v3.13 (PR #8487, merged 2026-08-12) | Permitir drift porcentual entre gas snapshots: `npx hardhat test --snapshot-check --tolerance 5` (±5%) |
| Gas snapshot con BigInt | v3.14 (PR #8488, merged 2026-08-20) | Cheatcode values almacenados como raw strings, diffs calculados con BigInt. Más preciso para gas reports grandes |
| Fuzz counterexamples hex | v3.14 (PR #8500, merged 2026-08-20) | Byte arrays (`calldata`, `sender`, `address`) impresos como hex (`0x3e2033b3...`) en vez de comma-separated lists. Mucho mas legible |
| EDR platform-specific deps | v3.14 (PR #8540, merged 2026-08-20) | Reduce install size de Hardhat: EDR usa `optionalDependencies` por plataforma |

### Recommended Workflow for CryptoDuels

```bash
# Fast iteration during development (Foundry)
forge test --match-contract FuzzDeposit -vvv

# Full suite including TS integration tests (Hardhat)
npx hardhat test

# Exclude integration tests in CI (Hardhat 3.12+)
npx hardhat test --grep-exclude "integration"

# Gas snapshot con tolerancia (Hardhat 3.13+)
npx hardhat test --snapshot-check --tolerance 5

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
| Not pinning `seed` in foundry.toml | ⚠️ Foundry 1.7+ random seed por defecto — tests no deterministas | **OBLIGATORIO**: `seed = "0x1"` en `[fuzz]` section |
| Not testing operator permissions | Operator key compromise is a critical risk | Fuzz unauthorized callers on `onlyOperator` functions |
| Invariant depth = 15 (default) | Too shallow for complex state transitions | Set depth to 50+ in `foundry.toml` |
| Conditional logic in invariants | Creates false positives — invariants should be unconditional | Split into separate invariant functions per condition |
| Bool return in invariant function | forge-std v1.16.2+ warns on bool returns — use `assert*` macros | Replace `InvariantTest.check() returns (bool)` with `invariant_check()` + `assert*` |
| Not pinning foundryup version | Releases are immutable now — should pin for CI determinismo | `foundryup --version v1.8.1` en CI config |
| Compilation con imports no resueltos | Foundry 1.7+ falla al compilar con imports rotos | Corre `forge build` frecuentemente para detectar imports rotos temprano |
| Coverage runs without fuzz seed | `forge coverage` sin `--fuzz-seed` = coverage no reproducible en CI | `forge coverage --fuzz-seed $SEED` (Foundry v1.8.0+) |
| Using `forge generate` | Removed in nightly 2026-08 (PR #16242) — use forge scripts instead | Migrate any `forge generate` usage to forge script for deterministic artifact generation |
| Testing UUPS without `expectDelegateCall` | Foundry 1.8.0+ provides `expectDelegateCall` for delegatecall verification (PR #16192) | Use `vm.expectDelegateCall(target, data)` before `_authorizeUpgrade` calls for robust UUPS tests |
| Parsing FFI string outputs | Foundry 1.8.0+ returns typed outputs from `ffi` (PR #16287) | Use typed return values directly instead of parsing strings |
