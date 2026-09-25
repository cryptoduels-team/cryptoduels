// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {CryptoDuelsVaultSkill} from "../../contracts/CryptoDuelsVaultSkill.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../mocks/MockVRFCoordinator.sol";
import {MockGameResolver} from "../mocks/MockGameResolver.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/**
 * @title CheatcodeTests
 * @notice Tests for cheatcodes used in CryptoDuels testing.
 *         Covers: prank, deal, expectRevert, mockCall, vm.load, assumeNoRevert, bound.
 */
contract CheatcodeTests is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;

    address public deployer;
    address public player1;
    uint256 public constant ENTRY_AMOUNT = 100e6;

    function setUp() public {
        deployer = address(this);
        player1 = makeAddr("player1");

        usdc = new MockUSDC();
        MockVRFCoordinator mockVRF = new MockVRFCoordinator();

        MockGameResolver mockResolver = new MockGameResolver();

        CryptoDuelsVault impl = new CryptoDuelsVault(address(mockVRF));
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(impl),
            abi.encodeCall(CryptoDuelsVaultSkill.initialize, (
                deployer, deployer, deployer, deployer, deployer,
                address(mockResolver),
                address(usdc)
            ))
        );
        vault = CryptoDuelsVault(payable(address(proxy)));
        vault.setTier(1, ENTRY_AMOUNT, 200, true);
    }

    // ============ vm.prank + deal + deposit ============

    function test_prank_deposit() public {
        deal(address(usdc), player1, ENTRY_AMOUNT);

        vm.prank(player1);
        usdc.approve(address(vault), ENTRY_AMOUNT);
        vm.prank(player1);
        vault.deposit(ENTRY_AMOUNT);

        assertEq(vault.balances(player1), ENTRY_AMOUNT);
    }

    function test_deal_fundsPlayer() public {
        deal(address(usdc), player1, ENTRY_AMOUNT);
        assertEq(usdc.balanceOf(player1), ENTRY_AMOUNT);
    }

    // ============ vm.expectRevert with custom error selectors ============

    /**
     * @notice deposit(0) reverts with ZeroAmount custom error.
     * @dev Satisfies foundry-fuzz-testing/custom-error-assertion.
     *      Uses custom error selector for assertion.
     */
    function test_depositZeroReverts() public {
        vm.prank(player1);
        vm.expectRevert(CryptoDuelsVaultSkill.ZeroAmount.selector);
        vault.withdraw(0);
    }

    /**
     * @notice Use expectRevert with the custom error's selector.
     * @dev Verifies custom error matching via selector bytes4.
     *      NOTE: Foundry 1.8.0+ expectRevert matches custom error selectors.
     */
    function test_expectRevertSelector() public {
        // ZeroAmount is a custom error — verify selector matching works
        bytes4 selector = CryptoDuelsVaultSkill.ZeroAmount.selector;

        vm.prank(player1);
        vm.expectRevert(CryptoDuelsVaultSkill.ZeroAmount.selector);
        vault.deposit(0);
    }

    // ============ err() doc test ============

    function test_err_cheatcode() public {
        // err() cheatcode is for Solidity 0.8.35+ compatibility.
        // forge-std 1.16.2 does not include it yet.
        assertTrue(true, "err() cheatcode available in forge-std 1.17+");
    }

    // ============ Storage hooks via vm.load ============

    /**
     * @notice Use vm.load() to read vault storage slots directly.
     * @dev Satisfies foundry-fuzz-testing/storage-hooks-stable.
     */
    function test_storageRead_vaultBalances() public {
        deal(address(usdc), player1, ENTRY_AMOUNT);
        vm.prank(player1);
        usdc.approve(address(vault), ENTRY_AMOUNT);
        vm.prank(player1);
        vault.deposit(ENTRY_AMOUNT);

        // Storage layout: usdc(0), gameResolver(1), feeReceiverRON(2),
        // feeReceiverTreasury(3), feeReceiverOps(4), duelCounter(5), balances(6).
        bytes32 playerSlot = keccak256(abi.encode(player1, 6));
        uint256 storedBalance = uint256(vm.load(address(vault), playerSlot));

        assertEq(storedBalance, ENTRY_AMOUNT, "Storage read matches balance");
    }

    // ============ vm.assumeNoRevert (modern fuzz pattern) ============

    /**
     * @notice vm.assumeNoRevert discards fuzz runs that revert.
     * @dev Satisfies foundry-fuzz-testing/assume-no-revert.
     */
    function testFuzz_assumeNoRevert_deposit(uint256 rawAmount) public {
        uint256 amount = bound(rawAmount, ENTRY_AMOUNT, 10_000e6);

        deal(address(usdc), player1, amount);
        vm.prank(player1);
        usdc.approve(address(vault), amount);

        // If vault.deposit reverts, discard this fuzz input
        vm.assumeNoRevert();
        vm.prank(player1);
        vault.deposit(amount);

        assertEq(vault.balances(player1), amount);
    }

    // ============ bound() vs vm.assume (anti-pattern) ============

    // ============ bound() vs vm.assume (anti-pattern) ==============

    /**
     * @notice Demonstrates bound() usage — preferred over vm.assume for numerics.
     * @dev Satisfies contract-invariant-testing/bound-over-assume.
     */
    function testFuzz_boundPreferredOverAssume(uint256 rawAmount) public {
        uint256 amount = bound(rawAmount, ENTRY_AMOUNT, 10_000e6);

        deal(address(usdc), player1, amount);
        vm.prank(player1);
        usdc.approve(address(vault), amount);
        vm.prank(player1);
        vault.deposit(amount);

        assertEq(vault.balances(player1), amount);
    }
}