// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {stdStorage, StdStorage} from "forge-std/StdStorage.sol";
import {CryptoDuelsVaultSkill} from "../../contracts/CryptoDuelsVaultSkill.sol";
import {VaultInvariantBase} from "../invariant/VaultInvariantBase.t.sol";

/**
 * @title SettleDuelGuardsTest
 * @notice Revert-path test for the fail-safe guards inside the single
 *         settlement point {_settleDuel}. The EscrowUnderflow guard is
 *         reachable only when escrow accounting is already corrupted, so the
 *         test corrupts `totalEscrow` storage to place the vault in that
 *         state, then asserts the descriptive revert. If the guard is ever
 *         removed, this test fails — a happy-path invariant suite cannot
 *         detect that removal (it never underflows).
 *         The DuelNotSettleable guard is intentionally NOT tested: it is
 *         unreachable from every public entry point (all callers pre-check
 *         status first), so any test would require bypassing the very
 *         pre-checks it defends. Documented on _settleDuel's natspec.
 * @dev enterprise-review R2 (PR #1383): guard-removal detection for fund paths.
 */
contract SettleDuelGuardsTest is VaultInvariantBase {
    uint8 constant CHESS_GAME_TYPE = 10;
    bytes32 constant REPLAY_HASH = keccak256("replay-data-chess-game-1");
    address constant PLAYER1 = address(0xA11CE);
    address constant PLAYER2 = address(0xB0B);

    using stdStorage for StdStorage;

    function setUp() public {
        _deployVaultCore();
        vault.grantRole(vault.OPERATOR_ROLE(), address(this));
        vault.setSkillGameType(CHESS_GAME_TYPE, true);
        usdc.mint(PLAYER1, 100e6);
        usdc.mint(PLAYER2, 100e6);
        vm.prank(PLAYER1);
        usdc.approve(address(vault), type(uint256).max);
        vm.prank(PLAYER2);
        usdc.approve(address(vault), type(uint256).max);
        // Deposits: 100e6 per player, then open the skill duel (lazy VRF).
        vm.prank(PLAYER1);
        vault.deposit(100e6);
        vm.prank(PLAYER2);
        vault.deposit(100e6);
        vault.createDuel(PLAYER1, PLAYER2, CHESS_GAME_TYPE, 1);
    }

    /**
     * @notice A zero-fee tier (feeBps = 0) must credit the full pot to the
     *         winner and accumulate nothing — the fee math is hoisted into
     *         _settleDuel, so this pins the (pot * 0) / 10_000 edge case.
     */
    function test_zeroFeeTier_paysFullPot() public {
        // Fresh players: setUp left the originals inDuel on the unfulfilled
        // draw-path duel 1.
        address p3 = address(0xC0DE);
        address p4 = address(0xD0D0);
        vault.setTier(2, 100e6, 0, true);
        usdc.mint(p3, 100e6);
        usdc.mint(p4, 100e6);
        vm.prank(p3);
        usdc.approve(address(vault), type(uint256).max);
        vm.prank(p4);
        usdc.approve(address(vault), type(uint256).max);
        vm.prank(p3);
        vault.deposit(100e6);
        vm.prank(p4);
        vault.deposit(100e6);
        vault.createDuel(p3, p4, CHESS_GAME_TYPE, 2);
        uint256 escrowBefore = vault.totalEscrow(); // includes duel 1 (still open)
        vault.resolveSkillDuel(2, 1, REPLAY_HASH);

        // Winner credited the full pot (p3 is winner==1); zero fees.
        assertEq(vault.balances(p3), 200e6, "winner must receive the full pot");
        assertEq(vault.accumulatedFees(address(this)), 0, "no fee may accumulate");
        assertEq(vault.totalEscrow(), escrowBefore - 200e6, "escrow must drop by the pot");
    }

    /**
     * @notice Corrupted escrow must revert with EscrowUnderflow(pot, escrow)
     *         instead of letting the settlement underflow or overpay.
     */
    function test_escrowUnderflowGuardReverts() public {
        uint256 pot = 200e6; // tier 1: 100e6 x 2
        assertEq(vault.totalEscrow(), pot, "setup: escrow must equal the pot");

        // Place the vault in the corrupted state the guard defends against.
        stdstore.target(address(vault)).sig(vault.totalEscrow.selector).checked_write(pot - 1);

        vm.expectRevert(
            abi.encodeWithSelector(CryptoDuelsVaultSkill.EscrowUnderflow.selector, pot, pot - 1)
        );
        vault.resolveSkillDuel(1, 1, REPLAY_HASH);
    }
}
