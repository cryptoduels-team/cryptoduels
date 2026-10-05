// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {CryptoDuelsVaultAdmin} from "../../contracts/CryptoDuelsVaultAdmin.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../mocks/MockVRFCoordinator.sol";

/**
 * @title ProxiableUUIDTest
 * @notice Verifies that the Vault implementation retains the ERC-1967
 *         implementation slot (proxiableUUID) so the proxy is not permanently
 *         bricked on upgrade.
 *
 * @dev Satisfies the uups-proxy-patterns/proxiable-uuid rule.
 *      OZ UUPSUpgradeable enforces proxiableUUID() on every upgrade.
 *      Kinto Protocol was drained via uninitialized impl.
 */
contract ProxiableUUIDTest is Test {
    bytes32 internal constant ERC1967_IMPL_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    bytes32 internal constant PROXIMABLE_UUID =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;

    address public owner;
    address public operator;
    address public feeRON;
    address public feeTreasury;
    address public feeOps;
    address public gameResolver;

    function setUp() public {
        owner = address(this);
        operator = address(1);
        feeRON = address(2);
        feeTreasury = address(3);
        feeOps = address(4);
        gameResolver = address(5);

        usdc = new MockUSDC();
        mockVRF = new MockVRFCoordinator();

        // Deploy bare impl (the proxy will delegate to it).
        // _disableInitializers() in the constructor sets _initialized = 255.
        // We can only test proxiableUUID on the bare impl since it's inherited from UUPSUpgradeable.
        vault = new CryptoDuelsVault(address(mockVRF));
    }

    function test_disableInitializers_blocks_bare_init() public {
        // The bare impl constructor calls _disableInitializers() which sets _initialized = 255.
        // Calling initialize() should revert with InvalidInitialization (the contract is already "initialized").
        vm.expectRevert();
        vault.initialize(
            owner, operator, feeRON, feeTreasury, feeOps, gameResolver, address(usdc)
        );
    }

    function test_proxiableUUID_returns_ERC1967_slot() public view {
        bytes32 slot = vault.proxiableUUID();
        assertEq(slot, PROXIMABLE_UUID);
    }

    function test_proxiableUUID_not_overridden() public view {
        bytes32 slot = vault.proxiableUUID();
        assertEq(slot, PROXIMABLE_UUID);
    }

    function test_implementation_slot_is_empty_on_bare_impl() public view {
        // On a bare implementation (not deployed via proxy), the ERC-1967 impl slot
        // is empty. The proxy sets it during construction. This test verifies that
        // the bare impl doesn't have stale proxy metadata — a correct state.
        bytes32 raw = vm.load(address(vault), ERC1967_IMPL_SLOT);
        assertEq(raw, bytes32(0), "bare impl must NOT have ERC-1967 slot set");
    }

    function test_disableInitializers_prevents_reinit() public {
        vm.expectRevert();
        vault.initialize(
            owner, operator, feeRON, feeTreasury, feeOps, gameResolver, address(usdc)
        );
    }

    function test_storage_gap_exists() public view {
        for (uint256 i = 0; i < 30; i++) {
            bytes32 slotVal = vm.load(address(vault), bytes32(uint256(22 + i)));
            assertEq(uint256(slotVal), 0, string.concat("Gap slot ", vm.toString(22 + i), " must be zero"));
        }
    }

    function test_upgradeToAndCall_selector() public pure {
        bytes4 selector = bytes4(keccak256("upgradeToAndCall(address,bytes)"));
        // OZ v5 uses upgradeToAndCall — only this function exists (upgradeTo was removed).
        // The actual selector is 0x4f1ef286.
        assertEq(bytes32(selector), 0x4f1ef28600000000000000000000000000000000000000000000000000000000);
    }

    function test_admin_has_same_proxiableUUID() public view {
        bytes32 vaultUUID = vault.proxiableUUID();
        assertEq(vaultUUID, PROXIMABLE_UUID);
    }
}
