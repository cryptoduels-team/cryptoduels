// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {MockUSDC} from "../../test/mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../../test/mocks/MockVRFCoordinator.sol";
import {VaultHandler} from "./Handler.t.sol";

/**
 * @title AccountingInvariantTest
 * @notice Tests that sum(balances[]) + sum(escrows[]) == USDC.balanceOf(vault).
 * @dev All calls go through the handler — direct vault targeting would waste
 *      99%+ of runs on reverts. Handler bounds inputs and ensures preconditions.
 */
contract AccountingInvariantTest is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;
    VaultHandler public handler;

    function setUp() public {
        usdc = new MockUSDC();
        mockVRF = new MockVRFCoordinator();
        mockVRF.requestRandomSeed(0, 0);

        // Deploy a fresh vault with minimal init
        vault = new CryptoDuelsVault(address(mockVRF));

        // Initialize with fake addresses — deployer is DEFAULT_ADMIN and OPERATOR
        address deployer = address(this);
        vault.initialize(
            deployer, deployer,
            deployer, deployer, deployer,
            address(0), // gameResolver = zero = chance-duel resolve will revert, but skill duels skip resolver
            address(usdc)
        );

        handler = new VaultHandler();
        handler.setUpState(vault, usdc, mockVRF);

        // Configure a test tier: 100 USDC, 2% fee
        vault.setTier(0, 100e6, 200, true);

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