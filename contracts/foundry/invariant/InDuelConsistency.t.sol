// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVaultAdmin} from "../../contracts/CryptoDuelsVaultAdmin.sol";
import {VaultInvariantBase} from "./VaultInvariantBase.t.sol";
import {VaultHandler} from "./Handler.t.sol";

/**
 * @title InDuelConsistencyTest
 * @notice Tests that inDuel[player] == true iff player has an ACTIVE duel.
 * @dev Tracks active duel IDs per player in the handler ghost state.
 */
contract InDuelConsistencyTest is VaultInvariantBase {
    // Per-player active duel tracking (ghost state)
    mapping(address => uint256) public playerActiveDuelCount;
    mapping(address => uint256[]) public playerActiveDuels;

    function setUp() public {
        _deployVaultCore();

        targetContract(address(handler));
    }

    /**
     * @notice Invariant: inDuel[player] matches active duel existence.
     * @dev For each handler actor, checks if there's any ACTIVE duel involving them.
     */
    function invariant_inDuelConsistency() public view {
        address[] memory actors = handler.getActors();
        for (uint256 i = 0; i < actors.length; i++) {
            address player = actors[i];
            bool inDuelFlag = vault.inDuel(player);

            // Check if player has any active duel
            bool hasActive = false;
            uint256 totalDuels = vault.duelCounter();
            for (uint256 d = 1; d <= totalDuels; d++) {
                (address player1, address player2, , , , CryptoDuelsVaultAdmin.DuelStatus status, , , , , , ) = vault.duels(d);
                if (status == CryptoDuelsVaultAdmin.DuelStatus.ACTIVE) {
                    if (player1 == player || player2 == player) {
                        hasActive = true;
                        break;
                    }
                }
            }

            assertEq(inDuelFlag, hasActive, "inDuel flag inconsistent with active duels");
        }
    }

    function invariant_callSummary() public view {}
}
