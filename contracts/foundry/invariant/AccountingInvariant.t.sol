// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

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
     * @notice Invariant: sum(balances) + totalEscrow == USDC.balanceOf(vault).
     * @dev The escrow term is not decoration. Queue entries hold a stake that is
     *      spent on neither a duel nor a player balance, and this assertion used to
     *      compute sumEscrows and then ignore it — so a stake could be orphaned or
     *      double-charged while the invariant stayed green. That is exactly how the
     *      queue bug survived: nothing asserted the escrow at all.
     */
    function invariant_accountingBalance() public view {
        address[] memory actors = handler.getActors();
        uint256 sumBalances;
        for (uint256 i = 0; i < actors.length; i++) {
            sumBalances += vault.balances(actors[i]);
        }

        uint256 vaultBalance = usdc.balanceOf(address(vault));
        assertEq(
            sumBalances + vault.totalEscrow(),
            vaultBalance,
            "INV1: balances + escrow must equal the vault's USDC"
        );
    }

    /**
     * @notice forge requires at least one empty invariant/*View function for call summary.
     */
    function invariant_callSummary() public view {}
}
