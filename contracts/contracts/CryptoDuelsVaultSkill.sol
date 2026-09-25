// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {VRFConsumer} from "./vendor/VRFConsumer.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StorageSlot} from "@openzeppelin/contracts/utils/StorageSlot.sol";
import {CryptoDuelsVaultAdmin} from "./CryptoDuelsVaultAdmin.sol";
import {IGameResolver} from "./interfaces/IGameResolver.sol";

/**
 * @title CryptoDuelsVaultSkill
 * @author CryptoDuels
 * @notice Skill-duel resolution and seed management base — initialises VRF
 *         parameters and provides on-chain resolution for skill-based duels.
 * @dev Abstract base that inherits CryptoDuelsVaultAdmin; all state lives in
 *      the admin parent so no additional storage slots are introduced.
 */
abstract contract CryptoDuelsVaultSkill is
    CryptoDuelsVaultAdmin,
    ReentrancyGuard,
    VRFConsumer
{
    using StorageSlot for bytes32;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    // ─── Constants ────────────────────────────────────────────────────
    uint256 private constant CANCEL_DELAY = 300;        // 10 min @ 2s Saigon — reduces grief-cancel window during slow VRF
    uint256 private constant VRF_CALLBACK_GAS_LIMIT = 500_000;

    // ─── Events ─────────────────────────────────────────────────────────
    event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee);
    event SkillDuelResolved(uint256 indexed duelId, address indexed winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee);
    event FeesAccumulated(address indexed receiver, uint256 amount);
    event ExternalSeedFulfilled(uint256 indexed duelId, uint256 seed, address indexed operator);

    // ─── Errors ─────────────────────────────────────────────────────────
    error ZeroAmount();
    error InsufficientBalance(address player, uint256 required, uint256 available);
    error PlayerInDuel(address player);
    error DuelNotActive(uint256 duelId, CryptoDuelsVaultAdmin.DuelStatus currentStatus);
    error TierNotActive(uint8 tier);
    error CancelTooEarly(uint256 duelId, uint256 currentBlock, uint256 requiredBlock);
    error NotDuelParticipant(uint256 duelId, address caller);
    error EmergencyCancelTooEarly(uint256 duelId);
    error SelfDuel(address player);
    error InvalidWinner(uint8 winner);
    error NotSkillGame(uint256 duelId);
    error InvalidReplayHash();
    error ExternalSeedNotPending(uint256 duelId);
    error ExternalSeedAlreadyResolved(uint256 duelId);

    // ─── Constructor ──────────────────────────────────────────────────
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) VRFConsumer(_vrfCoordinator) {}

    // ─── Initializer ──────────────────────────────────────────────────
    /// @notice Initialize the vault proxy with `safeAddress` as admin. Called once after deploy.
    /// @dev The `_owner` parameter is the Gnosis Safe multisig (safeAddress).
    ///      Equivalent to `__Ownable_init(safeAddress)` in OwnableUpgradeable pattern.
    ///      No post-deploy transferOwnership needed — Safe is admin from init.
    function initialize(
        address _owner, address _operator, address _feeRON,
        address _feeTreasury, address _feeOps, address _gameResolver, address _usdc
    ) external reinitializer(1) {
        if (_owner == address(0) || _operator == address(0) || _feeRON == address(0) || _feeTreasury == address(0) || _feeOps == address(0) || _gameResolver == address(0) || _usdc == address(0)) revert ZeroAddress();
        __Pausable_init();
        __AccessControl_init();
        _grantRole(DEFAULT_ADMIN_ROLE, _owner);
        _grantRole(OPERATOR_ROLE, _operator);
        feeReceiverRON = _feeRON;
        feeReceiverTreasury = _feeTreasury;
        feeReceiverOps = _feeOps;
        gameResolver = _gameResolver;
        usdc = IERC20(_usdc);
        vrfGasPriceOffset = 30 gwei;
        emergencyTimeoutBlocks = 300; // 10 min @ 2s Saigon; admin-tunable via setEmergencyTimeoutBlocks
        vrfFeeFallback = 0.05 ether; // 0.05 RON default — covers Ronin Saigon real fee (~0.036 RON) + ~40% buffer; admin-tunable via setVrfFeeFallback
        upgradeDelay = 0; // default 0 for testnet; admin should increase via setUpgradeDelay before mainnet
        _reentrancyGuardStorageSlot().getUint256Slot().value = 1; // OZ v5.6 RG constructor doesn't run in proxies
    }

    // ─── VRF Resolution ─────────────────────────────────────────────────
    /// @dev Shared resolution logic — used by both VRF callback and fulfillExternalSeed.
    function _resolveDuelWithSeed(uint256 duelId, uint256 seed) internal {
        Duel storage duel = duels[duelId];
        uint8 winner = IGameResolver(gameResolver).resolve(duel.gameType, seed);
        TierConfig memory tier = tiers[duel.tier];
        uint256 pot = duel.amount * 2;
        uint256 fee = (pot * tier.feeBps) / 10_000;
        uint256 prize = pot - fee;
        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        duel.status = DuelStatus.RESOLVED;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        balances[winnerAddr] += prize;
        totalEscrow -= pot;
        duel.vrfRequestHash = bytes32(0);
        emit DuelResolved(duelId, winnerAddr, seed, duel.gameType, prize, fee);
        if (fee > 0) _distributeFee(fee);
        activeDuelCount--;
    }

    /// @dev Accumulate fee: 20% RON, 20% Treasury, 60% Ops (remainder avoids rounding loss).
    function _distributeFee(uint256 fee) internal {
        uint256 feeRON = (fee * 2_000) / 10_000;
        uint256 feeTreasury = feeRON;
        uint256 feeOps = fee - feeRON - feeTreasury;
        accumulatedFees[feeReceiverRON] += feeRON; emit FeesAccumulated(feeReceiverRON, feeRON);
        accumulatedFees[feeReceiverTreasury] += feeTreasury; emit FeesAccumulated(feeReceiverTreasury, feeTreasury);
        accumulatedFees[feeReceiverOps] += feeOps; emit FeesAccumulated(feeReceiverOps, feeOps);
    }

    // ─── Skill Game Resolution ──────────────────────────────────────────
    /**
     * @notice Resolve a skill-based duel with a winner determined off-chain.
     *         operator-only, status==ACTIVE guard, replayHash audit, tier-based fee.
     */
    function resolveSkillDuel(
        uint256 duelId, uint8 winner, bytes32 replayHash
    ) external onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (!isSkillGameType[duel.gameType]) revert NotSkillGame(duelId);
        if (winner != 1 && winner != 2) revert InvalidWinner(winner);
        if (replayHash == bytes32(0)) revert InvalidReplayHash();

        duel.status = DuelStatus.RESOLVED;
        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        TierConfig memory tier = tiers[duel.tier];
        uint256 pot = duel.amount * 2;
        uint256 fee = (pot * tier.feeBps) / 10_000;
        uint256 prize = pot - fee;

        balances[winnerAddr] += prize;
        totalEscrow -= pot;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        duel.vrfRequestHash = bytes32(0); // defensive: clears if admin flipped setSkillGameType mid-flight on a chance duel
        emit SkillDuelResolved(duelId, winnerAddr, replayHash, duel.gameType, prize, fee);
        if (fee > 0) _distributeFee(fee);
        activeDuelCount--;
    }

    /**
     * @notice Resolve a drawn skill duel — pays prize to the winner, collects
     *         fee, and closes both players' `inDuel` flags. The winner is
     *         determined on-chain from the stored VRF seed + the replay hash,
     *         so neither party can predict or influence the result. The event
     *         emits `prize` and `fee` so off-chain consumers never need to
     *         recompute money from the tier config.
     */
    function resolveSkillDraw(uint256 duelId, bytes32 replayHash) external onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (!isSkillGameType[duel.gameType]) revert NotSkillGame(duelId);
        if (replayHash == bytes32(0)) revert InvalidReplayHash();
        if (!duel.drawSeedStored) revert DrawSeedNotAvailable(duelId);

        uint256 seed = duel.drawSeed;
        uint8 winner = uint8((uint256(keccak256(abi.encodePacked(seed, replayHash))) % 2) + 1);

        duel.drawSeed = 0;
        duel.drawSeedStored = false;
        duel.status = DuelStatus.RESOLVED;
        duel.vrfRequestHash = bytes32(0); // same defensive clear as resolveSkillDuel

        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        TierConfig memory tier = tiers[duel.tier];
        uint256 pot = duel.amount * 2;
        uint256 fee = (pot * tier.feeBps) / 10_000;
        uint256 prize = pot - fee;

        balances[winnerAddr] += prize;
        totalEscrow -= pot;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        emit SkillDuelDrawDecided(duelId, winner, replayHash, duel.gameType, prize, fee, seed);
        if (fee > 0) _distributeFee(fee);
        activeDuelCount--;
    }

    /**
     * @notice Request the VRF seed for a skill duel whose rules have reached a draw path.
     * @dev Lazy by design: a skill duel asks for randomness only when its own rules cannot
     *      decide the winner. The seed is not needed on the normal path, so requesting it at
     *      creation would waste a VRF call per duel.
     */
    function requestDuelSeed(uint256 duelId) external payable onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (!isSkillGameType[duel.gameType]) revert NotSkillGame(duelId);
        if (duel.drawSeedStored) revert DrawSeedAlreadyStored(duelId);
        if (duel.vrfRequestHash != bytes32(0)) revert DrawSeedAlreadyRequested(duelId);

        uint256 gasPriceToFulfill = block.basefee + vrfGasPriceOffset;
        // Invariant: unused RON refunds to msg.sender (the payer), never the vault.
        bytes32 reqHash = _requestRandomness(
            msg.value,
            VRF_CALLBACK_GAS_LIMIT,
            gasPriceToFulfill,
            address(this),
            msg.sender
        );
        duel.vrfRequestHash = reqHash;
        vrfRequestToDuelId[reqHash] = duelId;
        emit DuelSeedRequested(duelId, reqHash);
    }

    // ─── External Seed Fallback ──────────────────────────────────────────
    /// @notice Fallback VRF resolution with an externally-provided seed (e.g. mainnet coordinator).
    /// @dev Cleans vrfRequestToDuelId before resolution so a late VRF callback is a no-op
    ///      (LateVrfCallback event, no double-resolve). Guard covers skill games.
    function fulfillExternalSeed(uint256 duelId, uint256 seed) external onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status == DuelStatus.ACTIVE) {
            bytes32 reqHash = duel.vrfRequestHash;
            if (reqHash != bytes32(0)) delete vrfRequestToDuelId[reqHash];
            if (isSkillGameType[duel.gameType]) {
                if (duel.drawSeedStored) revert DrawSeedAlreadyStored(duelId);
                if (duel.vrfRequestHash != bytes32(0)) revert DrawSeedAlreadyRequested(duelId);
                duel.drawSeed = seed;
                duel.drawSeedStored = true;
                emit DuelSeedStored(duelId, seed);
                emit ExternalSeedFulfilled(duelId, seed, msg.sender);
            } else {
                _resolveDuelWithSeed(duelId, seed);
                emit ExternalSeedFulfilled(duelId, seed, msg.sender);
            }
        } else if (duel.status == DuelStatus.NONE) {
            revert ExternalSeedNotPending(duelId);
        } else {
            revert ExternalSeedAlreadyResolved(duelId);
        }
    }
}