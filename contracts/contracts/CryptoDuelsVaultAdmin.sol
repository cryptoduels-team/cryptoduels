// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title CryptoDuelsVaultAdmin
 * @author CryptoDuels
 * @notice Abstract admin base for CryptoDuelsVault — configuration, timelock, and
 *         pause functions (all DEFAULT_ADMIN_ROLE).
 * @dev STORAGE LAYOUT CONTRACT (UUPS): this base is the FIRST parent in
 *      CryptoDuelsVault's linearization and declares ALL sequential storage
 *      (slots 0-22) in the exact baseline order. The OZ v5 upgradeable bases
 *      use ERC-7201 namespaced storage (zero linear slots), so the child adds
 *      no slots and the layout stays byte-identical across upgrades — verified
 *      by `pnpm storage:check` against `storage-layouts/CryptoDuelsVault.baseline.json`.
 */
abstract contract CryptoDuelsVaultAdmin is AccessControlUpgradeable, PausableUpgradeable, UUPSUpgradeable {
    // ─── Admin Constants ───────────────────────────────────────────────
    uint16 public constant MAX_FEE_BPS = 1000;                 // 10% hard cap
    uint256 private constant MIN_EMERGENCY_TIMEOUT = 75;       // 150s @ 2s = 1.25× max game duration — floor vs operator-compromise abuse
    uint256 private constant MAX_EMERGENCY_TIMEOUT = 6000;     // ceiling preserves prior safety budget
    uint256 internal constant MIN_VRF_FEE_FALLBACK = 0.001 ether; // 0.001 RON floor — prevents dust misconfig
    uint256 internal constant MAX_VRF_FEE_FALLBACK = 1 ether;     // 1 RON ceiling — operational sanity bound
    uint256 public constant MIN_UPGRADE_DELAY = 0; // 0 = testnet
    uint256 public constant MAX_UPGRADE_DELAY = 30 days;
    uint256 internal constant MAX_DUEL_EXPIRATION_BLOCKS = 30 days; // ceiling — far above any sane SLA
    /// @dev Floor for a non-zero expiration window: 300 blocks = 10 minutes at the
    ///      measured 2.000 s/block of Ronin and Saigon. This IS the player-facing
    ///      VRF SLA: a healthy callback lands in seconds, so 10 minutes is ~10x
    ///      headroom, and anything shorter starts to race a healthy resolution for
    ///      instant duels (the admin-induced variant of the zero-window drain).
    ///      Consequence to keep in mind: the commit-to-future-block fallback needs
    ///      ~800 blocks to complete, so an operator who wants that path operative
    ///      must raise the window to >= 900. At the 300 floor the fallback cannot
    ///      finish before expiration — a deliberate trade: a guaranteed refund
    ///      beats an opportunistic win that depends on someone acting. 0 stays
    ///      allowed at any time (expiration disabled).
    uint256 internal constant MIN_DUEL_EXPIRATION_BLOCKS = 300;
    /// @dev Hard ceiling for the refund bounty: 0.5 USDC. Tier 1 holds a 10 USDC
    ///      pot, so even the ceiling leaves 95% refundable after the entry fee.
    uint256 internal constant MAX_EXPIRATION_BOUNTY = 500_000;

    // ─── Enums & Structs ────────────────────────────────────────────────
    enum DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED, EXPIRED }
    struct TierConfig { uint256 amount; uint16 feeBps; bool active; }

    /// @notice One queue entry per player (ADR-0036). A player expresses a tier
    ///         and a game type, never an opponent.
    struct QueueEntry {
        uint96 amount;   // stake locked from balances
        uint64 expiresAt;// unix seconds; 0 means no entry
        uint8 tier;      // tierId the stake belongs to
        uint8 gameType;  // game the player wants to play
    }
    /// @notice Represents a pending duel offer from a single player.
    struct DuelIntent {
        address player1;
        uint96 amount;      // tier entry amount — packed right after player1 (20+12=32)
        uint64 expiresAt;   // block.timestamp + INTENT_TTL
        uint8 tier;         // tier ID (0 = unset / invalid)
        uint8 gameType;     // game type (0=CoinFlip,1=Dice,2=HigherLower,5=RPS)
        bool open;          // false = cancelled/expired
        uint8 skillAtCreation; // 0 = legacy (read the mapping), 1 = chance, 2 = skill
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
        uint256 drawSeed;      // VRF seed, stored for skill duels until the game ends
        bool drawSeedStored;   // true once the callback stored the seed above
        uint16 feeBpsAtMatch;  // commission the players matched on; 0 = legacy duel
        uint8 skillAtMatch;    // 0 = legacy duel, 1 = chance, 2 = skill
        // The commission is a term of the match, not a setting. Reading it from
        // the tier table at settlement let an admin change the rate inside a
        // duel's lifetime — including inside the ten-minute refund window — and
        // change what a player already agreed to.
        //
        // The same reasoning applies to the skill/chance classification, and it
        // was learned the same way. Whether a duel is skill decides if it needs an
        // oracle and who may cancel it. Before this field existed, eleven places
        // read that mapping and nine of them decided something mid-duel, so a flip
        // could change the terms of a live duel or leave a skill duel with no
        // resolution path at all. Past tense on purpose: what remains today is one
        // read at creation and the legacy fallback below.
    }

    /// The commission this duel was matched on. Duels created before the field
    /// existed carry 0 and fall back to the tier table; everything else reads the
    /// snapshot, so a config change cannot rewrite a live duel's terms.
    function _matchedFeeBps(Duel storage duel) internal view returns (uint256) {
        uint16 snapshot = duel.feeBpsAtMatch;
        return snapshot == 0 ? tiers[duel.tier].feeBps : snapshot;
    }

    uint8 internal constant SKILL_UNSET = 0;
    uint8 internal constant SKILL_CHANCE = 1;
    uint8 internal constant SKILL_TRUE = 2;

    function _skillSnapshot(uint8 gameType) internal view returns (uint8) {
        return isSkillGameType[gameType] ? SKILL_TRUE : SKILL_CHANCE;
    }

    /**
     * Whether a frozen classification means "skill", falling back to the live
     * mapping only for the legacy sentinel.
     */
    function _isSkillClassification(uint8 snapshot, uint8 gameType) internal view returns (bool) {
        if (snapshot == SKILL_UNSET) return isSkillGameType[gameType];
        return snapshot == SKILL_TRUE;
    }

    /**
     * Whether this duel is a skill duel, decided when it was created.
     *
     * Duels created before skillAtMatch existed carry 0; for those the mapping is
     * the only answer available. Everything else reads the snapshot, so flipping
     * the configuration cannot take a live duel's resolution path away.
     */
    function _isSkillDuel(Duel storage duel) internal view returns (bool) {
        return _isSkillClassification(duel.skillAtMatch, duel.gameType);
    }

    /** Same rule for an intent, whose classification is frozen when it is opened. */
    function _isSkillIntent(DuelIntent storage intent) internal view returns (bool) {
        return _isSkillClassification(intent.skillAtCreation, intent.gameType);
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
    /// @notice Number of currently active duels — gates upgrades, GameResolver changes, and config changes.
    uint256 public activeDuelCount;
    /// @notice Timelock delay for UUPS upgrades — admin must wait `upgradeDelay` seconds after schedule.
    uint256 public upgradeDelay;
    /// @notice block.timestamp at which `pendingUpgradeImpl` may be executed (scheduleAt + upgradeDelay).
    uint256 public nextScheduledUpgrade;
    /// @notice Implementation address waiting for timelock to expire.
    address public pendingUpgradeImpl;
    /// @notice Per-duel target block for the commit-to-future-block fallback.
    ///         0 = not announced. Appended BEFORE the gap with __gap shrunk
    ///         30→29 in the V8 upgrade (2026-10-11) — slot-compatible.
    mapping(uint256 => uint256) public fallbackRevealAt;
    /// @notice Duel expiration window (in blocks) — ACTIVE duels past createdBlock + this value may be expired by anyone. Admin-tunable [0, 30 days]; 0 disables expiration (safe pre-seeding state). Defaults to 300 (10 min @ 2 s) in initialize and reinitializeV9.
    ///         Appended BEFORE the gap with __gap shrunk 29→28 in the V9 upgrade
    ///         (2026-11-26) — same slot-compatible pattern as fallbackRevealAt (V8):
    ///         the inserted slot was a never-written gap entry (always zero) on
    ///         already-deployed proxies, and reinitializeV9 seeds it.
    uint256 public duelExpirationBlocks;
    /// @notice Maps intent IDs to their DuelIntent data.
    mapping(uint256 => DuelIntent) internal _duelIntents;
    /// @notice Next intent counter — monotonically increasing, 0-based (first id is 0).
    uint256 internal _nextIntentId;
    /// @notice Open intent count per player (only `open` intents count).
    mapping(address => uint8) internal _openIntentCount;
    /// @notice One-way switch: when true, `createDuel` reverts with `OperatorDuelCreationDisabled`.
    ///        Set by DEFAULT_ADMIN_ROLE to retire the operator's ability to create duels
    ///        before the player-funded AA layer lands. Deliberately no re-enable function.
    bool public operatorDuelCreationDisabled;
    /// @notice USDC (6 decimals) paid to whoever calls `expireDuel` after the
    ///         deadline. The platform never funds stuck duels: this bounty comes
    ///         out of the escrowed pot and covers the caller's gas with margin.
    ///         Bounded by MAX_EXPIRATION_BOUNTY so it can never eat a pot.
    ///         Appended BEFORE the gap with __gap shrunk 28→27 (V12).
    uint256 public expirationBounty;
    /// @notice Per-player queue entry (ADR-0036). Declared here, before the gap,
    ///         because this is where the vault stops growing: a field added to an
    ///         intermediate base would shift the gap and break upgrade safety.
    ///         Appended BEFORE the gap with __gap shrunk 22→21 (V13).
    mapping(address => QueueEntry) internal _queue;
    uint256[21] private __gap;

    // ─── Admin Events ───────────────────────────────────────────────────
    event GameResolverUpdated(address indexed oldResolver, address indexed newResolver);
    event FeeReceiverOpsUpdated(address indexed oldReceiver, address indexed newReceiver);
    event TierUpdated(uint8 indexed tierId, uint256 amount, uint16 feeBps, bool active);
    event SkillGameTypeUpdated(uint8 indexed gameType, bool isSkill);
    event VrfGasPriceOffsetUpdated(uint256 oldOffset, uint256 newOffset);
    event PlayerInDuelForceCleared(address indexed player, uint256 indexed expectedDuelId, address indexed admin);
    event EmergencyTimeoutUpdated(uint256 oldValue, uint256 newValue, address indexed admin);
    event VrfFeeFallbackUpdated(uint256 oldFallback, uint256 newFallback, address indexed admin);
    event UpgradeScheduled(address indexed newImpl, uint256 executeAt);
    event UpgradeCancelled(address indexed previouslyScheduledImpl, uint256 cancelledAt);
    event DuelSeedStored(uint256 indexed duelId, uint256 seed);
    event DuelSeedRequested(uint256 indexed duelId, bytes32 requestHash);
    event SkillDuelDrawDecided(uint256 indexed duelId, uint8 winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee, uint256 seed);
    event DuelExpired(uint256 indexed duelId);
    /// @notice Emitted on a permissionless refund. The bounty is what makes the
    ///         refund self-funding: the caller who pays the gas keeps it.
    event DuelRefunded(
        uint256 indexed duelId,
        address indexed caller,
        uint256 player1Refund,
        uint256 player2Refund,
        uint256 feeKept,
        uint256 bounty
    );
    event ExpirationBountyUpdated(uint256 oldBounty, uint256 newBounty, address indexed admin);
    event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tier, uint256 amount);
    event DuelExpirationBlocksUpdated(uint256 oldValue, uint256 newValue, address indexed admin);
    event OperatorDuelCreationDisabled(address indexed admin);

    // ─── Duel Intent Events ─────────────────────────────────────────────
    event DuelIntentCreated(uint256 indexed intentId, address indexed player, uint8 gameType, uint8 tier, uint256 amount, uint64 expiresAt);
    event DuelIntentCancelled(uint256 indexed intentId);
    event DuelIntentExpired(uint256 indexed intentId);

    // ─── Admin Errors ───────────────────────────────────────────────────
    error ZeroAddress();
    error InvalidTier(uint8 tier);
    error FeeBpsTooHigh(uint16 feeBps, uint16 maxFeeBps);
    error OffsetOutOfRange(uint256 provided, uint256 minAllowed, uint256 maxAllowed);
    error FallbackOutOfRange(uint256 provided, uint256 minAllowed, uint256 maxAllowed);
    error ForceClearNotInDuel(address player);
    error ForceClearInvalidDuelId(uint256 duelId);
    error ForceClearPlayerNotParticipant(address player, uint256 duelId);
    error ForceClearDuelStillActive(uint256 duelId);
    error EmergencyTimeoutOutOfRange(uint256 provided, uint256 minAllowed, uint256 maxAllowed);
    error ActiveDuelsExist();
    error UpgradeDelayNotMet(uint256 current, uint256 required);
    error UpgradeNotScheduled();
    error UpgradeDelayExceedsMax(uint256 provided, uint256 maxAllowed);
    error DrawSeedNotAvailable(uint256 duelId);
    error DrawSeedAlreadyStored(uint256 duelId);
    error DrawSeedAlreadyRequested(uint256 duelId);
    error DuelExpirationOutOfRange(uint256 provided, uint256 minAllowed, uint256 maxAllowed);
    /// @notice The refund bounty asked for exceeds the hard ceiling.
    error ExpirationBountyOutOfRange(uint256 bounty, uint256 max);
    error OperatorDuelCreationDisabledError();

    // ─── Duel Intent Errors ─────────────────────────────────────────────
    error IntentNotOpen();
    error IntentNotExpired();
    error IntentExpired();
    error TooManyOpenIntents(uint8 current, uint8 max);
    error NotIntentOwner();
    error InvalidGameType(uint8 gameType);
    error AmountTooLarge(uint256 amount);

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
        if (activeDuelCount > 0) revert ActiveDuelsExist();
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

    /// @notice Tune the duel expiration window. Bounded: `0` disables expiration
    ///     entirely (expireDuel reverts DuelExpirationNotSeeded — the safe pre-seeding
    ///     state); non-zero must be `>= MIN_DUEL_EXPIRATION_BLOCKS` (300 blocks = 10 min,
    ///     the player-facing VRF SLA) and `<= 30 days`. Only DEFAULT_ADMIN_ROLE.
    /// @notice Tune the refund bounty paid to whoever expires a duel.
    ///     Bounded to `MAX_EXPIRATION_BOUNTY` (0.5 USDC) so a misconfiguration can
    ///     never consume a pot; `0` disables the incentive (the refund then relies
    ///     on altruism, which is not a plan). Only DEFAULT_ADMIN_ROLE.
    function setExpirationBounty(uint256 newBounty) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newBounty > MAX_EXPIRATION_BOUNTY) revert ExpirationBountyOutOfRange(newBounty, MAX_EXPIRATION_BOUNTY);
        uint256 old = expirationBounty;
        expirationBounty = newBounty;
        emit ExpirationBountyUpdated(old, newBounty, msg.sender);
    }

    function setDuelExpirationBlocks(uint256 newValue) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newValue != 0 && (newValue < MIN_DUEL_EXPIRATION_BLOCKS || newValue > MAX_DUEL_EXPIRATION_BLOCKS))
            revert DuelExpirationOutOfRange(newValue, MIN_DUEL_EXPIRATION_BLOCKS, MAX_DUEL_EXPIRATION_BLOCKS);
        uint256 old = duelExpirationBlocks; duelExpirationBlocks = newValue;
        emit DuelExpirationBlocksUpdated(old, newValue, msg.sender);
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

    /// @notice Permanently disable the operator's ability to create duels.
    ///        After this call, `createDuel` reverts with `OperatorDuelCreationDisabledError`.
    ///        Irreversible — no re-enable function exists. Only DEFAULT_ADMIN_ROLE.
    ///        Idempotent: calling again when already disabled is a no-op (no revert).
    function disableOperatorDuelCreation() external onlyRole(DEFAULT_ADMIN_ROLE) {
        operatorDuelCreationDisabled = true;
        emit OperatorDuelCreationDisabled(msg.sender);
    }

    /// @notice Read the operator duel-creation switch. Returns `true` when the operator
    ///         is barred from creating duels (no re-enable function exists).
    function isOperatorDuelCreationDisabled() external view returns (bool) {
        return operatorDuelCreationDisabled;
    }

    // ─── Upgrade Timelock ─────────────────────────────────────────────
    /// @notice Schedule a UUPS upgrade. Blocks when active duels exist. Only DEFAULT_ADMIN_ROLE.
    function scheduleUpgrade(address newImpl) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newImpl == address(0)) revert ZeroAddress();
        if (activeDuelCount > 0) revert ActiveDuelsExist();
        uint256 executeAt = block.timestamp + upgradeDelay;
        nextScheduledUpgrade = executeAt;
        pendingUpgradeImpl = newImpl;
        emit UpgradeScheduled(newImpl, executeAt);
    }

    /// @notice Execute a scheduled upgrade after timelock delay. Only DEFAULT_ADMIN_ROLE.
    function executeUpgrade(address newImpl) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (nextScheduledUpgrade == 0 || block.timestamp < nextScheduledUpgrade) revert UpgradeDelayNotMet(block.timestamp, nextScheduledUpgrade == 0 ? 0 : nextScheduledUpgrade);
        if (pendingUpgradeImpl == address(0)) revert UpgradeNotScheduled();
        if (newImpl != pendingUpgradeImpl) revert UpgradeNotScheduled();
        if (activeDuelCount > 0) revert ActiveDuelsExist();
        address impl = pendingUpgradeImpl;
        nextScheduledUpgrade = 0;
        pendingUpgradeImpl = address(0);
        upgradeToAndCall(impl, "");
    }

    /// @notice Set the upgrade timelock delay (seconds). Only DEFAULT_ADMIN_ROLE.
    function setUpgradeDelay(uint256 newDelay) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newDelay > MAX_UPGRADE_DELAY) revert UpgradeDelayExceedsMax(newDelay, MAX_UPGRADE_DELAY);
        upgradeDelay = newDelay;
    }

    /// @notice Cancel a scheduled upgrade. Only DEFAULT_ADMIN_ROLE.
    function cancelScheduledUpgrade() external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (activeDuelCount > 0) revert ActiveDuelsExist();
        address prevImpl = pendingUpgradeImpl;
        pendingUpgradeImpl = address(0);
        nextScheduledUpgrade = 0;
        emit UpgradeCancelled(prevImpl, block.timestamp);
    }
}
