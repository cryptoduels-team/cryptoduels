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
 * @title VRFIdempotencyTest
 * @notice Tests that duplicate VRF callbacks don't change state.
 * @dev After a duel is resolved, firing the same VRF request again must
 *      have zero net impact on balances, escrows, or inDuel flags.
 *      The handler tracks duplicate callback attempts and the vault checks
 *      duel.status != ACTIVE to reject late/duplicate callbacks.
 */
contract VRFIdempotencyTest is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;
    VaultHandler public handler;

    address public deployer;
    address public player1;
    address public player2;
    uint256 public constant ENTRY_AMOUNT = 100e6;

    function setUp() public {
        deployer = address(this);
        player1 = makeAddr("player1");
        player2 = makeAddr("player2");

        usdc = new MockUSDC();
        mockVRF = new MockVRFCoordinator();

        MockGameResolver mockResolver = new MockGameResolver();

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

        // Add total escrow and accumulated fees (all fee receivers set to deployer in setUp)
        internalFunds += vault.totalEscrow();
        internalFunds += vault.accumulatedFees(deployer);

        // Must equal USDC balance held by vault (external funds)
        uint256 externalFunds = usdc.balanceOf(address(vault));
        require(internalFunds == externalFunds, "INV4a: accounting mismatch after VRF callback");
    }

    function invariant_vrfResolvesToResolved() public view {
        uint256 totalDuels = vault.duelCounter();
        for (uint256 i = 1; i <= totalDuels; i++) {
            (, , , , , CryptoDuelsVaultAdmin.DuelStatus status, , bytes32 vrfRequestHash, , ) = vault.duels(i);
            if (vrfRequestHash != bytes32(0)) {
                bool isResolved = status == CryptoDuelsVaultAdmin.DuelStatus.RESOLVED ||
                                  status == CryptoDuelsVaultAdmin.DuelStatus.CANCELLED;
                require(isResolved, "INV4b: duel has VRF request but is not resolved/cancelled");
            }
        }
    }
}
