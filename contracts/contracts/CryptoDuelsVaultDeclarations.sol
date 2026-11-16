// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

/**
 * @title CryptoDuelsVaultDeclarations
 * @author CryptoDuels
 * @notice Events and errors of the vault, split out of CryptoDuelsVaultAdmin.
 * @dev No state and no functions on purpose: moving declarations that carry no
 *      storage leaves the upgrade layout untouched, which is what makes this
 *      split safe. They live in their own contract only because
 *      CryptoDuelsVaultAdmin sits at the 400-line file cap (GGA F3-G7) and the
 *      queue entry from ADR-0036 needed room.
 */
abstract contract CryptoDuelsVaultDeclarations {
    /// @notice A skill duel accepts no RON: the vault never holds RON (ADR-0022).
    error RonNotAcceptedForSkillGames();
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

}
