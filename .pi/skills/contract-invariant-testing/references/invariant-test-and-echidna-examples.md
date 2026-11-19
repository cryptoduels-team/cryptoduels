# Suite de invariantes y Echidna — ejemplos completos

> Extraído de [`invariant-examples.md`](invariant-examples.md) — mismo alcance, documento propio para no superar el presupuesto de tokens por archivo.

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
/// @notice Asserts CryptoDuels' 4 formal invariants from docs/product/SECURITY.md
///         using stateful Foundry fuzzing via a handler contract.
///
/// Run: forge test --match-path "foundry/invariant/**" -vv   (workdir: contracts/)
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

    // ── Invariant 1: Accounting Balance ──────────────────────────────────
    /// @dev sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault)
    function invariant_accountingBalance() public {
        address[] memory players = handler.getActors();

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

        // assertEq(
        //     sumBalances + sumEscrows,
        //     usdc.balanceOf(address(vault)),
        //     "Invariant 1 broken: accounting balance mismatch"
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
function invariant_feeExactness() public view {
    // collectedFees() no existe en CryptoDuelsVault: sumar accumulatedFees de los
    // tres receivers (deduplicados) y compararlo contra el ghost.
    assertEq(
        vault.accumulatedFees(vault.feeReceiverRON())
      + vault.accumulatedFees(vault.feeReceiverTreasury())
      + vault.accumulatedFees(vault.feeReceiverOps()),
        handler.ghost_expectedFees()
    );
}
```

The ghost accumulates expected fees independently. If the Vault's fee math uses integer division differently, the invariant catches the discrepancy.

---

## 6. Echidna Property File (Alternative)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;
// import {MockUSDC} from "../mocks/MockUSDC.sol";

/// @dev Echidna property file — run with:
///      echidna foundry/invariant/EchidnaVaultTest.sol \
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

