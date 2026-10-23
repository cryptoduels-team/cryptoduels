// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {CryptoDuelsVaultSkill} from "./CryptoDuelsVaultSkill.sol";

/**
 * @title CryptoDuelsVaultIntents
 * @author CryptoDuels
 * @notice Duel intent lifecycle: create, cancel, expire, and join.
 * @dev Inherits CryptoDuelsVaultSkill to access VRF callbacks, game-type
 *      config, and helper constants (VRF_CALLBACK_GAS_LIMIT). Admin storage
 *      lives in the transitive parent CryptoDuelsVaultAdmin.
 *
 *      Invariants: (1) sum(balances)+totalEscrow+sum(accFees)==USDC.balanceOf(this)
 *      (2) inDuel prevents simultaneous duels (3) only VRF coordinator resolves
 *      (4) fee <= configured bps (5) withdraw/cancelDuel/expireDuel work during
 *          pause (6) upgrade timelock: scheduleUpgrade → wait upgradeDelay →
 *          executeUpgrade, blocked when activeDuelCount > 0 (7) expired duels
 *          refund without fee.
 */
abstract contract CryptoDuelsVaultIntents is CryptoDuelsVaultSkill
{
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) CryptoDuelsVaultSkill(_vrfCoordinator) {}

    // ─── Duel Intent Constants ────────────────────────────────────────
    uint256 internal constant INTENT_TTL = 60;               // 60 seconds — intent TTL
    uint8 internal constant MAX_OPEN_INTENTS_PER_PLAYER = 3; // per-player open intent cap

    // ─── Intent Event ────────────────────────────────────────────────
    /// @notice Emitted when a duel intent is consumed by a join — the joiner
    ///         pays the VRF fee and the duel is created without the operator.
    event DuelIntentConsumed(uint256 indexed intentId, uint256 indexed duelId, address indexed joiner);

    // ─── Intent Functions ─────────────────────────────────────────────
    /// @notice Validate that a game type can be played through the intent path.
    /// @dev Chance games are whitelisted here because the resolver must know
    ///      them. Skill games are read from the admin configuration instead of
    ///      being hardcoded: the vault cannot enumerate which skill games exist
    ///      without duplicating `setSkillGameType`, and a second copy of that
    ///      list is exactly how a game ends up accepted by one path and rejected
    ///      by another. Fail-closed: an unconfigured skill game is still refused.
    function _validateGameType(uint8 gameType) internal view {
        if (isSkillGameType[gameType]) return;
        if (
            gameType != 0 &&  // CoinFlip
            gameType != 1 &&  // Dice
            gameType != 2 &&  // HigherLower
            gameType != 5     // RockPaperScissors
        ) {
            revert InvalidGameType(gameType);
        }
    }

    /// @notice Create a duel intent — locks the entry amount from the player's
    ///         internal balance into escrow. The intent is open for `INTENT_TTL`
    ///         seconds and may be cancelled by the player or expired by anyone.
    ///         @dev Mirrors `createDuel`'s escrow pattern exactly: balance-=, totalEscrow+=.
    ///         NOT pausable — refunds must always work even when paused.
    function createDuelIntent(uint8 gameType, uint8 tierId)
        external
        nonReentrant
        whenNotPaused
        returns (uint256 intentId)
    {
        TierConfig memory tier = tiers[tierId];
        if (tier.amount == 0) revert InvalidTier(tierId);
        if (!tier.active) revert TierNotActive(tierId);
        if (tierId == 0) revert InvalidTier(tierId);

        // Validate game type via GameResolver (InvalidGameType revert propagates).
        _validateGameType(gameType);

        // Invariant (2) applies to the intent path too: a player already in a
        // duel must not lock a second entry, and the flag must mean one thing
        // everywhere or the state machine stops being trustworthy.
        if (inDuel[msg.sender]) revert PlayerInDuel(msg.sender);

        uint256 amount = tier.amount;
        // uint96 guard — the struct stores `amount` as uint96; reject values that would truncate.
        if (amount > uint96(type(uint96).max)) revert AmountTooLarge(amount);
        if (balances[msg.sender] < amount) revert InsufficientBalance(msg.sender, amount, balances[msg.sender]);

        uint8 openCount = _openIntentCount[msg.sender];
        if (openCount >= MAX_OPEN_INTENTS_PER_PLAYER) {
            revert TooManyOpenIntents(openCount, MAX_OPEN_INTENTS_PER_PLAYER);
        }

        // Mirror createDuel escrow: lock entry from balance, add to totalEscrow.
        balances[msg.sender] -= amount;
        totalEscrow += amount;

        // Record the intent.
        intentId = _nextIntentId++;
        _duelIntents[intentId] = DuelIntent({
            player1: msg.sender,
            amount: uint96(amount),
            expiresAt: uint64(block.timestamp + INTENT_TTL),
            tier: tierId,
            gameType: gameType,
            open: true,
            skillAtCreation: _skillSnapshot(gameType)
        });
        _openIntentCount[msg.sender] = openCount + 1;

        emit DuelIntentCreated(intentId, msg.sender, gameType, tierId, amount, uint64(block.timestamp + INTENT_TTL));
    }

    /// @notice Cancel a duel intent — refunds the locked amount to the creator.
    ///         Only the intent owner may call; only while the intent is open.
    ///         NOT pausable — refunds must always work even when paused.
    function cancelDuelIntent(uint256 intentId) external nonReentrant {
        DuelIntent storage intent = _duelIntents[intentId];
        if (!intent.open) revert IntentNotOpen();
        if (msg.sender != intent.player1) revert NotIntentOwner();

        uint96 amount = intent.amount;
        balances[intent.player1] += amount;
        totalEscrow -= amount;
        intent.open = false;
        _openIntentCount[intent.player1]--;

        emit DuelIntentCancelled(intentId);
    }

    /// @notice Expire an open duel intent after its TTL has elapsed — refunds
    ///         the locked amount to the creator. Permissionless, anyone may call.
    ///         NOT pausable — refunds must always work even when paused.
    function expireDuelIntent(uint256 intentId) external nonReentrant {
        DuelIntent storage intent = _duelIntents[intentId];
        if (!intent.open) revert IntentNotOpen();
        if (block.timestamp < intent.expiresAt) revert IntentNotExpired();

        uint96 amount = intent.amount;
        balances[intent.player1] += amount;
        totalEscrow -= amount;
        intent.open = false;
        _openIntentCount[intent.player1]--;

        emit DuelIntentExpired(intentId);
    }

    /// @notice Join an open duel intent — the joiner pays the VRF fee and the
    ///         duel is created without the operator. The creator's entry is
    ///         already escrowed by `createDuelIntent`; this function only
    ///         debits the joiner's balance.
    /// @dev For chance games `msg.value` is forwarded to the VRF coordinator.
    ///      For skill games `msg.value` must be zero — any RON sent would be
    ///      trapped in the vault and violate the "vault never holds RON"
    ///      invariant from ADR-0022. (The skill-duel seed fee will be handled
    ///      when the skill-duel settlement slice lands.)
    ///      Native RON dust from VRF gas refunds stays inert.
    /// @return duelId The newly created duel identifier.
    function joinDuel(uint256 intentId)
        external
        payable
        nonReentrant
        whenNotPaused
        returns (uint256 duelId)
    {
        DuelIntent storage intent = _duelIntents[intentId];
        if (!intent.open) revert IntentNotOpen();
        if (msg.sender == intent.player1) revert CannotJoinOwnIntent();

        // Expiration guard: open but TTL-passed intents cannot be joined.
        if (block.timestamp >= intent.expiresAt) revert IntentExpired();

        // The classification was frozen when the intent was opened. Re-reading the
        // mapping here let an admin flip it inside the 60 s window and charge the
        // joiner a real VRF fee for a duel the resolver would then refuse.
        bool skill = _isSkillIntent(intent);
        if (skill) {
            if (msg.value > 0) revert RonNotAcceptedForSkillGames();
        } else {
            if (msg.value == 0) revert VrfFeeRequired();
        }

        uint256 amount = intent.amount;
        if (balances[msg.sender] < amount) revert InsufficientBalance(msg.sender, amount, balances[msg.sender]);

        // Debit only the joiner (creator's entry is already escrowed by
        // createDuelIntent).
        balances[msg.sender] -= amount;
        totalEscrow += amount;

        // Increment duel counter.
        duelId = ++duelCounter;

        // Both players must be free: the creator could have joined an
        // operator-created duel while this intent was open.
        if (inDuel[intent.player1]) revert PlayerInDuel(intent.player1);
        if (inDuel[msg.sender]) revert PlayerInDuel(msg.sender);

        // Set inDuel for both players, and record which duel owns the flag:
        // forceClearInDuel reads lastActiveDuelId to know what to release, so a
        // duel created here that skipped this line could strand a player with no
        // recovery path.
        inDuel[intent.player1] = true;
        inDuel[msg.sender] = true;
        lastActiveDuelId[intent.player1] = duelId;
        lastActiveDuelId[msg.sender] = duelId;

        // Record duel — reuse the same duel-id mechanism as createDuel.
        bytes32 reqHash;
        if (skill) {
            reqHash = bytes32(0); // skill duels request lazily
        } else {
            uint256 gasPriceToFulfill = block.basefee + vrfGasPriceOffset;
            reqHash = _requestRandomness(msg.value, VRF_CALLBACK_GAS_LIMIT, gasPriceToFulfill, address(this), msg.sender);
            vrfRequestToDuelId[reqHash] = duelId;
        }
        duels[duelId] = Duel({
            player1: intent.player1,
            player2: msg.sender,
            amount: amount,
            gameType: intent.gameType,
            tier: intent.tier,
            status: DuelStatus.ACTIVE,
            createdBlock: block.number,
            vrfRequestHash: reqHash,
            drawSeed: 0,
            drawSeedStored: false,
            feeBpsAtMatch: tiers[intent.tier].feeBps,
            skillAtMatch: skill ? SKILL_TRUE : SKILL_CHANCE
        });
        activeDuelCount++;

        emit DuelCreated(duelId, intent.player1, msg.sender, intent.gameType, intent.tier, amount);

        // Close the intent and decrement the creator's counter.
        intent.open = false;
        _openIntentCount[intent.player1]--;

        emit DuelIntentConsumed(intentId, duelId, msg.sender);
    }

    /// @notice Read back the fields of a DuelIntent. Useful in tests where
    ///         the struct is not marked `public` (mapping access via viem reads
    ///         raw 32-byte storage slots with packed fields).
    function readDuelIntent(uint256 intentId)
        external
        view
        returns (
            address player,
            uint256 amount,
            uint256 expiresAt,
            uint8 tier,
            uint8 gameType,
            bool open,
            uint8 skillAtCreation
        )
    {
        DuelIntent storage i = _duelIntents[intentId];
        return (i.player1, i.amount, i.expiresAt, i.tier, i.gameType, i.open, i.skillAtCreation);
    }

    /// @notice Public getter for _openIntentCount (internal mapping not exposed in ABI).
    function getOpenIntentCount(address player)
        external
        view
        returns (uint8 count)
    {
        return _openIntentCount[player];
    }

    /// @notice Public getter for _nextIntentId (internal variable not exposed in ABI).
    function getNextIntentId()
        external
        view
        returns (uint256 id)
    {
        return _nextIntentId;
    }

    // ─── Errors (intent-specific) ─────────────────────────────────────
    error CannotJoinOwnIntent();
    error VrfFeeRequired();
    error RonNotAcceptedForSkillGames();
}