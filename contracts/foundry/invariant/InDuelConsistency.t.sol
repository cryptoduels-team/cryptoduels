// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {MockUSDC} from "../../test/mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../../test/mocks/MockVRFCoordinator.sol";
import {VaultHandler} from "./Handler.t.sol";

/**
 * @title InDuelConsistencyTest
 * @notice Tests that inDuel[player] == true iff player has an ACTIVE duel.
 * @dev Tracks active duel IDs per player in the handler ghost state.
 */
contract InDuelConsistencyTest is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;
    VaultHandler public handler;

    // Per-player active duel tracking (ghost state)
    mapping(address => uint256) public playerActiveDuelCount;
    mapping(address => uint256[]) public playerActiveDuels;

    function setUp() public {
        usdc = new MockUSDC();
        mockVRF = new MockVRFCoordinator();

        vault = new CryptoDuelsVault(address(mockVRF));

        address deployer = address(this);
        vault.initialize(
            deployer, deployer,
            deployer, deployer, deployer,
            address(0),
            address(usdc)
        );

        handler = new VaultHandler();
        handler.setUpState(vault, usdc, mockVRF);

        vault.setTier(0, 100e6, 200, true);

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
                CryptoDuelsVault.Duel memory duel = vault.duels(d);
                if (duel.status == CryptoDuelsVault.DuelStatus.ACTIVE) {
                    if (duel.player1 == player || duel.player2 == player) {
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