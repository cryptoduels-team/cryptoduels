// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StorageSlot} from "@openzeppelin/contracts/utils/StorageSlot.sol";
import {VRFConsumer} from "./vendor/VRFConsumer.sol";
import {IGameResolver} from "./interfaces/IGameResolver.sol";

/**
 * @title CryptoDuelsVault
 * @author CryptoDuels
 * @notice Custodial vault for P2P duels on Ronin — deposits, escrows, VRF resolution, fees.
 * @dev UUPS via hardhat-deploy. VRF coordinator immutable (constructor). Fee wallets for
 *      RON/Treasury immutable (initialize); only feeReceiverOps mutable.
 *
 *      Invariants: (1) sum(balances)+totalEscrow+sum(accFees)==USDC.balanceOf(this)
 *      (2) inDuel prevents simultaneous duels (3) only VRF coordinator resolves
 *      (4) fee <= configured bps (5) withdraw/cancelDuel work during pause
 */
contract CryptoDuelsVault is
    UUPSUpgradeable,
    PausableUpgradeable,
    ReentrancyGuard,
    AccessControlUpgradeable,
    VRFConsumer
{
    using SafeERC20 for IERC20;
    using StorageSlot for bytes32;

    // ─── Roles & Constants ────────────────────────────────────────────
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    uint256 public constant CANCEL_DELAY = 300;        // 10 min @ 2s Saigon — reduces grief-cancel window during slow VRF
    uint16 public constant MAX_FEE_BPS = 1000;         // 10% hard cap
    uint256 private constant VRF_CALLBACK_GAS_LIMIT = 500_000;
    uint256 private constant MIN_EMERGENCY_TIMEOUT = 75;    // 150s @ 2s = 1.25× max game duration — floor vs operator-compromise abuse
    uint256 private constant MAX_EMERGENCY_TIMEOUT = 6000;  // ceiling preserves prior safety budget
    uint256 private constant MIN_VRF_FEE_FALLBACK = 0.001 ether; // 0.001 RON floor — prevents dust misconfig
    uint256 private constant MAX_VRF_FEE_FALLBACK = 1 ether;     // 1 RON ceiling — operational sanity bound

    // ─── Enums & Structs ────────────────────────────────────────────────
    enum DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED }
    struct TierConfig { uint256 amount; uint16 feeBps; bool active; }
    struct Duel {
        address player1;
        address player2;
        uint256 amount;
        uint8 gameType;
        uint8 tier;
        DuelStatus status;
        uint256 createdBlock;
        bytes32 vrfRequestHash;
    }

    // ─── Storage (append-only, order matters for upgrades) ──────────────
    IERC20 public usdc;
    address public gameResolver;
    address public feeReceiverRON;       // immutable after init — 20% RON governance
    address public feeReceiverTreasury;  // immutable after init — 20% treasury
    address public feeReceiverOps;       // mutable — 60% operations
    uint256 public duelCounter;
    mapping(address => uint256) public balances;
    mapping(uint256 => Duel) public duels;
    mapping(bytes32 => uint256) public vrfRequestToDuelId;
    mapping(uint8 => TierConfig) public tiers;
    mapping(address => bool) public inDuel;
    uint256 public totalEscrow;
    mapping(address => uint256) public accumulatedFees;   // pull pattern — blacklist-safe
    mapping(uint8 => bool) public isSkillGameType;        // skill (operator) vs VRF (chance)
    /// @notice slot 14 — VRF priority-fee buffer added to `block.basefee` (L2 post-hardfork). Admin-tunable (engram #1543).
    uint256 public vrfGasPriceOffset;
    /// @notice slot 15 — last duelId that set inDuel[player]=true; guards forceClearInDuel against replay (engram #1566).
    mapping(address => uint256) public lastActiveDuelId;
    /// @notice slot 16 — emergencyCancel block timeout, admin-tunable [75, 6000]. Replaces former constant EMERGENCY_TIMEOUT.
    uint256 public emergencyTimeoutBlocks;
    /// @notice slot 17 — worker-side VRF fee fallback (RON). Used when coordinator.estimateRequestRandomFee returns 0 or reverts. Admin-tunable [0.001, 1] RON.
    uint256 public vrfFeeFallback;
    uint256[34] private __gap;

    // ─── Events ─────────────────────────────────────────────────────────
    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tier, uint256 amount);
    event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee);
    event DuelCancelled(uint256 indexed duelId);
    event EmergencyCancelled(uint256 indexed duelId, uint256 blocksElapsed);
    event GameResolverUpdated(address indexed oldResolver, address indexed newResolver);
    event FeeReceiverOpsUpdated(address indexed oldReceiver, address indexed newReceiver);
    event TierUpdated(uint8 indexed tierId, uint256 amount, uint16 feeBps, bool active);
    event FeesAccumulated(address indexed receiver, uint256 amount);
    event FeesClaimed(address indexed receiver, uint256 amount);
    event SkillDuelResolved(uint256 indexed duelId, address indexed winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee);
    event SkillDuelDraw(uint256 indexed duelId, bytes32 replayHash, uint8 gameType);
    event SkillGameTypeUpdated(uint8 indexed gameType, bool isSkill);
    event VrfGasPriceOffsetUpdated(uint256 oldOffset, uint256 newOffset);
    event RonReceived(address indexed from, uint256 amount);
    event PlayerInDuelForceCleared(address indexed player, uint256 indexed expectedDuelId, address indexed admin);
    event EmergencyTimeoutUpdated(uint256 oldValue, uint256 newValue, address indexed admin);
    event LateVrfCallback(uint256 indexed duelId, bytes32 indexed reqHash, DuelStatus status);
    event VrfFeeFallbackUpdated(uint256 oldFallback, uint256 newFallback, address indexed admin);

    // ─── Errors ─────────────────────────────────────────────────────────
    error ZeroAddress();
    error ZeroAmount();
    error InsufficientBalance(address player, uint256 required, uint256 available);
    error PlayerInDuel(address player);
    error InvalidTier(uint8 tier);
    error TierNotActive(uint8 tier);
    error DuelNotActive(uint256 duelId, DuelStatus currentStatus);
    error CancelTooEarly(uint256 duelId, uint256 currentBlock, uint256 requiredBlock);
    error NotDuelParticipant(uint256 duelId, address caller);
    error EmergencyCancelTooEarly(uint256 duelId);
    error FeeBpsTooHigh(uint16 feeBps, uint16 maxFeeBps);
    error SelfDuel(address player);
    error InvalidWinner(uint8 winner);
    error NotSkillGame(uint256 duelId);
    error InvalidReplayHash();
    error OffsetOutOfRange(uint256 provided, uint256 minAllowed, uint256 maxAllowed);
    error ForceClearNotInDuel(address player);
    error ForceClearInvalidDuelId(uint256 duelId);
    error ForceClearPlayerNotParticipant(address player, uint256 duelId);
    error ForceClearDuelStillActive(uint256 duelId);
    error EmergencyTimeoutOutOfRange(uint256 provided, uint256 minAllowed, uint256 maxAllowed);
    error FallbackOutOfRange(uint256 provided, uint256 minAllowed, uint256 maxAllowed);
    error BatchTooLarge();

    // ─── Constructor & Initializer ────────────────────────────────────
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) VRFConsumer(_vrfCoordinator) { _disableInitializers(); }

    /// @notice Initialize the vault proxy. Called once after deploy.
    function initialize(
        address _owner, address _operator, address _feeRON,
        address _feeTreasury, address _feeOps, address _gameResolver, address _usdc
    ) external initializer {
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
        _reentrancyGuardStorageSlot().getUint256Slot().value = 1; // OZ v5.6 RG constructor doesn't run in proxies
    }

    /// @notice One-shot V2 init for existing V1 proxies. Idempotent via `reinitializer(2)`. @dev admin-gated to close front-run window on non-atomic upgrade.
    function reinitializeV2() public reinitializer(2) onlyRole(DEFAULT_ADMIN_ROLE) {
        uint256 old = vrfGasPriceOffset; vrfGasPriceOffset = 30 gwei;
        _reentrancyGuardStorageSlot().getUint256Slot().value = 1;
        emit VrfGasPriceOffsetUpdated(old, 30 gwei);
    }

    /// @notice One-shot V4 init: seeds `emergencyTimeoutBlocks=300` if zero. Idempotent in value (preserves admin tuning).
    function reinitializeV4() public reinitializer(4) onlyRole(DEFAULT_ADMIN_ROLE) {
        if (emergencyTimeoutBlocks == 0) { emergencyTimeoutBlocks = 300; emit EmergencyTimeoutUpdated(0, 300, msg.sender); }
    }

    /// @notice One-shot V5 init: seeds `vrfFeeFallback` on legacy proxies. Bounds-check before zero-guard to catch misconfig even on fresh deploys (where initialize() already set it, triggering the guard's silent skip — but 0 arg must still revert).
    function reinitializeV5(uint256 initialFallback) public reinitializer(5) onlyRole(DEFAULT_ADMIN_ROLE) {
        if (initialFallback < MIN_VRF_FEE_FALLBACK || initialFallback > MAX_VRF_FEE_FALLBACK) revert FallbackOutOfRange(initialFallback, MIN_VRF_FEE_FALLBACK, MAX_VRF_FEE_FALLBACK);
        if (vrfFeeFallback == 0) { vrfFeeFallback = initialFallback; emit VrfFeeFallbackUpdated(0, initialFallback, msg.sender); }
    }

    // ─── Player Functions ───────────────────────────────────────────────
    /// @notice Deposit USDC. Credits actual received (fee-on-transfer safe). @security pull-pattern, balance-before/after defense.
    function deposit(uint256 amount) external nonReentrant whenNotPaused {
        if (amount == 0) revert ZeroAmount();
        uint256 balanceBefore = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        uint256 actualReceived = usdc.balanceOf(address(this)) - balanceBefore;
        balances[msg.sender] += actualReceived;
        emit Deposited(msg.sender, actualReceived);
    }
    /// @notice Withdraw USDC. NEVER paused — users must always access funds. @security CEI pattern, msg.sender-only target.
    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 bal = balances[msg.sender];
        if (bal < amount) revert InsufficientBalance(msg.sender, amount, bal);
        balances[msg.sender] = bal - amount;
        usdc.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }
    /// @notice Cancel active duel after CANCEL_DELAY blocks. NEVER paused. @security participant-only, full escrow returned.
    function cancelDuel(uint256 duelId) external nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (msg.sender != duel.player1 && msg.sender != duel.player2) revert NotDuelParticipant(duelId, msg.sender);
        uint256 requiredBlock = duel.createdBlock + CANCEL_DELAY;
        if (block.number <= requiredBlock) revert CancelTooEarly(duelId, block.number, requiredBlock);
        duel.status = DuelStatus.CANCELLED;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;
        duel.vrfRequestHash = bytes32(0); // clear struct hygiene (chance duels); skill duels reqHash is already 0
        emit DuelCancelled(duelId);
    }
    /// @notice Emergency cancel by operator for stuck duels past `emergencyTimeoutBlocks`. Not paused. @security operator-only, timeout guard.
    function emergencyCancel(uint256 duelId) external onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (block.number < duel.createdBlock + emergencyTimeoutBlocks) revert EmergencyCancelTooEarly(duelId);
        duel.status = DuelStatus.CANCELLED;
        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        duel.vrfRequestHash = bytes32(0); // struct hygiene
        emit EmergencyCancelled(duelId, block.number - duel.createdBlock);
    }

    // ─── Operator Functions ─────────────────────────────────────────────
    /// @notice Cancel multiple duels that have passed CANCEL_DELAY. Max 50 per call. @security operator-only, atomic revert on any failure, CEI pattern per duel.
    function batchCancel(uint256[] calldata duelIds) external onlyRole(OPERATOR_ROLE) nonReentrant {
        uint256 len = duelIds.length;
        if (len == 0) revert ZeroAmount();
        if (len > 50) revert BatchTooLarge();
        for (uint256 i = 0; i < len; ++i) {
            uint256 duelId = duelIds[i];
            Duel storage duel = duels[duelId];
            if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
            uint256 requiredBlock = duel.createdBlock + CANCEL_DELAY;
            if (block.number <= requiredBlock) revert CancelTooEarly(duelId, block.number, requiredBlock);
            duel.status = DuelStatus.CANCELLED;
            inDuel[duel.player1] = false;
            inDuel[duel.player2] = false;
            balances[duel.player1] += duel.amount;
            balances[duel.player2] += duel.amount;
            totalEscrow -= duel.amount * 2;
            duel.vrfRequestHash = bytes32(0);
            emit DuelCancelled(duelId);
        }
    }
    /// @notice Create a duel between two players. Requests VRF for chance games. @security escrow from internal balances, inDuel guard, atomic check.
    function createDuel(address p1, address p2, uint8 gameType, uint8 tierId) external payable onlyRole(OPERATOR_ROLE) whenNotPaused nonReentrant {
        TierConfig memory tier = tiers[tierId];
        if (tier.amount == 0) revert InvalidTier(tierId);
        if (!tier.active) revert TierNotActive(tierId);
        if (p1 == address(0) || p2 == address(0)) revert ZeroAddress();
        if (p1 == p2) revert SelfDuel(p1);
        uint256 amount = tier.amount;
        if (balances[p1] < amount) revert InsufficientBalance(p1, amount, balances[p1]);
        if (balances[p2] < amount) revert InsufficientBalance(p2, amount, balances[p2]);
        if (inDuel[p1]) revert PlayerInDuel(p1);
        if (inDuel[p2]) revert PlayerInDuel(p2);
        balances[p1] -= amount; balances[p2] -= amount;
        inDuel[p1] = true; inDuel[p2] = true;
        totalEscrow += amount * 2;
        uint256 duelId = ++duelCounter;
        lastActiveDuelId[p1] = duelId; lastActiveDuelId[p2] = duelId;
        bytes32 reqHash;
        if (isSkillGameType[gameType]) {
            reqHash = bytes32(0);
        } else {
            uint256 gasPriceToFulfill = block.basefee + vrfGasPriceOffset; // L2 priority-floor compliance — see vrfGasPriceOffset NatSpec.
            reqHash = _requestRandomness(msg.value, VRF_CALLBACK_GAS_LIMIT, gasPriceToFulfill, address(this), msg.sender);
            vrfRequestToDuelId[reqHash] = duelId;
        }
        duels[duelId] = Duel({player1: p1, player2: p2, amount: amount, gameType: gameType, tier: tierId, status: DuelStatus.ACTIVE, createdBlock: block.number, vrfRequestHash: reqHash});
        emit DuelCreated(duelId, p1, p2, gameType, tierId, amount);
    }

    // ─── VRF Callback ───────────────────────────────────────────────────
    /// @notice VRF callback — resolves duel, distributes prize and fees. Late-callback safe. @security VRF-only (VRFConsumer), status==ACTIVE guard, pull-pattern fees, CEI: state+event before fee distribution (forward-defensive; `_distributeFee` is storage-only today).
    function _fulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) internal override nonReentrant {
        uint256 duelId = vrfRequestToDuelId[reqHash];
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) {
            // Late callback: free mapping + emit telemetry; invalid reqHashes (duelId 0) silent no-op.
            if (duelId != 0) {
                delete vrfRequestToDuelId[reqHash];
                emit LateVrfCallback(duelId, reqHash, duel.status);
            }
            return;
        }
        uint8 winner = IGameResolver(gameResolver).resolve(duel.gameType, randomSeed);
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
        delete vrfRequestToDuelId[reqHash];
        duel.vrfRequestHash = bytes32(0); // struct hygiene
        emit DuelResolved(duelId, winnerAddr, randomSeed, duel.gameType, prize, fee);
        if (fee > 0) _distributeFee(fee);
    }

    // ─── Skill Game Resolution ──────────────────────────────────────────
    /// @notice Resolve a skill-based duel with a winner determined off-chain. @security operator-only, status==ACTIVE guard, replayHash audit, tier-based fee.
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
    }

    /// @notice Resolve a skill-based duel as a draw. Returns full escrow, no fee. @security operator-only, replayHash required for audit.
    function resolveSkillDuelDraw(uint256 duelId, bytes32 replayHash) external onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (!isSkillGameType[duel.gameType]) revert NotSkillGame(duelId);
        if (replayHash == bytes32(0)) revert InvalidReplayHash();

        duel.status = DuelStatus.RESOLVED;
        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        duel.vrfRequestHash = bytes32(0); // defensive: same as resolveSkillDuel
        emit SkillDuelDraw(duelId, replayHash, duel.gameType);
    }

    // ─── Admin Functions ────────────────────────────────────────────────
    /// @notice Configure a tier's entry amount, fee, and active status.
    function setTier(uint8 tierId, uint256 amount, uint16 feeBps, bool active) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (tierId == 0) revert InvalidTier(tierId);
        if (feeBps > MAX_FEE_BPS) revert FeeBpsTooHigh(feeBps, MAX_FEE_BPS);
        tiers[tierId] = TierConfig({amount: amount, feeBps: feeBps, active: active});
        emit TierUpdated(tierId, amount, feeBps, active);
    }
    /// @notice Update GameResolver. Only call when no ACTIVE duels exist.
    function setGameResolver(address _resolver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_resolver == address(0)) revert ZeroAddress();
        address old = gameResolver;
        gameResolver = _resolver;
        emit GameResolverUpdated(old, _resolver);
    }

    /// @notice Update operations fee wallet (60%). RON/Treasury wallets are immutable.
    function setFeeReceiverOps(address _feeOps) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_feeOps == address(0)) revert ZeroAddress();
        address old = feeReceiverOps;
        feeReceiverOps = _feeOps;
        emit FeeReceiverOpsUpdated(old, _feeOps);
    }
    /// @notice Mark a game type as skill-based (operator) or VRF-based (chance).
    function setSkillGameType(uint8 gameType, bool isSkill) external onlyRole(DEFAULT_ADMIN_ROLE) {
        isSkillGameType[gameType] = isSkill;
        emit SkillGameTypeUpdated(gameType, isSkill);
    }

    /// @notice Tune the VRF priority-fee offset. Bounded `[1, 500 gwei]` to reject misconfigurations.
    function setVrfGasPriceOffset(uint256 newOffset) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newOffset == 0 || newOffset > 500 gwei) revert OffsetOutOfRange(newOffset, 1, 500 gwei);
        uint256 old = vrfGasPriceOffset; vrfGasPriceOffset = newOffset;
        emit VrfGasPriceOffsetUpdated(old, newOffset);
    }

    /// @notice Tune the worker-side VRF fee fallback. Bounded `[0.001, 1] RON` to reject dust/misconfigs.
    function setVrfFeeFallback(uint256 newFallback) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newFallback < MIN_VRF_FEE_FALLBACK || newFallback > MAX_VRF_FEE_FALLBACK) revert FallbackOutOfRange(newFallback, MIN_VRF_FEE_FALLBACK, MAX_VRF_FEE_FALLBACK);
        uint256 old = vrfFeeFallback; vrfFeeFallback = newFallback;
        emit VrfFeeFallbackUpdated(old, newFallback, msg.sender);
    }

    /// @notice Tune `emergencyCancel` timeout. Bounded `[75, 6000]` blocks (150s..~3.3h @ 2s/block).
    function setEmergencyTimeoutBlocks(uint256 newValue) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newValue < MIN_EMERGENCY_TIMEOUT || newValue > MAX_EMERGENCY_TIMEOUT) revert EmergencyTimeoutOutOfRange(newValue, MIN_EMERGENCY_TIMEOUT, MAX_EMERGENCY_TIMEOUT);
        uint256 old = emergencyTimeoutBlocks; emergencyTimeoutBlocks = newValue;
        emit EmergencyTimeoutUpdated(old, newValue, msg.sender);
    }

    /// @notice Recover stale `inDuel[player]=true` for a terminal duel. @security replay-safe via lastActiveDuelId guard (engram #1566); admin cannot abuse to unlock a player mid-ACTIVE-duel.
    function forceClearInDuel(address player, uint256 expectedDuelId) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!inDuel[player]) revert ForceClearNotInDuel(player);
        if (expectedDuelId == 0 || expectedDuelId > duelCounter) revert ForceClearInvalidDuelId(expectedDuelId);
        uint256 trackedId = lastActiveDuelId[player];
        if (trackedId != 0 && trackedId != expectedDuelId) revert ForceClearInvalidDuelId(expectedDuelId);
        Duel storage duel = duels[expectedDuelId];
        if (duel.player1 != player && duel.player2 != player) revert ForceClearPlayerNotParticipant(player, expectedDuelId);
        if (duel.status == DuelStatus.ACTIVE) revert ForceClearDuelStillActive(expectedDuelId);
        inDuel[player] = false;
        emit PlayerInDuelForceCleared(player, expectedDuelId, msg.sender);
    }

    /// @notice Pause deposit and createDuel. withdraw/cancelDuel remain active.
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) { _pause(); }
    /// @notice Unpause deposit and createDuel.
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) { _unpause(); }

    // ─── Internal ───────────────────────────────────────────────────────
    /// @dev Accumulate fee: 20% RON, 20% Treasury, 60% Ops (remainder avoids rounding loss).
    function _distributeFee(uint256 fee) internal {
        uint256 feeRON = (fee * 2_000) / 10_000;
        uint256 feeTreasury = feeRON;
        uint256 feeOps = fee - feeRON - feeTreasury;
        accumulatedFees[feeReceiverRON] += feeRON; emit FeesAccumulated(feeReceiverRON, feeRON);
        accumulatedFees[feeReceiverTreasury] += feeTreasury; emit FeesAccumulated(feeReceiverTreasury, feeTreasury);
        accumulatedFees[feeReceiverOps] += feeOps; emit FeesAccumulated(feeReceiverOps, feeOps);
    }

    /// @notice Claim accumulated fees for a receiver wallet. Anyone can trigger. @security fee-receiver-only target, CEI pull pattern, blacklist-safe.
    function claimFees(address receiver) external nonReentrant {
        uint256 amount = accumulatedFees[receiver];
        if (amount == 0) revert ZeroAmount();
        accumulatedFees[receiver] = 0;
        usdc.safeTransfer(receiver, amount);
        emit FeesClaimed(receiver, amount);
    }

    /// @dev UUPS upgrade authorization — admin (Gnosis Safe) only.
    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    /// @notice Accept RON (VRF refunds). @security emit-only handler, no storage writes, no external calls.
    receive() external payable { emit RonReceived(msg.sender, msg.value); }
}
