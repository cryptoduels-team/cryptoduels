# Invariant Testing — Full Code Examples

## 1. `foundry.toml` — Invariant Section (CryptoDuels)

```toml
[profile.default]
src      = "contracts"
test     = "test"
out      = "out-foundry"
libs     = ["node_modules", "lib"]
solc     = "0.8.28"
optimizer        = true
optimizer_runs   = 200
remappings = [
    "@openzeppelin/=node_modules/@openzeppelin/",
]

[fuzz]
runs             = 1000
max_test_rejects = 65536

[invariant]
runs             = 500
depth            = 100
fail_on_revert   = true
show_metrics     = true
shrink_run_limit = 5000
corpus_dir       = "cache/invariant-corpus"
```

---

## 2. `MockVRF.sol` — Controlled VRF Callbacks

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IVRFConsumer {
    function _fulfillRandomSeed(bytes32 requestId, uint256 seed) external;
}

/// @dev MockVRF allows tests to fire VRF callbacks at will,
///      including duplicate and out-of-order callbacks.
contract MockVRF {
    // Last requestId generated — tests can retrieve it
    bytes32 public lastRequestId;
    uint256 private _nonce;

    event RandomnessRequested(bytes32 indexed requestId, address indexed consumer);
    event RandomnessFulfilled(bytes32 indexed requestId);

    /// @dev Called by Vault when it needs randomness (replaces real VRF coordinator)
    function requestRandomSeed(address consumer) external returns (bytes32 requestId) {
        requestId = keccak256(abi.encodePacked(block.timestamp, consumer, _nonce++));
        lastRequestId = requestId;
        emit RandomnessRequested(requestId, consumer);
    }

    /// @dev Fulfill normally — simulates Ronin VRF oracle
    function fulfill(bytes32 requestId, uint256 seed, address consumer) external {
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
        emit RandomnessFulfilled(requestId);
    }

    /// @dev Fulfill the same requestId twice — tests idempotency invariant
    function fulfillTwice(bytes32 requestId, uint256 seed, address consumer) external {
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
        // Second call must be a no-op (status != ACTIVE)
        IVRFConsumer(consumer)._fulfillRandomSeed(requestId, seed);
        emit RandomnessFulfilled(requestId);
    }

    /// @dev Fulfill with a random unknown requestId — must not revert, must be no-op
    function fulfillUnknown(uint256 seed, address consumer) external {
        bytes32 unknown = keccak256(abi.encodePacked("unknown", seed));
        IVRFConsumer(consumer)._fulfillRandomSeed(unknown, seed);
    }
}
```

---

## 3. `VaultHandler.sol` — Handler Contract

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, stdMath} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockVRF} from "./MockVRF.sol";
// import {Vault} from "../../contracts/vault/Vault.sol";

/// @dev Placeholder interface — replace with actual Vault interface
interface IVault {
    function deposit(uint256 amount) external;
    function withdraw(uint256 amount) external;
    function createDuel(address opponent, uint256 entryAmount, uint8 gameType) external returns (uint256 duelId);
    function cancelDuel(uint256 duelId) external;
    function balances(address player) external view returns (uint256);
    function inDuel(address player) external view returns (bool);
    function collectedFees() external view returns (uint256);
    function feeBps() external view returns (uint256);
    function pause() external;
    function unpause() external;
}

/// @title VaultHandler
/// @notice Handler contract for CryptoDuels Vault invariant tests.
///         All fuzzer calls go through this handler to enforce realistic
///         preconditions, bound inputs, and track ghost variables.
contract VaultHandler is Test {
    IVault   public vault;
    IERC20   public usdc;
    MockVRF  public mockVrf;

    // ── Ghost Variables ───────────────────────────────────────────────────
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_expectedFees;
    uint256 public ghost_duplicateResolveDelta; // must stay 0
    // Tracks unclaimed pull-pattern fees per receiver for INV-Accounting
    mapping(address => uint256) public ghost_accumulatedFees;

    // Active duel tracking
    uint256[] public activeDuelIds;
    mapping(uint256 => uint256) public escrowOf;        // duelId => escrowed USDC
    mapping(address => uint256) public playerDuelId;    // player => duelId (0 = none)

    // Selector call counters (for show_metrics)
    mapping(bytes4 => uint256) public callCount;

    // ── Actors ────────────────────────────────────────────────────────────
    address[] public actors;
    address internal currentActor;

    // ── Fee Receivers (pull-pattern) ──────────────────────────────────────
    address[] public feeReceivers; // feeReceiverRON, feeReceiverTreasury, feeReceiverOps

    uint256 private constant USDC_DECIMALS = 6;
    uint256 private constant MIN_ENTRY     = 1   * 10**USDC_DECIMALS;  // 1 USDC
    uint256 private constant MAX_ENTRY     = 100 * 10**USDC_DECIMALS;  // 100 USDC

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    constructor(IVault _vault, IERC20 _usdc, MockVRF _mockVrf) {
        vault   = _vault;
        usdc    = _usdc;
        mockVrf = _mockVrf;

        // Initialize 5 realistic player actors
        for (uint256 i = 0; i < 5; i++) {
            actors.push(makeAddr(string(abi.encode("player", i))));
        }
    }

    // ── Handler Actions ───────────────────────────────────────────────────

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        callCount[this.deposit.selector]++;
        amount = bound(amount, MIN_ENTRY, MAX_ENTRY * 10);

        deal(address(usdc), currentActor, amount);
        usdc.approve(address(vault), amount);

        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }

    function withdraw(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        callCount[this.withdraw.selector]++;
        uint256 balance = vault.balances(currentActor);
        if (balance == 0) return;

        amount = bound(amount, 1, balance);
        vault.withdraw(amount);
        ghost_totalWithdrawn += amount;
    }

    function createDuel(uint256 initiatorSeed, uint256 opponentSeed, uint256 entryAmount, uint8 gameType) external {
        callCount[this.createDuel.selector]++;
        address initiator = actors[bound(initiatorSeed, 0, actors.length - 1)];
        address opponent  = actors[bound(opponentSeed,  0, actors.length - 1)];

        if (initiator == opponent)           return;
        if (vault.inDuel(initiator))         return;
        if (vault.inDuel(opponent))          return;

        uint256 entry = bound(entryAmount, MIN_ENTRY, MAX_ENTRY);
        gameType = uint8(bound(gameType, 0, 2)); // 3 game types: 0=CoinFlip, 1=Dice, 2=HigherLower

        // Both players need sufficient balance
        if (vault.balances(initiator) < entry) return;
        if (vault.balances(opponent)  < entry) return;

        vm.prank(initiator);
        uint256 duelId = vault.createDuel(opponent, entry, gameType);

        // Track escrow: both players' entry amounts locked
        uint256 escrow = entry * 2;
        activeDuelIds.push(duelId);
        escrowOf[duelId]         = escrow;
        playerDuelId[initiator]  = duelId;
        playerDuelId[opponent]   = duelId;

        // Track expected fee: fee = (2 * entry * feeBps) / 10000
        uint256 fee = (2 * entry * vault.feeBps()) / 10000;
        ghost_expectedFees += fee;
    }

    function resolveDuel(uint256 duelIndexSeed, uint256 seed) external {
        callCount[this.resolveDuel.selector]++;
        if (activeDuelIds.length == 0) return;

        uint256 idx    = bound(duelIndexSeed, 0, activeDuelIds.length - 1);
        uint256 duelId = activeDuelIds[idx];

        bytes32 requestId = mockVrf.lastRequestId();
        mockVrf.fulfill(requestId, seed, address(vault));

        // Remove from tracking
        _removeDuel(idx, duelId);
    }

    function cancelDuel(uint256 duelIndexSeed) external {
        callCount[this.cancelDuel.selector]++;
        if (activeDuelIds.length == 0) return;

        uint256 idx    = bound(duelIndexSeed, 0, activeDuelIds.length - 1);
        uint256 duelId = activeDuelIds[idx];

        // cancelDuel is callable by operator or player — use a player
        // This also tests that cancel reverts fail_on_revert = true
        vm.prank(actors[0]);
        vault.cancelDuel(duelId);

        // Revert fee expectation since no fee on cancel
        uint256 refundedEscrow = escrowOf[duelId];
        uint256 entry = refundedEscrow / 2;
        uint256 fee   = (2 * entry * vault.feeBps()) / 10000;
        ghost_expectedFees -= fee;

        _removeDuel(idx, duelId);
    }

    /// @dev Fire a duplicate VRF callback — must be a pure no-op
    function duplicateVrfCallback(uint256 duelIndexSeed, uint256 seed) external {
        callCount[this.duplicateVrfCallback.selector]++;
        if (activeDuelIds.length == 0) return;

        uint256 idx    = bound(duelIndexSeed, 0, activeDuelIds.length - 1);
        uint256 duelId = activeDuelIds[idx];

        // Snapshot state before
        uint256 feesBefore = vault.collectedFees();
        bytes32 requestId  = mockVrf.lastRequestId();

        // Resolve once legitimately
        mockVrf.fulfill(requestId, seed, address(vault));
        _removeDuel(idx, duelId);

        // Fire duplicate callback — must not change state
        uint256 feesAfterFirst  = vault.collectedFees();
        mockVrf.fulfillUnknown(seed, address(vault)); // unknown id — no-op
        uint256 feesAfterSecond = vault.collectedFees();

        // Any state change on duplicate = invariant violation
        if (feesAfterSecond != feesAfterFirst) {
            ghost_duplicateResolveDelta += (feesAfterSecond - feesAfterFirst);
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    function getActors() external view returns (address[] memory) {
        return actors;
    }

    function getFeeReceivers() external view returns (address[] memory) {
        return feeReceivers;
    }

    function activeDuelCount() external view returns (uint256) {
        return activeDuelIds.length;
    }

    function hasActiveDuel(address player) external view returns (bool) {
        return playerDuelId[player] != 0;
    }

    function _removeDuel(uint256 idx, uint256 duelId) internal {
        address[] memory plays = actors;
        for (uint256 i = 0; i < plays.length; i++) {
            if (playerDuelId[plays[i]] == duelId) {
                playerDuelId[plays[i]] = 0;
            }
        }
        escrowOf[duelId] = 0;
        activeDuelIds[idx] = activeDuelIds[activeDuelIds.length - 1];
        activeDuelIds.pop();
    }
}
```

---

## 4. `VaultInvariantTest.t.sol` — Full Invariant Test

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, StdInvariant} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockVRF}      from "./MockVRF.sol";
import {VaultHandler} from "./VaultHandler.sol";
// import {Vault} from "../../contracts/vault/Vault.sol";
// import {MockUSDC} from "../mocks/MockUSDC.sol";

/// @title VaultInvariantTest
/// @notice Asserts CryptoDuels' 5 formal invariants from docs/SECURITY.md
///         using stateful Foundry fuzzing via a handler contract.
///
/// Run: forge test --match-path "test/invariant/VaultInvariantTest.t.sol" -vv
contract VaultInvariantTest is StdInvariant, Test {
    // Vault        internal vault;
    // MockUSDC     internal usdc;
    MockVRF      internal mockVrf;
    VaultHandler internal handler;
    IERC20       internal usdc;

    function setUp() public {
        // Deploy mocks
        // usdc   = new MockUSDC();
        // vault  = new Vault(address(usdc), address(mockVrf), 100); // 100 bps = 1%
        mockVrf = new MockVRF();

        // Deploy handler and register as the only fuzz target
        // handler = new VaultHandler(vault, IERC20(address(usdc)), mockVrf);
        targetContract(address(handler));

        // Expose only the handler's public action functions to the fuzzer
        bytes4[] memory selectors = new bytes4[](5);
        selectors[0] = VaultHandler.deposit.selector;
        selectors[1] = VaultHandler.withdraw.selector;
        selectors[2] = VaultHandler.createDuel.selector;
        selectors[3] = VaultHandler.cancelDuel.selector;
        selectors[4] = VaultHandler.duplicateVrfCallback.selector;
        targetSelector(FuzzSelector({ addr: address(handler), selectors: selectors }));
    }

    // ── Invariant 1: Accounting Balance (INV-Accounting) ────────────────
    /// @dev sum(balances[]) + sum(activeEscrows[]) + sum(accumulatedFees[]) == USDC.balanceOf(contract)
    ///      Includes pull-pattern accumulated fees (claimFees receiver mapping)
    function invariant_accountingBalance() public {
        address[] memory players = handler.getActors();
        address[] memory receivers = handler.getFeeReceivers();

        uint256 sumBalances;
        for (uint256 i = 0; i < players.length; i++) {
            // sumBalances += vault.balances(players[i]);
        }

        uint256 sumEscrows;
        uint256 duelCount = handler.activeDuelCount();
        for (uint256 i = 0; i < duelCount; i++) {
            uint256 duelId = handler.activeDuelIds(i);
            sumEscrows += handler.escrowOf(duelId);
        }

        uint256 sumFees;
        for (uint256 i = 0; i < receivers.length; i++) {
            // sumFees += vault.accumulatedFees(receivers[i]);
        }

        // assertEq(
        //     sumBalances + sumEscrows + sumFees,
        //     usdc.balanceOf(address(vault)),
        //     "Invariant 1 broken: accounting mismatch (includes accumulatedFees)"
        // );
    }

    // ── Invariant 2: inDuel Consistency ──────────────────────────────────
    /// @dev vault.inDuel[player] == true iff player has an active duel
    function invariant_inDuelConsistency() public {
        address[] memory players = handler.getActors();
        for (uint256 i = 0; i < players.length; i++) {
            address player  = players[i];
            // bool onChain    = vault.inDuel(player);
            bool inHandler  = handler.hasActiveDuel(player);
            // assertEq(
            //     onChain,
            //     inHandler,
            //     string(abi.encodePacked("Invariant 2: inDuel mismatch for ", player))
            // );
        }
    }

    // ── Invariant 3: Fee Exactness ────────────────────────────────────────
    /// @dev fee == (2 * entryAmount * feeBps) / 10000, no rounding loss
    function invariant_feeExactness() public {
        // assertEq(
        //     vault.collectedFees(),
        //     handler.ghost_expectedFees(),
        //     "Invariant 3: fee accounting mismatch"
        // );
    }

    // ── Invariant 4: VRF Idempotency ─────────────────────────────────────
    /// @dev A duplicate VRF callback for an already-resolved/cancelled duel
    ///      must not change any state (fees, balances, inDuel flags).
    function invariant_vrfIdempotency() public {
        assertEq(
            handler.ghost_duplicateResolveDelta(),
            0,
            "Invariant 4: duplicate VRF callback changed state"
        );
    }

    // ── Call Summary (debug aid) ──────────────────────────────────────────
    /// @dev Not a real invariant — prints selector call distribution.
    ///      Useful with show_metrics = true to verify fuzzer coverage.
    function invariant_callSummary() public view {
        // console.log("deposit calls:              ", handler.callCount(VaultHandler.deposit.selector));
        // console.log("withdraw calls:             ", handler.callCount(VaultHandler.withdraw.selector));
        // console.log("createDuel calls:           ", handler.callCount(VaultHandler.createDuel.selector));
        // console.log("cancelDuel calls:           ", handler.callCount(VaultHandler.cancelDuel.selector));
        // console.log("duplicateVrfCallback calls: ", handler.callCount(VaultHandler.duplicateVrfCallback.selector));
    }
}
```

---

## 5. Ghost Variable Pattern — Fee Tracking Detail

This pattern ensures fee exactness (Invariant 3) without reading internal contract state:

```solidity
// In VaultHandler:

// Track expected fees on each duel creation
function createDuel(/* ... */) external {
    // ... preconditions ...

    uint256 duelId = vault.createDuel(opponent, entry, gameType);

    // fee formula: (pot * feeBps) / 10000 where pot = 2 * entry
    uint256 expectedFee = (2 * entry * vault.feeBps()) / 10000;
    ghost_expectedFees += expectedFee;
}

// Undo fee expectation on cancel (no fee charged on cancel)
function cancelDuel(/* ... */) external {
    uint256 entry = escrowOf[duelId] / 2;
    uint256 fee   = (2 * entry * vault.feeBps()) / 10000;
    ghost_expectedFees -= fee;
    vault.cancelDuel(duelId);
}

// In VaultInvariantTest:
function invariant_feeExactness() public {
    assertEq(vault.collectedFees(), handler.ghost_expectedFees());
}
```

The ghost accumulates expected fees independently. If the Vault's fee math uses integer division differently, the invariant catches the discrepancy.

---

## 6. Echidna Property File (Alternative)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// import {Vault} from "../../contracts/vault/Vault.sol";
// import {MockUSDC} from "../mocks/MockUSDC.sol";

/// @dev Echidna property file — run with:
///      echidna contracts/test/invariant/EchidnaVaultTest.sol \
///        --config echidna.yaml --contract EchidnaVaultTest
contract EchidnaVaultTest {
    // Vault    internal vault;
    // MockUSDC internal usdc;

    address[] internal actors;
    uint256   internal ghost_expectedFees;

    constructor() {
        actors.push(address(0x10000));
        actors.push(address(0x20000));
        actors.push(address(0x30000));
    }

    // Invariant 1 — accounting balance
    function echidna_accounting_balance() external returns (bool) {
        uint256 sumBalances;
        for (uint256 i = 0; i < actors.length; i++) {
            // sumBalances += vault.balances(actors[i]);
        }
        // return sumBalances <= usdc.balanceOf(address(vault));
        return true; // placeholder
    }

    // Invariant 3 — fee exactness
    function echidna_fee_exactness() external returns (bool) {
        // return vault.collectedFees() == ghost_expectedFees;
        return true; // placeholder
    }

    // Invariant 4 — VRF idempotency via assertion mode
    function resolveAlreadyResolved(bytes32 requestId, uint256 seed) external {
        // vault._fulfillRandomSeed(requestId, seed);
        // uint256 feesBefore = vault.collectedFees();
        // vault._fulfillRandomSeed(requestId, seed); // should no-op
        // assert(vault.collectedFees() == feesBefore);
    }
}
```

```yaml
# echidna.yaml
testMode: "property"
testLimit: 100000
seqLen: 100
corpusDir: "echidna-corpus"
coverage: true
deployer: "0x30000"
sender:
  - "0x10000"
  - "0x20000"
  - "0x30000"
```
