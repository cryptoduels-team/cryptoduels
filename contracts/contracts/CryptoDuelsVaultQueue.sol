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
    /// @notice A queue stake returned from escrow to `balances`. Emitted from the
    ///         single settlement point on EVERY path — leaveQueue,
    ///         releaseExpiredEntry, withdraw (lazy) and re-entry after expiry — so
    ///         an indexer reconciling escrow never misses a fund movement. On the
    ///         explicit exits it fires alongside `QueueLeft`; on the lazy paths it
    ///         is the only observable record of the refund.
    event QueueSettled(address indexed player, uint96 amount);
    event QueueRenewed(address indexed player, uint64 expiresAt);
    // ─── Errors ───────────────────────────────────────────────────────

    error AlreadyQueued(address player, uint64 expiresAt);
    error NoQueueEntry(address player);
    /// @dev Raised when cleanup is asked for an entry that is still live: the
    ///      matcher may already hold it, so releasing it would race a duel.
    error QueueEntryNotExpired(address player, uint64 expiresAt);
    /// @notice One of the two players is not waiting for this tier and game.
    error NotReady(address player, uint8 tierId, uint8 gameType);
    /// @notice Two entries of different tiers cannot share a pot.
    error QueueAmountMismatch(address player1, address player2);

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
        // Lazy expiry of the actor's own stuck duel, BEFORE the inDuel guard: without
        // this, a player whose duel passed the deadline would be locked out of every
        // entry path forever (PlayerInDuel reverts first), and the only escape would
        // be a manual expireDuel somebody must remember to send. Gas is bounded to one
        // duel — the actor's own — so this is not a sweep and cannot be turned into a
        // DoS vector by enumerating other people's duels.
        _lazyExpireOwnDuel();
        if (inDuel[msg.sender]) revert PlayerInDuel(msg.sender);
        _validateGameType(gameType);

        TierConfig memory tier = tiers[tierId];
        if (tierId == 0 || tier.amount == 0) revert InvalidTier(tierId);
        if (!tier.active) revert TierNotActive(tierId);

        QueueEntry storage entry = _queue[msg.sender];
        // A live entry is a commitment: overwrite would silently change the tier
        // the player is waiting for while the matcher already holds the old one.
        if (entry.expiresAt > block.timestamp) revert AlreadyQueued(msg.sender, entry.expiresAt);
        // An expired entry is not "no entry": its stake is still escrowed. Every
        // write path goes through _settleEntry so the money comes back before the
        // slot is reused. Without this the previous stake lost its owner on-chain.
        if (entry.expiresAt != 0) _settleEntry(msg.sender);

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

        _settleEntry(msg.sender);

        emit QueueLeft(msg.sender, entry.amount);
    }

    /**
     * @notice Clean up an abandoned entry once its TTL passed. Permissionless.
     * @dev The player can always leave on their own, so this is not how a stake
     *      comes back — it is how the escrow stops depending on them coming back.
     *      A lost key or an abandoned wallet would otherwise leave USDC escrowed
     *      forever with `totalEscrow` asserting a claim nobody can spend.
     *
     *      Full refund: no service was delivered and no randomness was paid for,
     *      so there is nothing to charge and no bounty to fund. The caller pays
     *      its own gas, exactly like the worker's keeper does.
     * @param player The entry to release.
     */
    function releaseExpiredEntry(address player) external nonReentrant {
        QueueEntry memory entry = _queue[player];
        if (entry.expiresAt == 0) revert NoQueueEntry(player);
        if (entry.expiresAt > block.timestamp) revert QueueEntryNotExpired(player, entry.expiresAt);

        _settleEntry(player);

        emit QueueLeft(player, entry.amount);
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

    // ─── Duel creation from two entries ────────

    /**
     * @notice Build the duel from two waiting entries. Permissionless.
     * @dev This is the transaction that replaces the operator's `createDuel`
     *      (ADR-0036): the stakes were already escrowed by `enterQueue`, so this
     *      only consumes the two marks and creates the duel. Whoever is online —
     *      either player, or the worker as a nudge — sends it and pays the gas.
     *
     *      Both entries must match the same tier and game type: a player accepted
     *      a tier and a game, never an opponent, so any two compatible entries are
     *      a valid pair. Consuming the marks is what makes it atomic: a second
     *      call for the same pair finds nothing ready and reverts, so one pair can
     *      never produce two duels.
     *
     *      For chance games `msg.value` is the randomness fee and is forwarded to
     *      the coordinator. For skill games it must be zero: the vault never holds
     *      RON (ADR-0022), so value sent with a skill duel would be trapped here.
     * @param p1 First waiting player.
     * @param p2 Second waiting player.
     * @param gameType Game both entries waited for.
     * @param tierId Tier both entries waited for.
     * @return duelId The new duel.
     */
    function createDuelFromQueue(address p1, address p2, uint8 gameType, uint8 tierId)
        external
        payable
        nonReentrant
        whenNotPaused
        returns (uint256 duelId)
    {
        if (p1 == address(0) || p2 == address(0)) revert ZeroAddress();
        if (p1 == p2) revert SelfDuel(p1);
        _validateGameType(gameType);

        if (!isReadyFor(p1, tierId, gameType)) revert NotReady(p1, tierId, gameType);
        if (!isReadyFor(p2, tierId, gameType)) revert NotReady(p2, tierId, gameType);

        // A player already in a duel cannot be pulled into another one: the flag
        // is the single guard against a second concurrent duel.
        if (inDuel[p1]) revert PlayerInDuel(p1);
        if (inDuel[p2]) revert PlayerInDuel(p2);

        QueueEntry memory e1 = _queue[p1];
        QueueEntry memory e2 = _queue[p2];
        // The two entries must be the same tier, otherwise the pot is not the pot
        // both players agreed to.
        if (e1.amount != e2.amount) revert QueueAmountMismatch(p1, p2);

        // Consume both marks before any interaction: this is the atomic claim.
        _consumeQueueEntry(p1);
        _consumeQueueEntry(p2);

        uint256 amount = e1.amount;
        uint8 skill = _skillSnapshot(gameType);
        bytes32 reqHash;
        if (skill == SKILL_TRUE) {
            if (msg.value != 0) revert RonNotAcceptedForSkillGames();
        } else {
            uint256 gasPriceToFulfill = block.basefee + vrfGasPriceOffset;
            reqHash = _requestRandomness(
                msg.value,
                VRF_CALLBACK_GAS_LIMIT,
                gasPriceToFulfill,
                address(this),
                msg.sender
            );
        }

        duelId = ++duelCounter;
        duels[duelId] = Duel({
            player1: p1,
            player2: p2,
            amount: amount,
            gameType: gameType,
            tier: tierId,
            status: DuelStatus.ACTIVE,
            createdBlock: block.number,
            vrfRequestHash: reqHash,
            drawSeed: 0,
            drawSeedStored: false,
            feeBpsAtMatch: tiers[tierId].feeBps,
            skillAtMatch: skill
        });
        if (reqHash != bytes32(0)) vrfRequestToDuelId[reqHash] = duelId;

        inDuel[p1] = true;
        inDuel[p2] = true;
        lastActiveDuelId[p1] = duelId;
        lastActiveDuelId[p2] = duelId;
        activeDuelCount++;

        emit DuelCreated(duelId, p1, p2, gameType, tierId, amount);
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

    /// @dev Hook the derived vault overrides with its lazy duel expiry. Empty here:
    ///      the queue base cannot reference Vault-owned state, so the override lives
    ///      next to _expireStuckDuel and this call costs nothing until then.
    ///
    ///      MUST be overridden by CryptoDuelsVault for the stuck-duel recovery to
    ///      work: an empty override compiles and runs but never expires anything,
    ///      and the compiler cannot catch that silence. If a refactor ever moves
    ///      this hook between bases, assert the override still answers — the
    ///      "entering the queue expires the actor's own stuck duel" test is the
    ///      mechanical check.
    function _lazyExpireOwnDuel() internal virtual {}

    /// @dev Retire the entry and give the stake back. The ONLY place a queue stake
    ///      leaves escrow without becoming a duel, so no path can forget the refund.
    ///      Emits QueueSettled: a lazy settlement is a fund movement and every fund
    ///      movement is observable (the explicit leaveQueue/releaseExpiredEntry paths
    ///      additionally emit QueueLeft with their own semantics).
    function _settleEntry(address player) internal {
        uint96 amount = _queue[player].amount;
        delete _queue[player];
        balances[player] += amount;
        totalEscrow -= amount;
        emit QueueSettled(player, amount);
    }

    /// @dev Settle the entry only if it already expired. Called from paths the player
    ///      drives anyway (withdraw, re-entering the queue), so the stake returns
    ///      without anyone — player, keeper or third party — performing a cleanup.
    function _settleExpiredEntry(address player) internal {
        QueueEntry storage entry = _queue[player];
        if (entry.expiresAt != 0 && entry.expiresAt <= block.timestamp) _settleEntry(player);
    }

}
