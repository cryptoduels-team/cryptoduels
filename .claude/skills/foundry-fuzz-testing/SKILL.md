---
name: foundry-fuzz-testing
description: >-
  Fuzz and invariant testing for CryptoDuels contracts using Foundry forge.
  Covers: fuzz test patterns, invariant definitions, cheatcodes (vm.prank,
  vm.deal, vm.expectRevert), Hardhat 3 integration, VRF mock for testing.
triggers:
  - fuzz
  - invariant test
  - forge test
  - foundry test
  - property testing
  - fuzzing solidity
verified: 2026-03-26
---

# Foundry Fuzz & Invariant Testing

## When to Run

| Phase | Command | Fuzz Runs | Purpose |
|-------|---------|-----------|---------|
| During development | `forge test` | 256 (default) | Fast feedback on every save |
| Before PR | `forge test --fuzz-runs 10000` | 10,000 | Deep fuzz to catch edge cases |
| Before deploy | `forge test --fuzz-runs 100000` | 100,000 | Exhaustive pre-production sweep |
| CI daily | `forge test --fuzz-seed $DAILY_SEED --fuzz-runs 50000` | 50,000 | Reproducible daily regression |

Configure in `foundry.toml`:

```toml
[fuzz]
runs = 10000
seed = "0x1"              # Pin seed for reproducibility in CI

[invariant]
runs = 256                # Number of call sequences
depth = 50                # Calls per sequence (default 15 is too shallow)
fail_on_revert = false    # true catches unexpected reverts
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

### bound() vs vm.assume()

| Technique | Behavior | Use When |
|-----------|----------|----------|
| `bound(x, min, max)` | Wraps x into [min, max] range | Constraining numeric ranges (preferred) |
| `vm.assume(condition)` | Discards input if false, retries | Filtering non-numeric conditions |

**Anti-pattern**: `vm.assume()` that filters >90% of inputs wastes fuzzer budget. Always prefer `bound()` for numeric ranges.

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

Direct invariant tests call random contract functions — but real users follow logical sequences (deposit before duel, etc.). A Handler wraps your contract to enforce realistic call ordering and track ghost state.

```solidity
contract VaultHandler is Test {
    Vault public vault;
    MockUSDC public usdc;

    // Ghost variables track state the invariant checker needs
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_totalEscrowed;
    mapping(address => bool) public ghost_hasDeposit;

    // Actor management
    address[] public actors;
    address internal currentActor;

    modifier useActor(uint256 actorSeed) {
        currentActor = actors[bound(actorSeed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    constructor(Vault _vault, MockUSDC _usdc) {
        vault = _vault;
        usdc = _usdc;
        for (uint256 i = 0; i < 10; i++) {
            actors.push(makeAddr(string(abi.encode("actor", i))));
        }
    }

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        amount = bound(amount, 1e6, 10_000e6); // 1 to 10k USDC

        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);
        vault.deposit(amount);

        ghost_totalDeposited += amount;
        ghost_hasDeposit[currentActor] = true;
    }

    function withdraw(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        uint256 balance = vault.balances(currentActor);
        if (balance == 0) return; // skip if nothing to withdraw

        amount = bound(amount, 1, balance);
        vault.withdraw(amount);

        ghost_totalWithdrawn += amount;
    }
}

contract AccountingInvariantTest is Test {
    Vault vault;
    MockUSDC usdc;
    VaultHandler handler;

    function setUp() public {
        usdc = new MockUSDC();
        vault = new Vault(address(usdc));
        handler = new VaultHandler(vault, usdc);

        // CRITICAL: only target the handler, not the vault directly
        targetContract(address(handler));
    }

    /// Accounting invariant: vault USDC balance == tracked deposits - withdrawals
    function invariant_accountingBalances() public view {
        assertEq(
            usdc.balanceOf(address(vault)),
            handler.ghost_totalDeposited() - handler.ghost_totalWithdrawn(),
            "Vault balance must equal deposits minus withdrawals"
        );
    }

    /// No tokens created from thin air
    function invariant_noFreeTokens() public view {
        assertGe(
            handler.ghost_totalDeposited(),
            handler.ghost_totalWithdrawn(),
            "Cannot withdraw more than deposited"
        );
    }

    /// Call summary for debugging (printed on failure)
    function invariant_callSummary() public view {}
}
```

### Ghost Variables

Ghost variables are state tracked in the Handler that mirrors what the contract should have. They let you assert invariants that the contract itself does not expose.

| Ghost Variable | Tracks |
|---------------|--------|
| `ghost_totalDeposited` | Sum of all deposits ever made |
| `ghost_totalWithdrawn` | Sum of all withdrawals ever made |
| `ghost_totalEscrowed` | Sum currently locked in active duels |
| `ghost_activeDuelCount` | Number of duels in ACTIVE status |
| `ghost_resolvedFees` | Sum of fees collected from resolved duels |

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

## Hardhat 3 Integration

Hardhat 3 supports Solidity tests natively — same format as Foundry. No plugin needed.

### Setup

HH3 detects `.t.sol` files automatically. It uses `forge-std` for the test base and cheatcodes.

```bash
# Run all Solidity tests (detects .t.sol automatically)
npx hardhat test

# Run alongside TypeScript integration tests
npx hardhat test test/invariants/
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
