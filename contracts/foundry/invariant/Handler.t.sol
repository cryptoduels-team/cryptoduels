// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {MockUSDC} from "../../test/mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../../test/mocks/MockVRFCoordinator.sol";

/**
 * @title VaultHandler
 * @notice Drives the vault through realistic call sequences for invariant testing.
 * @dev Tracks ghost state so invariants can compare expected vs actual values.
 *      Uses bounded inputs and actor arrays to maximize meaningful depth.
 */
contract VaultHandler is Test {
    CryptoDuelsVault public vault;
    MockUSDC public usdc;
    MockVRFCoordinator public mockVRF;

    // Ghost variables — track expected state for invariant assertions
    uint256 public ghost_totalDeposited;
    uint256 public ghost_totalWithdrawn;
    uint256 public ghost_expectedFees;
    uint256 public ghost_activeEscrow;

    // Actor management
    address[] public actors;
    address internal currentActor;

    // Duel tracking
    uint256 public activeDuelCount;
    mapping(uint256 => uint256) public escrowOf;

    // VRF tracking
    mapping(uint256 => bytes32) public duelToReqHash;

    // For VRF idempotency — tracks if a duplicate callback was attempted
    uint256 public ghost_duplicateResolveAttempts;

    // Constants
    uint256 private constant MIN_DEPOSIT = 1e6;
    uint256 private constant MAX_DEPOSIT = 10_000e6;
    uint256 private constant VRF_FEE = 0.001 ether;

    modifier useActor(uint256 seed) {
        currentActor = actors[bound(seed, 0, actors.length - 1)];
        vm.startPrank(currentActor);
        _;
        vm.stopPrank();
    }

    constructor() {
        for (uint256 i = 0; i < 8; i++) {
            actors.push(makeAddr(string(abi.encode("player", i))));
        }
    }

    // ============ Setup ============

    function setUpState(CryptoDuelsVault _vault, MockUSDC _usdc, MockVRFCoordinator _mrf) external {
        vault = _vault;
        usdc = _usdc;
        mockVRF = _mrf;
    }

    // ============ Vault Interactions ============

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        amount = bound(amount, MIN_DEPOSIT, MAX_DEPOSIT);
        usdc.mint(currentActor, amount);
        // Exact approval — no unlimited approvals
        usdc.approve(address(vault), amount);
        vault.deposit(amount);
        ghost_totalDeposited += amount;
    }

    function withdraw(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        uint256 bal = vault.balances(currentActor);
        amount = bound(amount, 1e6, bal);
        vault.withdraw(amount);
        ghost_totalWithdrawn += amount;
    }

    /// @notice Create a duel between two random actors via operator.
    function createDuel(uint256 p1Seed, uint256 p2Seed, uint8 tierId, uint8 gameType) external {
        address p1 = actors[bound(p1Seed, 0, actors.length - 1)];
        address p2 = actors[bound(p2Seed, 0, actors.length - 1)];
        while (p1 == p2 && actors.length > 1) {
            p2Seed++;
            p2 = actors[bound(p2Seed, 0, actors.length - 1)];
        }

        uint8 boundedTier = uint8(bound(uint256(tierId), 0, 9));
        uint256 amount = _tierAmount(boundedTier);
        uint256 bal1 = vault.balances(p1);
        uint256 bal2 = vault.balances(p2);
        if (bal1 < amount || bal2 < amount) return;

        address operator = address(this);
        vm.startPrank(operator);
        vault.createDuel{value: VRF_FEE}(p1, p2, gameType, boundedTier);
        vm.stopPrank();

        activeDuelCount++;
        escrowOf[activeDuelCount] = amount * 2;
    }

    /// @notice Fulfill VRF for the next in-flight request.
    function fulfillVrfNext(uint256 seed) external {
        uint256 nextId = uint256(mockVRF.nextRequestId());
        if (nextId == 0) return;
        bytes32 reqHash = bytes32(nextId);
        uint256 seedVal = bound(seed, 1, type(uint256).max);
        mockVRF.fulfillDeterministic(reqHash, seedVal);
        activeDuelCount--;
        escrowOf[activeDuelCount + 1] = 0;
    }

    /// @notice Duplicate fulfill — tests idempotency.
    function fulfillVrfTwice(uint256 seed) external {
        uint256 nextId = uint256(mockVRF.nextRequestId());
        if (nextId == 0) return;
        bytes32 reqHash = bytes32(nextId);
        uint256 seedVal = bound(seed, 1, type(uint256).max);
        ghost_duplicateResolveAttempts++;
        mockVRF.fulfillTwice(reqHash, seedVal);
        ghost_duplicateResolveAttempts--;
    }

    // ============ Ghost state readers ============

    function getActors() external view returns (address[] memory) {
        return actors;
    }

    function expectedAccounting() external view returns (
        uint256 deposited,
        uint256 withdrawn,
        uint256 escrow
    ) {
        return (ghost_totalDeposited, ghost_totalWithdrawn, ghost_activeEscrow);
    }

    function getEscrowOf(uint256 duelId) external view returns (uint256) {
        return escrowOf[duelId];
    }

    function getActiveDuelCount() external view returns (uint256) {
        return activeDuelCount;
    }

    // ============ Internal helpers ============

    function _tierAmount(uint8 tierId) internal view returns (uint256) {
        (uint256 amount, , ) = vault.tiers(tierId);
        return amount;
    }
}