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
 * @title FeeExactnessTest
 * @notice Tests that fee == (2 * entryAmount * feeBps) / 10000 for every resolved duel.
 * @dev Ghost variable in handler tracks expected cumulative fees from all resolved duels.
 *      Compares against accumulatedFees read from the vault.
 */
contract FeeExactnessTest is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;
    VaultHandler public handler;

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
     * @notice Invariant: accumulatedFees[receiver] == sum of all fees from resolved duels.
     * @dev Ghost in handler tracks expected fees per resolved duel.
     *      Fee formula: fee = (2 * entryAmount * feeBps) / 10_000
     */
    function invariant_feeExactness() public view {
        // Ghost tracks expected fees from each resolved duel.
        // The handler's ghost_expectedFees should equal the sum of accumulatedFees.
        uint256 totalAccumulated = 0;
        address deployer = address(this);
        totalAccumulated += vault.accumulatedFees(deployer);

        // Ghost variable tracks the expected total
        assertEq(totalAccumulated, handler.ghost_expectedFees(),
            "INV3: accumulated fees mismatch with expected");
    }

    /**
     * @notice Fee budget invariant — accumulated fees across all receivers can never
     *         exceed the sum of fees computed from resolved duels.  Claiming fees
     *         zeroes a receiver's balance, so actual ≤ expected.
     */
    function invariant_feeNoOverflow() public view {
        uint256 totalDuels = vault.duelCounter();
        uint256 expectedFees;
        for (uint256 duelId = 1; duelId <= totalDuels; duelId++) {
            (, , uint256 amount, , uint8 tier, CryptoDuelsVaultAdmin.DuelStatus status, , , , ) = vault.duels(duelId);
            if (status == CryptoDuelsVaultAdmin.DuelStatus.RESOLVED) {
                (, uint16 feeBps, ) = vault.tiers(tier);
                expectedFees += (amount * 2 * feeBps) / 10_000;
            }
        }

        uint256 actualFees = vault.accumulatedFees(vault.feeReceiverRON())
            + vault.accumulatedFees(vault.feeReceiverTreasury())
            + vault.accumulatedFees(vault.feeReceiverOps());

        assertLe(actualFees, expectedFees, "INV3a: accumulated fees exceeded expected");
    }

    function invariant_callSummary() public view {}
}
