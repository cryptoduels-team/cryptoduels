// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVaultAdmin} from "../../contracts/CryptoDuelsVaultAdmin.sol";
import {VaultInvariantBase} from "./VaultInvariantBase.t.sol";
import {VaultHandler} from "./Handler.t.sol";

/**
 * @title VRFIdempotencyTest
 * @notice Tests that duplicate VRF callbacks don't change state.
 * @dev After a duel is resolved, firing the same VRF request again must
 *      have zero net impact on balances, escrows, or inDuel flags.
 *      The fund-safety guarantee comes from the VAULT's duel.status != ACTIVE
 *      check in _requestVRF — not from MockVRF's requestConsumers dedupe,
 *      which is test-harness behavior only.
 */
contract VRFIdempotencyTest is VaultInvariantBase {
    address public player1;
    address public player2;
    uint256 public constant ENTRY_AMOUNT = 100e6;

    function setUp() public {
        _deployVaultCore();
        player1 = makeAddr("player1");
        player2 = makeAddr("player2");

        targetContract(address(handler));
    }

    /**
     * @notice Invariant: accounting is preserved after any VRF callback.
     * @dev VRF fulfillment must not corrupt the fund-safety invariant.
     *      Because duplicate callbacks are blocked by _alreadyFulfilled[reqHash]
     *      (MockVRF) AND duel.status != ACTIVE (vault), no double-payout
     *      can occur — sum(balances) + totalEscrow + sum(fees) == usdc.balanceOf(vault).
     *      If the invariant held before the handler call, it must hold after.
     */
    function invariant_vrfIdempotency() public view {
        // Sum all player balances from handler's actor set.
        address[] memory actors = handler.getActors();
        uint256 internalFunds;
        for (uint256 i = 0; i < actors.length; i++) {
            internalFunds += vault.balances(actors[i]);
        }

        // Add total escrow and accumulated fees read from the actual receiver set.
        internalFunds += vault.totalEscrow();

        // Sum accumulatedFees across the deduplicated fee receivers read from state.
        address[] memory receiversRaw = new address[](3);
        receiversRaw[0] = vault.feeReceiverRON();
        receiversRaw[1] = vault.feeReceiverTreasury();
        receiversRaw[2] = vault.feeReceiverOps();
        address[3] memory uniqueReceivers;
        uint8 uniqueCount;
        for (uint256 i = 0; i < receiversRaw.length; i++) {
            bool seen = false;
            for (uint8 j = 0; j < uniqueCount; j++) {
                if (receiversRaw[i] == uniqueReceivers[j]) {
                    seen = true;
                    break;
                }
            }
            if (!seen) uniqueReceivers[uniqueCount++] = receiversRaw[i];
        }
        for (uint8 i = 0; i < uniqueCount; i++) {
            internalFunds += vault.accumulatedFees(uniqueReceivers[i]);
        }

        // Must equal USDC balance held by vault (external funds)
        uint256 externalFunds = usdc.balanceOf(address(vault));
        require(internalFunds == externalFunds, "INV4a: accounting mismatch after VRF callback");
    }

    function invariant_vrfResolvesToResolved() public view {
        uint256 totalDuels = vault.duelCounter();
        for (uint256 i = 1; i <= totalDuels; i++) {
            (,,,,, CryptoDuelsVaultAdmin.DuelStatus status,, bytes32 vrfRequestHash,,,,) = vault.duels(i);
            if (vrfRequestHash != bytes32(0)) {
                bool isResolved = status == CryptoDuelsVaultAdmin.DuelStatus.RESOLVED
                    || status == CryptoDuelsVaultAdmin.DuelStatus.CANCELLED;
                require(isResolved, "INV4b: duel has VRF request but is not resolved/cancelled");
            }
        }
    }
}
