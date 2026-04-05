// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {VRFConsumer} from "./vendor/VRFConsumer.sol";
import {IGameResolver} from "./interfaces/IGameResolver.sol";

/**
 * @title CryptoDuelsVault
 * @author CryptoDuels
 * @notice Custodial vault for P2P duels on Ronin. Manages deposits, escrows,
 *         VRF-based game resolution, and fee distribution.
 * @dev UUPS upgradeable via hardhat-deploy. VRF coordinator is immutable
 *      (set in constructor). Fee wallets for RON and Treasury are immutable
 *      (set in initialize). Only feeReceiverOps is mutable.
 *
 *      Security invariants (must ALWAYS hold):
 *        1. sum(balances[]) + totalEscrow + sum(accumulatedFees[]) == USDC.balanceOf(this)
 *        2. A player cannot be in two duels simultaneously (inDuel mapping)
 *        3. Only VRF coordinator can resolve duels
 *        4. Fee never exceeds configured bps
 *        5. withdraw() and cancelDuel() MUST work during pause
 */
contract CryptoDuelsVault is
    UUPSUpgradeable,
    PausableUpgradeable,
    ReentrancyGuard,
    AccessControlUpgradeable,
    VRFConsumer
{
    using SafeERC20 for IERC20;

    // ─── Roles ──────────────────────────────────────────────────────────

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");

    // ─── Constants ──────────────────────────────────────────────────────

    /// @notice Blocks to wait before a duel can be cancelled (~5 min on Ronin).
    uint256 public constant CANCEL_DELAY = 100;

    /// @notice Blocks before operator can emergency-cancel a stuck duel (~15 min on Ronin).
    uint256 public constant EMERGENCY_TIMEOUT = 300;

    /// @notice Maximum fee in basis points (10% hard cap).
    uint16 public constant MAX_FEE_BPS = 1000;

    /// @notice VRF callback gas budget.
    uint256 private constant VRF_CALLBACK_GAS_LIMIT = 500_000;

    // ─── Enums & Structs ────────────────────────────────────────────────

    enum DuelStatus {
        NONE,
        ACTIVE,
        RESOLVED,
        CANCELLED
    }

    struct TierConfig {
        uint256 amount;
        uint16 feeBps;
        bool active;
    }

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

    /// @notice Immutable fee wallet: 20% for RON governance.
    address public feeReceiverRON;
    /// @notice Immutable fee wallet: 20% for treasury.
    address public feeReceiverTreasury;
    /// @notice Mutable fee wallet: 60% for operations.
    address public feeReceiverOps;

    uint256 public duelCounter;

    mapping(address => uint256) public balances;
    mapping(uint256 => Duel) public duels;
    mapping(bytes32 => uint256) public vrfRequestToDuelId;
    mapping(uint8 => TierConfig) public tiers;
    mapping(address => bool) public inDuel;

    /// @notice Total USDC held in active duel escrows.
    uint256 public totalEscrow;

    /// @notice Accumulated fees per receiver (pull pattern to prevent blacklist DoS).
    mapping(address => uint256) public accumulatedFees;

    /// @notice Whether a game type is resolved by the operator (skill) vs VRF (chance).
    mapping(uint8 => bool) public isSkillGameType;

    /// @dev Reserved storage for future upgrades.
    uint256[38] private __gap;

    // ─── Events ─────────────────────────────────────────────────────────

    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event DuelCreated(
        uint256 indexed duelId,
        address indexed player1,
        address indexed player2,
        uint8 gameType,
        uint8 tier,
        uint256 amount
    );
    event DuelResolved(
        uint256 indexed duelId,
        address indexed winner,
        uint256 seed,
        uint8 gameType,
        uint256 prize,
        uint256 fee
    );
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

    // ─── Constructor (implementation only) ──────────────────────────────

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) VRFConsumer(_vrfCoordinator) {
        _disableInitializers();
    }

    // ─── Initializer ────────────────────────────────────────────────────

    /**
     * @notice Initialize the vault proxy. Called once after deploy.
     * @param _owner Admin (DEFAULT_ADMIN_ROLE). Should be a Gnosis Safe.
     * @param _operator Backend wallet that calls createDuel.
     * @param _feeRON 20% fee wallet (IMMUTABLE after init).
     * @param _feeTreasury 20% fee wallet (IMMUTABLE after init).
     * @param _feeOps 60% fee wallet (mutable by admin).
     * @param _gameResolver Address of the GameResolver contract.
     * @param _usdc Address of the USDC token on Ronin.
     */
    function initialize(
        address _owner,
        address _operator,
        address _feeRON,
        address _feeTreasury,
        address _feeOps,
        address _gameResolver,
        address _usdc
    ) external initializer {
        if (_owner == address(0)) revert ZeroAddress();
        if (_operator == address(0)) revert ZeroAddress();
        if (_feeRON == address(0)) revert ZeroAddress();
        if (_feeTreasury == address(0)) revert ZeroAddress();
        if (_feeOps == address(0)) revert ZeroAddress();
        if (_gameResolver == address(0)) revert ZeroAddress();
        if (_usdc == address(0)) revert ZeroAddress();

        __Pausable_init();
        __AccessControl_init();

        _grantRole(DEFAULT_ADMIN_ROLE, _owner);
        _grantRole(OPERATOR_ROLE, _operator);

        feeReceiverRON = _feeRON;
        feeReceiverTreasury = _feeTreasury;
        feeReceiverOps = _feeOps;
        gameResolver = _gameResolver;
        usdc = IERC20(_usdc);
    }

    // ─── Player Functions ───────────────────────────────────────────────

    /**
     * @notice Deposit USDC into the vault. Caller's balance is credited.
     * @dev Uses balance-before/after pattern as defense against fee-on-transfer
     *      tokens. Credits actual received amount, not requested amount.
     *      Caller must approve this contract for at least `amount` first.
     * @param amount Amount of USDC (6 decimals) to deposit.
     */
    function deposit(uint256 amount) external nonReentrant whenNotPaused {
        if (amount == 0) revert ZeroAmount();

        // CEI: interaction first to get actual received amount (fee-on-transfer defense)
        uint256 balanceBefore = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        uint256 actualReceived = usdc.balanceOf(address(this)) - balanceBefore;

        // Effect: credit actual received, not requested amount
        balances[msg.sender] += actualReceived;

        emit Deposited(msg.sender, actualReceived);
    }

    /**
     * @notice Withdraw USDC from the vault to caller's wallet.
     * @dev NEVER paused — users must always access their funds.
     * @param amount Amount of USDC (6 decimals) to withdraw.
     */
    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 bal = balances[msg.sender];
        if (bal < amount) revert InsufficientBalance(msg.sender, amount, bal);

        // Effects before interactions (CEI)
        balances[msg.sender] = bal - amount;

        // Interaction
        usdc.safeTransfer(msg.sender, amount);

        emit Withdrawn(msg.sender, amount);
    }

    /**
     * @notice Cancel an active duel after CANCEL_DELAY blocks.
     * @dev NEVER paused — players must always recover their funds.
     *      Only callable by duel participants. Returns escrow to both players.
     * @param duelId The duel to cancel.
     */
    function cancelDuel(uint256 duelId) external nonReentrant {
        Duel storage duel = duels[duelId];

        if (duel.status != DuelStatus.ACTIVE) {
            revert DuelNotActive(duelId, duel.status);
        }
        if (msg.sender != duel.player1 && msg.sender != duel.player2) {
            revert NotDuelParticipant(duelId, msg.sender);
        }

        uint256 requiredBlock = duel.createdBlock + CANCEL_DELAY;
        if (block.number <= requiredBlock) {
            revert CancelTooEarly(duelId, block.number, requiredBlock);
        }

        // Effects
        duel.status = DuelStatus.CANCELLED;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;

        emit DuelCancelled(duelId);
    }

    /**
     * @notice Emergency cancel by operator for stuck duels past timeout.
     * @dev Returns escrow to both players. No fee collected. Not affected by pause.
     * @param duelId The duel to cancel.
     */
    function emergencyCancel(uint256 duelId) external onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (block.number < duel.createdBlock + EMERGENCY_TIMEOUT) revert EmergencyCancelTooEarly(duelId);

        duel.status = DuelStatus.CANCELLED;

        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;

        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;

        emit EmergencyCancelled(duelId, block.number - duel.createdBlock);
    }

    // ─── Operator Functions ─────────────────────────────────────────────

    /**
     * @notice Create a duel between two players. Requests VRF for resolution.
     * @dev Only callable by OPERATOR_ROLE. Atomically re-verifies balances on-chain.
     *      msg.value is forwarded to the VRF coordinator as payment.
     * @param p1 Player 1 address.
     * @param p2 Player 2 address.
     * @param gameType Game type ID (0=CoinFlip, 1=Dice, 2=HigherLower).
     * @param tierId Tier ID for entry amount and fee.
     */
    function createDuel(
        address p1,
        address p2,
        uint8 gameType,
        uint8 tierId
    ) external payable onlyRole(OPERATOR_ROLE) whenNotPaused nonReentrant {
        TierConfig memory tier = tiers[tierId];
        if (tier.amount == 0) revert InvalidTier(tierId);
        if (!tier.active) revert TierNotActive(tierId);
        if (p1 == address(0) || p2 == address(0)) revert ZeroAddress();
        if (p1 == p2) revert SelfDuel(p1);

        // Atomic balance verification
        uint256 amount = tier.amount;
        if (balances[p1] < amount) revert InsufficientBalance(p1, amount, balances[p1]);
        if (balances[p2] < amount) revert InsufficientBalance(p2, amount, balances[p2]);

        // inDuel guard: prevent simultaneous duels
        if (inDuel[p1]) revert PlayerInDuel(p1);
        if (inDuel[p2]) revert PlayerInDuel(p2);

        // Effects: move funds to escrow
        balances[p1] -= amount;
        balances[p2] -= amount;
        inDuel[p1] = true;
        inDuel[p2] = true;
        totalEscrow += amount * 2;

        uint256 duelId = ++duelCounter;

        bytes32 reqHash;

        if (isSkillGameType[gameType]) {
            // Skill game: no VRF needed, operator resolves via resolveSkillDuel
            reqHash = bytes32(0);
        } else {
            // Chance game: request VRF for random resolution
            uint256 gasPriceToFulfill = block.basefee * 2 + 20 gwei;
            reqHash = _requestRandomness(
                msg.value,
                VRF_CALLBACK_GAS_LIMIT,
                gasPriceToFulfill,
                address(this), // consumer: vault receives the VRF callback
                msg.sender     // refund unused RON to operator
            );
            vrfRequestToDuelId[reqHash] = duelId;
        }

        // Store duel
        duels[duelId] = Duel({
            player1: p1,
            player2: p2,
            amount: amount,
            gameType: gameType,
            tier: tierId,
            status: DuelStatus.ACTIVE,
            createdBlock: block.number,
            vrfRequestHash: reqHash
        });

        emit DuelCreated(duelId, p1, p2, gameType, tierId, amount);
    }

    // ─── VRF Callback ───────────────────────────────────────────────────

    /**
     * @notice Called by VRF coordinator via rawFulfillRandomSeed.
     * @dev Resolves the duel, distributes prize and fees.
     *      If duel was already cancelled, silently returns (late callback safe).
     */
    function _fulfillRandomSeed(
        bytes32 reqHash,
        uint256 randomSeed
    ) internal override nonReentrant {
        uint256 duelId = vrfRequestToDuelId[reqHash];
        Duel storage duel = duels[duelId];

        // Late callback protection: if cancelled, do nothing
        if (duel.status != DuelStatus.ACTIVE) return;

        // Resolve game
        uint8 winner = IGameResolver(gameResolver).resolve(duel.gameType, randomSeed);

        // Calculate fee and prize
        TierConfig memory tier = tiers[duel.tier];
        uint256 pot = duel.amount * 2;
        uint256 fee = (pot * tier.feeBps) / 10_000;
        uint256 prize = pot - fee;

        // Effects: update state before fee accumulation
        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        duel.status = DuelStatus.RESOLVED;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        balances[winnerAddr] += prize;
        totalEscrow -= pot;

        // Interactions: distribute fees to 3 wallets
        if (fee > 0) {
            _distributeFee(fee);
        }

        emit DuelResolved(duelId, winnerAddr, randomSeed, duel.gameType, prize, fee);
    }

    // ─── Skill Game Resolution ──────────────────────────────────────────

    /**
     * @notice Resolve a skill-based duel with a winner determined off-chain.
     * @dev Only callable by OPERATOR_ROLE. NOT paused — operator must resolve
     *      in-flight duels during pause. Uses tier-based fee like VRF resolution.
     * @param duelId The duel to resolve.
     * @param winner 1 for player1, 2 for player2.
     * @param replayHash Hash of the game replay for audit trail.
     */
    function resolveSkillDuel(
        uint256 duelId,
        uint8 winner,
        bytes32 replayHash
    ) external onlyRole(OPERATOR_ROLE) nonReentrant {
        // Checks
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (!isSkillGameType[duel.gameType]) revert NotSkillGame(duelId);
        if (winner != 1 && winner != 2) revert InvalidWinner(winner);
        if (replayHash == bytes32(0)) revert InvalidReplayHash();

        // Effects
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

        // Interactions
        if (fee > 0) {
            _distributeFee(fee);
        }

        emit SkillDuelResolved(duelId, winnerAddr, replayHash, duel.gameType, prize, fee);
    }

    /**
     * @notice Resolve a skill-based duel as a draw. Returns full escrow, no fee.
     * @dev Only callable by OPERATOR_ROLE. NOT paused — operator must resolve
     *      in-flight duels during pause.
     * @param duelId The duel to resolve as draw.
     * @param replayHash Hash of the game replay for audit trail.
     */
    function resolveSkillDuelDraw(
        uint256 duelId,
        bytes32 replayHash
    ) external onlyRole(OPERATOR_ROLE) nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (!isSkillGameType[duel.gameType]) revert NotSkillGame(duelId);
        if (replayHash == bytes32(0)) revert InvalidReplayHash();

        duel.status = DuelStatus.RESOLVED;

        // Return full escrow to both players — no fee on draw
        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;

        emit SkillDuelDraw(duelId, replayHash, duel.gameType);
    }

    // ─── Admin Functions ────────────────────────────────────────────────

    /**
     * @notice Configure a tier's entry amount, fee, and active status.
     * @param tierId Tier identifier (1-255).
     * @param amount Entry amount in USDC (6 decimals).
     * @param feeBps Fee in basis points (max MAX_FEE_BPS).
     * @param active Whether the tier accepts new duels.
     */
    function setTier(
        uint8 tierId,
        uint256 amount,
        uint16 feeBps,
        bool active
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (tierId == 0) revert InvalidTier(tierId);
        if (feeBps > MAX_FEE_BPS) revert FeeBpsTooHigh(feeBps, MAX_FEE_BPS);

        tiers[tierId] = TierConfig({amount: amount, feeBps: feeBps, active: active});

        emit TierUpdated(tierId, amount, feeBps, active);
    }

    /**
     * @notice Update the GameResolver address.
     * @dev Only call when no ACTIVE duels exist. New resolver applies to future duels.
     */
    function setGameResolver(address _resolver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_resolver == address(0)) revert ZeroAddress();
        address old = gameResolver;
        gameResolver = _resolver;
        emit GameResolverUpdated(old, _resolver);
    }

    /**
     * @notice Update the operations fee wallet (60%).
     * @dev feeReceiverRON and feeReceiverTreasury are IMMUTABLE.
     */
    function setFeeReceiverOps(address _feeOps) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_feeOps == address(0)) revert ZeroAddress();
        address old = feeReceiverOps;
        feeReceiverOps = _feeOps;
        emit FeeReceiverOpsUpdated(old, _feeOps);
    }

    /**
     * @notice Mark a game type as skill-based (operator-resolved) or VRF-based.
     * @param gameType Game type ID.
     * @param isSkill True for skill games (Chess, Pong), false for VRF games.
     */
    function setSkillGameType(uint8 gameType, bool isSkill) external onlyRole(DEFAULT_ADMIN_ROLE) {
        isSkillGameType[gameType] = isSkill;
        emit SkillGameTypeUpdated(gameType, isSkill);
    }

    /// @notice Pause deposit and createDuel. withdraw and cancelDuel remain active.
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    /// @notice Unpause deposit and createDuel.
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // ─── Internal ───────────────────────────────────────────────────────

    /**
     * @notice Accumulate fee for 3 wallets: 20% RON, 20% Treasury, 60% Ops.
     * @dev Uses pull pattern — fees are accumulated, not transferred during resolution.
     *      This prevents a blacklisted fee wallet from blocking duel resolution.
     *      Uses remainder for Ops to avoid rounding loss.
     */
    function _distributeFee(uint256 fee) internal {
        uint256 feeRON = (fee * 2_000) / 10_000;
        uint256 feeTreasury = (fee * 2_000) / 10_000;
        uint256 feeOps = fee - feeRON - feeTreasury; // remainder = 60%

        accumulatedFees[feeReceiverRON] += feeRON;
        accumulatedFees[feeReceiverTreasury] += feeTreasury;
        accumulatedFees[feeReceiverOps] += feeOps;

        emit FeesAccumulated(feeReceiverRON, feeRON);
        emit FeesAccumulated(feeReceiverTreasury, feeTreasury);
        emit FeesAccumulated(feeReceiverOps, feeOps);
    }

    /**
     * @notice Claim accumulated fees for a receiver wallet.
     * @dev Anyone can trigger the claim for any receiver. Pull pattern ensures
     *      a blacklisted receiver doesn't block other operations.
     * @param receiver The fee receiver address to claim for.
     */
    function claimFees(address receiver) external nonReentrant {
        uint256 amount = accumulatedFees[receiver];
        if (amount == 0) revert ZeroAmount();

        // Effects before interactions (CEI)
        accumulatedFees[receiver] = 0;

        // Interaction
        usdc.safeTransfer(receiver, amount);

        emit FeesClaimed(receiver, amount);
    }

    /// @dev UUPS upgrade authorization. Only admin (Gnosis Safe) can upgrade.
    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    /// @notice Accept RON deposits (for VRF refunds from coordinator).
    receive() external payable {}
}
