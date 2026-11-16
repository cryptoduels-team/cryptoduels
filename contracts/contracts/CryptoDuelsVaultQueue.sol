// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {CryptoDuelsVaultIntents} from "./CryptoDuelsVaultIntents.sol";

/**
 * @title CryptoDuelsVaultQueue
 * @author CryptoDuels
 * @notice Per-player duel entry (ADR-0036): a player locks one tier's stake and
 *         becomes available for that tier and game type until the entry expires.
 *         The duel itself is created later, by a player's own transaction, once
 *         two compatible entries exist.
 * @dev Why this exists next to the intent path. The intent is a public, addressed
 *      offer with a 60-second life: a player who is not matched in a minute signs
 *      again, and the money is only freed by cancelling a specific id. The entry
 *      is the same escrow without the offer book: no id to join, no public list,
 *      ten minutes of life, and it can always be reclaimed.
 *
 *      Storage is appended at the end of the inheritance chain on purpose: the
 *      vault is a UUPS proxy, so a new mapping must come after every existing
 *      variable or the layout shifts under deployed storage.
 *
 *      Inherited invariants that still hold here: (1) the accounting identity
 *      sum(balances)+totalEscrow+sum(accFees)==USDC.balanceOf(this); (2) inDuel
 *      prevents simultaneous duels; (5) refunds work during pause.
 */
abstract contract CryptoDuelsVaultQueue is CryptoDuelsVaultIntents {
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) CryptoDuelsVaultIntents(_vrfCoordinator) {}

    // ─── Queue storage ────────────────────────────────────────────────

    /// @dev Ten minutes. Long enough that a quiet lobby does not force a
    ///      signature per minute, short enough that an abandoned entry stops
    ///      being a lock. The entry is always reclaimable, so the TTL is a
    ///      hygiene bound, not the safety net.
    uint256 internal constant QUEUE_TTL = 600;

    // ─── Events ───────────────────────────────────────────────────────

    event QueueEntered(
        address indexed player,
        uint8 indexed gameType,
        uint8 indexed tierId,
        uint96 amount,
        uint64 expiresAt
    );
    event QueueLeft(address indexed player, uint96 amount);
    event QueueRenewed(address indexed player, uint64 expiresAt);

    // ─── Errors ───────────────────────────────────────────────────────

    error AlreadyQueued(address player, uint64 expiresAt);
    error NoQueueEntry(address player);

    // ─── Entry lifecycle ──────────────────────────────────────────────

    /**
     * @notice Lock this tier's stake and become available for a duel.
     * @dev Mirrors the escrow pattern used everywhere else: balances -=,
     *      totalEscrow +=. No RON is taken here: the randomness fee is paid by
     *      the player's creation transaction, so the vault never holds RON
     *      (ADR-0022 invariant, pinned by native-and-escrow.test.ts).
     * @param gameType Game the player wants to play; validated like any other path.
     * @param tierId Tier whose amount is locked. Tier 0 is not a tier.
     */
    function enterQueue(uint8 gameType, uint8 tierId) external nonReentrant whenNotPaused {
        if (inDuel[msg.sender]) revert PlayerInDuel(msg.sender);
        _validateGameType(gameType);

        TierConfig memory tier = tiers[tierId];
        if (tierId == 0 || tier.amount == 0) revert InvalidTier(tierId);
        if (!tier.active) revert TierNotActive(tierId);

        QueueEntry storage entry = _queue[msg.sender];
        // A live entry is a commitment: overwrite would silently change the tier
        // the player is waiting for while the matcher already holds the old one.
        if (entry.expiresAt > block.timestamp) revert AlreadyQueued(msg.sender, entry.expiresAt);

        uint256 amount = tier.amount;
        if (amount > type(uint96).max) revert AmountTooLarge(amount);
        if (balances[msg.sender] < amount) revert InsufficientBalance(msg.sender, amount, balances[msg.sender]);

        balances[msg.sender] -= uint96(amount);
        totalEscrow += amount;

        uint64 expiresAt = uint64(block.timestamp + QUEUE_TTL);
        _queue[msg.sender] = QueueEntry({
            amount: uint96(amount),
            expiresAt: expiresAt,
            tier: tierId,
            gameType: gameType
        });

        emit QueueEntered(msg.sender, gameType, tierId, uint96(amount), expiresAt);
    }

    /**
     * @notice Leave the queue and take the stake back.
     * @dev Deliberately NOT pausable: a pause stops new duels, never a player's
     *      exit. The same rule covers withdraw, cancelDuel and expireDuel.
     */
    function leaveQueue() external nonReentrant {
        QueueEntry memory entry = _queue[msg.sender];
        if (entry.expiresAt == 0) revert NoQueueEntry(msg.sender);

        delete _queue[msg.sender];
        balances[msg.sender] += entry.amount;
        totalEscrow -= entry.amount;

        emit QueueLeft(msg.sender, entry.amount);
    }

    /**
     * @notice Extend a live entry by another full TTL.
     * @dev Renewal is a separate call so a player who is still waiting does not
     *      have to leave and re-enter (two transactions and a lost position).
     */
    function renewEntry() external nonReentrant whenNotPaused {
        QueueEntry storage entry = _queue[msg.sender];
        if (entry.expiresAt == 0) revert NoQueueEntry(msg.sender);

        uint64 expiresAt = uint64(block.timestamp + QUEUE_TTL);
        entry.expiresAt = expiresAt;

        emit QueueRenewed(msg.sender, expiresAt);
    }

    // ─── Views ────────────────────────────────────────────────────────

    /// @notice The player's current entry, zeros when there is none.
    function queueEntryOf(address player) external view returns (QueueEntry memory) {
        return _queue[player];
    }

    /// @notice True when the player is waiting, unexpired, for exactly this pair.
    /// @dev The check `createDuel` will use to decide whether a pair may be built.
    function isReadyFor(address player, uint8 tierId, uint8 gameType) public view returns (bool) {
        QueueEntry memory entry = _queue[player];
        return
            entry.expiresAt > block.timestamp && entry.tier == tierId && entry.gameType == gameType;
    }

    /// @dev The stored entry for an address, for internal consumers.
    function _queueEntryOf(address player) internal view returns (QueueEntry memory) {
        return _queue[player];
    }

    /// @dev Consume a player's entry once the duel exists: the stake has already
    ///      been escrowed since `enterQueue`, so only the mark is cleared.
    function _consumeQueueEntry(address player) internal {
        delete _queue[player];
    }
}
