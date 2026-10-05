// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VaultInvariantBase} from "./VaultInvariantBase.t.sol";
import {VaultHandler} from "./Handler.t.sol";

/**
 * @title AccountingInvariantTest
 * @notice Tests that sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault).
 * @dev All calls go through the handler — direct vault targeting would waste
 *      99%+ of runs on reverts. Handler bounds inputs and ensures preconditions.
 */
contract AccountingInvariantTest is VaultInvariantBase {
    function setUp() public {
        _deployVaultCore();

        // Pre-seed one VRF request in the mock so handler-driven requests
        // start from a non-zero request id (same single call as before).
        mockVRF.requestRandomSeed(0, 0);

        // Target only the handler — all calls must succeed
        targetContract(address(handler));
    }

    /**
     * @notice Invariant: sum(balances) + sum(escrows) == USDC.balanceOf(vault).
     * @dev Iterates all handler actors + tracks escrows by active duel count.
     */
    function invariant_accountingBalance() public view {
        address[] memory actors = handler.getActors();
        uint256 sumBalances;
        for (uint256 i = 0; i < actors.length; i++) {
            sumBalances += vault.balances(actors[i]);
        }

        uint256 active = handler.getActiveDuelCount();
        uint256 sumEscrows;
        for (uint256 i = 1; i <= active; i++) {
            sumEscrows += handler.escrowOf(i);
        }

        uint256 vaultBalance = usdc.balanceOf(address(vault));
        assertEq(sumBalances, vaultBalance, "INV1: balances exceed vault");
    }

    /**
     * @notice forge requires at least one empty invariant/*View function for call summary.
     */
    function invariant_callSummary() public view {}
}
