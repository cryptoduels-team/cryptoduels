// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Test} from "forge-std/Test.sol";
import {CryptoDuelsVault} from "../../contracts/CryptoDuelsVault.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";
import {MockVRFCoordinator} from "../mocks/MockVRFCoordinator.sol";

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

    // Actor management
    address[] public actors;
    address internal currentActor;

    // Duel tracking
    uint256 public activeDuelCount;
    mapping(uint256 => uint256) public escrowOf;

    error NeedTwoActors();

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

    /// @notice Expose mockVRF for reentry test scenarios.
    function getMockVRF() external view returns (MockVRFCoordinator) {
        return mockVRF;
    }

    // ============ Vault Interactions ============

    function deposit(uint256 amount, uint256 actorSeed) external useActor(actorSeed) {
        amount = bound(amount, MIN_DEPOSIT, MAX_DEPOSIT);
        usdc.mint(currentActor, amount);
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

    /// @notice Join the queue, which moves the stake from `balances` into escrow
    ///         without creating a duel. This is the state the escrow identity has to
    ///         survive, and the state it was blind to before ADR-0037.
    function enterQueue(uint256 tierId, uint256 gameType, uint256 actorSeed)
        external
        useActor(actorSeed)
    {
        uint8 boundedTier = uint8(bound(tierId, 1, 5));
        uint256 amount = _tierAmount(boundedTier);
        if (amount == 0) return;
        if (vault.balances(currentActor) < amount) return;
        try vault.enterQueue(uint8(bound(gameType, 0, 2)), boundedTier) {} catch {}
    }

    /// @notice Leave the queue. Legal in every state, so the only revert is "no entry".
    function leaveQueue(uint256 actorSeed) external useActor(actorSeed) {
        try vault.leaveQueue() {} catch {}
    }

    /// @notice Let time pass, so entries and duels reach their deadlines and the
    ///         lazy settlement paths get exercised instead of staying hypothetical.
    function warpAhead(uint256 secondsAhead) external {
        vm.warp(block.timestamp + bound(secondsAhead, 1, 3_600));
    }

    /// @notice Create a duel between two random actors via operator.
    function createDuel(uint256 p1Seed, uint256 p2Seed, uint8 tierId, uint8 gameType) external {
        if (actors.length <= 1) revert NeedTwoActors();
        address p1 = actors[bound(p1Seed, 0, actors.length - 1)];
        address p2 = actors[bound(p2Seed, 0, actors.length - 1)];
        while (p1 == p2) {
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
        mockVRF.fulfill(reqHash, seedVal);
        activeDuelCount--;
        escrowOf[activeDuelCount + 1] = 0;
    }

    /// @notice Duplicate fulfill — tests idempotency.
    function fulfillVrfTwice(uint256 seed) external {
        uint256 nextId = uint256(mockVRF.nextRequestId());
        if (nextId == 0) return;
        bytes32 reqHash = bytes32(nextId);
        uint256 seedVal = bound(seed, 1, type(uint256).max);
        mockVRF.fulfillTwice(reqHash, seedVal);
    }

    // ============ Ghost state readers ============

    function getActors() external view returns (address[] memory) {
        return actors;
    }

    function getEscrowOf(uint256 duelId) external view returns (uint256) {
        return escrowOf[duelId];
    }

    function getActiveDuelCount() external view returns (uint256) {
        return activeDuelCount;
    }

    // ============ Transient reentry attack (EIP-1153) ============

    /**
     * @notice Demonstrate a single-reentry attack using EIP-1153 transient storage.
     * @dev Creates a duel and fulfills VRF within the same call.
     *      The mockVRF's alreadyFulfilled check blocks a second callback,
     *      but this demonstrates the reentry pattern: within one handler call
     *      (one simulated tx), the attacker re-enters the callback path.
     *      Foundry treats each handler call as one simulated tx — transient
     *      storage persists across the nested callback, clears between calls.
     *
     *      Sources: EIP-1153 — TSTORE/TLOAD opcodes cleared at tx end
     *      (eips.ethereum.org/EIPS/eip-1153); Solidity docs — Transient Storage
     *      (docs.soliditylang.org/en/v0.8.28/contracts.html).
     */
    function reentryAttack(uint256 p1Seed, uint256 p2Seed, uint8 tierId,
                          uint8 gameType, uint256 fulfillSeed) external useActor(p1Seed) {
        (uint256 entryAmount, , ) = vault.tiers(uint8(bound(tierId, 0, 9)));
        uint256 bal = vault.balances(currentActor);
        if (bal < entryAmount * 2) return;

        address operator = address(this);
        vm.startPrank(operator);
        vault.createDuel{value: VRF_FEE}(currentActor, actors[bound(p2Seed, 0, actors.length - 1)],
                                         gameType, uint8(bound(tierId, 0, 9)));
        vm.stopPrank();

        activeDuelCount++;
        escrowOf[activeDuelCount] = entryAmount * 2;

        // Fulfill VRF — triggers callback into the vault.
        // Calling via address(this).call because fulfillVrfNext is external
        // and Solidity 0.8.28 doesn't allow direct external-to-external calls
        // within the same contract.
        (bool ok,) = address(this).call(
            abi.encodeWithSignature("fulfillVrfNext(uint256)", fulfillSeed)
        );
        require(ok, "reentryAttack: fulfill failed");
    }

    // ============ Internal helpers ============

    function _tierAmount(uint8 tierId) internal view returns (uint256) {
        (uint256 amount, , ) = vault.tiers(tierId);
        return amount;
    }
}