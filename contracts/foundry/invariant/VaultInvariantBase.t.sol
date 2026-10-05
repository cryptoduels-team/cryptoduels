// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {CryptoDuelsVaultSkill} from "../../contracts/CryptoDuelsVaultSkill.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../mocks/MockVRFCoordinator.sol";
import {MockGameResolver} from "../mocks/MockGameResolver.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {VaultHandler} from "./Handler.t.sol";

/**
 * @title VaultInvariantBase
 * @notice Shared harness for the vault invariant suites. Deploys the vault
 *         behind an ERC1967 proxy (UUPS) with every admin role granted to the
 *         test contract, wires the VaultHandler with the real vault/USDC/VRF
 *         mock, and configures the standard test tier (100 USDC entry, 2% fee).
 * @dev Each invariant suite inherits, calls {_deployVaultCore} from its setUp,
 *      then adds its own scenario state (players, attackers, pre-seeded VRF
 *      requests) and selects its invariant targets. Keeping the deployment in
 *      one place means an initialize() signature change is fixed here, not in
 *      five copies.
 */
abstract contract VaultInvariantBase is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;
    VaultHandler public handler;
    address public deployer;

    function _deployVaultCore() internal {
        deployer = address(this);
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

        // Configure a test tier: 100 USDC entry, 2% fee
        vault.setTier(1, 100e6, 200, true);

        // Grant OPERATOR_ROLE to handler so createDuel can be called through it
        vault.grantRole(vault.OPERATOR_ROLE(), address(handler));
    }
}
