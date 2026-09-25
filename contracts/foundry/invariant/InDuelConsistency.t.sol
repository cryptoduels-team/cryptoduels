// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {CryptoDuelsVaultSkill} from "../../contracts/CryptoDuelsVaultSkill.sol";
import {CryptoDuelsVaultAdmin} from "../../contracts/CryptoDuelsVaultAdmin.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../mocks/MockVRFCoordinator.sol";
import {MockGameResolver} from "../mocks/MockGameResolver.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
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

        MockGameResolver mockResolver = new MockGameResolver();

        address deployer = address(this);
        CryptoDuelsVault impl = new CryptoDuelsVault(address(mockVRF));
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(impl),
            abi.encodeCall(CryptoDuelsVaultSkill.initialize, (
                deployer, deployer,
                deployer, deployer, deployer,
                address(mockResolver),
                address(usdc)
            ))
        );
        vault = CryptoDuelsVault(payable(address(proxy)));

        handler = new VaultHandler();
        handler.setUpState(vault, usdc, mockVRF);

        vault.setTier(1, 100e6, 200, true);

        // Grant OPERATOR_ROLE to handler so createDuel can be called through it
        vault.grantRole(vault.OPERATOR_ROLE(), address(handler));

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
                (address player1, address player2, , , , CryptoDuelsVaultAdmin.DuelStatus status, , , , ) = vault.duels(d);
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
