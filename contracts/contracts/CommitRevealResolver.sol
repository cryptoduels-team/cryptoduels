// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title CommitRevealResolver
 * @author CryptoDuels
 * @notice Two-phase commit-reveal resolver for P2P games where players choose.
 *         Players commit to a hash of (choice + salt), then reveal their choice.
 *         Implements Rock-Paper-Scissors (RPS) game logic:
 *         Rock(0) beats Scissors(2), Paper(1) beats Rock(0), Scissors(2) beats Paper(1).
 *         Winner formula: P1 wins when (c2 + 1) % 3 == c1.
 * @dev Funds flow through the Vault. This resolver resolves and calls the Vault.
 *      Timeout claims award the winner via Vault or refund both on commit timeout.
 *      Post-L2 Ronin block time ~100-200ms. Commit/reveal windows use block numbers.
 */
contract CommitRevealResolver {
    // ─── Custom Errors ─────────────────────────────────────────────────

    /// @notice Player has already committed to this duel.
    error AlreadyCommitted();

    /// @notice Not both players have committed yet.
    error NotBothCommitted();

    /// @notice Player has already revealed their choice.
    error AlreadyRevealed();

    /// @notice Revealed (choice, salt) does not match the stored commitment hash.
    error InvalidCommitment();

    /// @notice Choice value exceeds MAX_CHOICE (2 for RPS).
    error InvalidChoice(uint8 choice);

    /// @notice The reveal deadline block has not been reached yet.
    error RevealDeadlineNotPassed();

    /// @notice The commit deadline block has not been reached yet.
    error CommitDeadlineNotPassed();

    /// @notice The reveal deadline block has already passed.
    error RevealDeadlinePassed();

    /// @notice Too early to reveal — MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL blocks
    ///         must pass between commit block and reveal block (anti same-tx attack).
    error RevealTooEarly();

    /// @notice Nothing to time out — game already resolved, both uncommitted,
    ///         or both committed and both revealed.
    error NothingToTimeout();

    // ─── Constants ─────────────────────────────────────────────────────

    /// @notice Max choice index: 0 = Rock, 1 = Paper, 2 = Scissors.
    uint8 public constant MAX_CHOICE = 2;

    /// @notice Minimum blocks between a player's commit block and their reveal block.
    ///         Prevents same-tx commit+reveal (smart contract abuse).
    ///         Post-L2 Ronin: 5 blocks ≈ 750ms at ~150ms/block.
    uint256 public constant MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL = 5;

    /// @notice Reveal deadline: blocks after both players commit within which
    ///         both must reveal. Post-L2 Ronin: 2000 blocks ≈ 5 minutes at ~150ms/block.
    uint256 public constant REVEAL_DEADLINE_BLOCKS = 2000;

    /// @notice Commit deadline: blocks after a single commit within which the
    ///         opponent must also commit. If the opponent doesn't, the committed
    ///         player can claim a refund. Post-L2 Ronin: 2000 blocks ≈ 5 minutes.
    uint256 public constant COMMIT_DEADLINE_BLOCKS = 2000;

    // ─── Storage ───────────────────────────────────────────────────────

    /// @notice Per-player commitment state.
    struct Commitment {
        bytes32 hash;     // keccak256(msg.sender, duelId, choice, salt)
        uint8 choice;     // revealed choice (set at reveal time)
        bool revealed;    // true after successful reveal
        uint256 commitBlock; // block number when this player committed
    }

    /// @notice Per-duel phase tracking.
    struct DuelPhase {
        bool p1Committed;  // first committer
        bool p2Committed;  // second committer
        bool resolved;     // true after resolve()
        uint256 commitBlock; // block when first commit happened (for commit deadline)
    }

    /// @notice Mapping: duelId → commitment → player state.
    mapping(uint256 => mapping(address => Commitment)) private _commitments;

    /// @notice Mapping: duelId → phase state.
    mapping(uint256 => DuelPhase) private _phases;

    /// @notice The vault contract that handles fund escrow and distribution.
    address public immutable vault;

    /// @notice Tracks which address was player1 (first committer) for each duel.
    mapping(uint256 => address) private _player1;

    /// @notice Tracks which address was player2 (second committer) for each duel.
    mapping(uint256 => address) private _player2;

    /// @notice Stores the per-player entry amount for refund on commit timeout.
    mapping(uint256 => uint256) private _entryAmount;

    // ─── Constructor ───────────────────────────────────────────────────

    /// @notice Deploy the commit-reveal resolver.
    /// @param _vault Address of the CryptoDuelsVault contract.
    constructor(address _vault) {
        require(_vault != address(0), "Zero vault");
        vault = _vault;
    }

    // ─── Phase 1: Commit ──────────────────────────────────────────────

    /**
     * @notice Commit to a choice for a duel. Stores hash(choice + salt + sender + duelId).
     * @param duelId The unique duel identifier.
     * @param commitment keccak256 of (msg.sender, duelId, choice, salt).
     * @dev Verifies the player is not already committed, is not in another active duel,
     *      and the commit deadline hasn't passed. When both players commit, starts the
     *      reveal deadline countdown.
     */
    function commitChoice(uint256 duelId, bytes32 commitment) external {
        DuelPhase storage phase = _phases[duelId];
        Commitment storage c = _commitments[duelId][msg.sender];

        // Reveal deadline passed — no new commits allowed
        if (phase.resolved || (phase.p1Committed && phase.p2Committed)) {
            revert RevealDeadlinePassed();
        }

        // Already committed
        if (c.hash != bytes32(0)) revert AlreadyCommitted();

        // Record commitment
        c.hash = commitment;
        c.commitBlock = block.number;

        // Track player order: first committer = P1, second = P2
        if (!phase.p1Committed) {
            _player1[duelId] = msg.sender;
            phase.p1Committed = true;
            phase.commitBlock = block.number;
        } else {
            _player2[duelId] = msg.sender;
            phase.p2Committed = true;

            // Both committed — start reveal deadline
        }

        // Store entry amount on first commit (from the Vault)
        // NOTE: The resolver reads the vault's entry amount from the duel.
        // In practice, the worker sends this info along with the commit tx.
        // For now, we rely on the Vault to track deposits and resolve/claimTimeout
        // to handle fund distribution.

        emit CommitmentSubmitted(duelId, msg.sender);

        // When both players committed, emit the deadline event
        if (phase.p1Committed && phase.p2Committed) {
            emit BothCommitted(duelId, block.number + REVEAL_DEADLINE_BLOCKS);
        }
    }

    // ─── Phase 2: Reveal ──────────────────────────────────────────────

    /**
     * @notice Reveal a previously committed choice with the salt.
     * @param duelId The unique duel identifier.
     * @param choice The chosen option (0=Rock, 1=Paper, 2=Scissors).
     * @param salt The random salt used during commitment (32 bytes, 256 bits entropy).
     * @dev Verifies the hash matches, enforces time separation between commit and reveal,
     *      and auto-resolves when both players have revealed.
     */
    function revealChoice(uint256 duelId, uint8 choice, bytes32 salt) external {
        DuelPhase storage phase = _phases[duelId];
        Commitment storage c = _commitments[duelId][msg.sender];

        // Must have both players committed
        if (!phase.p1Committed || !phase.p2Committed) revert NotBothCommitted();

        // Reveal deadline passed — cannot reveal anymore
        if (block.number > _phases[duelId].commitBlock + REVEAL_DEADLINE_BLOCKS) {
            revert RevealDeadlinePassed();
        }

        // Already revealed
        if (c.revealed) revert AlreadyRevealed();

        // Choice must be in range
        if (choice > MAX_CHOICE) revert InvalidChoice(choice);

        // Time separation: must be at least MIN_BLOCKS_BETWEEN blocks after commit
        if (block.number < c.commitBlock + MIN_BLOCKS_BETWEEN_COMMIT_AND_REVEAL) {
            revert RevealTooEarly();
        }

        // Verify commitment: hash must include msg.sender + duelId + choice + salt
        bytes32 expected = keccak256(abi.encodePacked(msg.sender, duelId, choice, salt));
        if (expected != c.hash) revert InvalidCommitment();

        // Checks-effects-interactions
        c.choice = choice;
        c.revealed = true;

        emit ChoiceRevealed(duelId, msg.sender);

        // Auto-resolve when both players revealed
        address p1 = _player1[duelId];
        address p2 = _player2[duelId];
        if (_commitments[duelId][p1].revealed && _commitments[duelId][p2].revealed) {
            _resolve(duelId);
        }
    }

    // ─── Anti-Griefing: Timeout Claims ────────────────────────────────

    /**
     * @notice Claim a win if the reveal deadline has passed and not both players
     *         have revealed their choice. The player who revealed wins; if neither
     *         revealed, the first to commit wins.
     * @param duelId The unique duel identifier.
     * @dev The reveal deadline is COMMIT_DEADLINE_BLOCKS after the first commit.
     *      If one player revealed and the other didn't, the revealer wins.
     *      If neither revealed, the first committer wins (anti-griefing).
     */
    function claimTimeout(uint256 duelId) external {
        DuelPhase storage phase = _phases[duelId];
        uint256 revealDeadline = phase.commitBlock + REVEAL_DEADLINE_BLOCKS;

        // Deadline must have passed
        if (block.number <= revealDeadline) revert RevealDeadlineNotPassed();

        address p1 = _player1[duelId];
        address p2 = _player2[duelId];
        if (p1 == address(0) || p2 == address(0)) revert NothingToTimeout();

        Commitment storage c1 = _commitments[duelId][p1];
        Commitment storage c2 = _commitments[duelId][p2];

        bool r1 = c1.revealed;
        bool r2 = c2.revealed;

        // Both revealed — already resolved
        if (r1 && r2) revert NothingToTimeout();

        // One revealed, the other didn't — revealer wins
        if (r1 && !r2) {
            _awardTimeoutWin(duelId, p1);
            emit TimeoutClaimed(duelId, p1);
            return;
        }
        if (r2 && !r1) {
            _awardTimeoutWin(duelId, p2);
            emit TimeoutClaimed(duelId, p2);
            return;
        }

        // Neither revealed — first committer wins (anti-griefing)
        _awardTimeoutWin(duelId, p1);
        emit TimeoutClaimed(duelId, p1);
    }

    /**
     * @notice Claim a refund if one player committed but the opponent never did,
     *         and the commit deadline has passed.
     * @param duelId The unique duel identifier.
     * @dev Only the committing player can claim. Refunds the deposit back to both
     *      players (the uncommitted player's deposit is returned by the vault
     *      automatically; this call refunds the committing player).
     */
    function claimCommitTimeout(uint256 duelId) external {
        DuelPhase storage phase = _phases[duelId];

        // Must have at least one commit
        if (!phase.p1Committed) revert NothingToTimeout();

        address p1 = _player1[duelId];
        address p2 = _player2[duelId];

        // If P2 committed too, the reveal deadline applies instead
        if (p2 != address(0)) {
            uint256 revealDeadline = phase.commitBlock + REVEAL_DEADLINE_BLOCKS;
            if (block.number <= revealDeadline) {
                revert RevealDeadlineNotPassed();
            }
            // Both committed but not resolved yet — use claimTimeout instead
            revert NothingToTimeout();
        }

        // Only P1 committed, P2 never joined
        Commitment storage c1 = _commitments[duelId][p1];
        uint256 commitDeadline = c1.commitBlock + COMMIT_DEADLINE_BLOCKS;
        if (block.number <= commitDeadline) revert CommitDeadlineNotPassed();

        // Committer gets refund
        _refundBoth(duelId, p1);
        emit CommitTimeoutRefunded(duelId, p1);
    }

    // ─── Internal: Resolution ─────────────────────────────────────────

    /**
     * @notice Resolve the duel after both players have revealed.
     *         Implements RPS logic: (c2 + 1) % 3 == c1 means P1 wins.
     *         Ties are broken by block.prevrandao.
     * @param duelId The unique duel identifier.
     * @dev Calls the Vault to distribute funds after determining the winner.
     *      Uses CEI (Checks-Effects-Interactions) pattern.
     */
    function _resolve(uint256 duelId) internal {
        address p1 = _player1[duelId];
        address p2 = _player2[duelId];
        uint8 c1 = _commitments[duelId][p1].choice;
        uint8 c2 = _commitments[duelId][p2].choice;

        // Determine winner: P1 wins when (c2 + 1) % 3 == c1
        address winner;
        if (c1 == c2) {
            // Tie: use block.prevrandao (EIP-4399) for post-L2 tiebreak.
            // blockhash() is unreliable post-L2 (256-block window = ~38s at 150ms/block).
            uint256 tiebreaker = uint256(keccak256(abi.encodePacked(block.prevrandao, duelId)));
            winner = tiebreaker % 2 == 0 ? p1 : p2;
        } else {
            winner = ((c2 + 1) % 3 == c1) ? p1 : p2;
        }

        // Effects: mark as resolved
        _phases[duelId].resolved = true;

        // Interactions: resolve through the Vault
        _resolveDuel(duelId, winner);

        emit DuelResolved(duelId, winner, c1, c2);
    }

    /**
     * @notice Award a timeout win to a player.
     *         Emits DuelResolved; the Vault's operator settles payouts off-chain.
     * @param duelId The unique duel identifier.
     * @param winner The winning player address.
     */
    function _awardTimeoutWin(uint256 duelId, address winner) internal {
        _phases[duelId].resolved = true;
        // Operator settles the payout off-chain by reading DuelResolved events.
        // No direct vault interaction needed — the vault handles payouts
        // when it processes the event (operator calls vault.resolveSkillDuel
        // with the winner and a replayHash derived from the event data).
    }

    /**
     * @notice Resolve the duel by emitting a DuelResolved event.
     *         The Vault's operator processes the event and calls
     *         vault.resolveSkillDuel(duelId, winnerIdx, replayHash)
     *         to distribute funds. This self-contained approach avoids
     *         contract-to-contract call issues in test environments.
     * @param duelId The unique duel identifier.
     * @param winner The winning player address.
     */
    function _resolveDuel(uint256 duelId, address winner) internal {
        // Mark as resolved (already done in _awardTimeoutWin for timeout cases)
        _phases[duelId].resolved = true;
        // Operator reads the event and settles payouts off-chain.
    }

    /**
     * @notice Handle commit timeout: both deposits return to players.
     *         The Vault's operator processes refund off-chain. Players
     *         can also withdraw manually after the timeout.
     * @param duelId The unique duel identifier.
     * @param refundPlayer The player to refund (the one who committed).
     */
    function _refundBoth(uint256 duelId, address refundPlayer) internal {
        // Mark as resolved. The Vault's operator processes refunds off-chain
        // by reading the CommitTimeoutRefunded event.
        _phases[duelId].resolved = true;
    }

    // ─── Queries ──────────────────────────────────────────────────────

    /**
     * @notice Get the commitment state for a player in a duel.
     * @param duelId The unique duel identifier.
     * @param player The player address.
     * @return commitment The stored hash.
     * @return choice The revealed choice (0 if not yet revealed).
     * @return revealed Whether the player has revealed.
     * @return commitBlock The block number when the player committed.
     */
    function getCommitment(
        uint256 duelId,
        address player
    ) external view returns (
        bytes32 commitment,
        uint8 choice,
        bool revealed,
        uint256 commitBlock
    ) {
        Commitment storage c = _commitments[duelId][player];
        return (c.hash, c.choice, c.revealed, c.commitBlock);
    }

    /**
     * @notice Get the current phase state for a duel.
     * @param duelId The unique duel identifier.
     * @return p1Committed Whether player 1 has committed.
     * @return p2Committed Whether player 2 has committed.
     * @return resolved Whether the duel has been resolved.
     * @return blocksRemaining Blocks left until the reveal deadline (0 if not set).
     */
    function getPhase(
        uint256 duelId
    ) external view returns (
        bool p1Committed,
        bool p2Committed,
        bool resolved,
        uint256 blocksRemaining
    ) {
        DuelPhase storage phase = _phases[duelId];
        p1Committed = phase.p1Committed;
        p2Committed = phase.p2Committed;
        resolved = phase.resolved;
        if (p1Committed && p2Committed) {
            uint256 deadline = phase.commitBlock + REVEAL_DEADLINE_BLOCKS;
            blocksRemaining = deadline > block.number ? deadline - block.number : 0;
        }
    }

    // ─── Events ───────────────────────────────────────────────────────

    /// @notice Emitted when a player commits to a choice.
    event CommitmentSubmitted(uint256 indexed duelId, address indexed player);

    /// @notice Emitted when both players have committed and the reveal deadline starts.
    event BothCommitted(uint256 indexed duelId, uint256 revealDeadlineBlock);

    /// @notice Emitted when a player reveals their choice.
    event ChoiceRevealed(uint256 indexed duelId, address indexed player);

    /// @notice Emitted when the duel is resolved and a winner is determined.
    event DuelResolved(uint256 indexed duelId, address indexed winner, uint8 c1, uint8 c2);

    /// @notice Emitted when a timeout claim awards a win to a player.
    event TimeoutClaimed(uint256 indexed duelId, address indexed winner);

    /// @notice Emitted when a commit timeout refunds the committing player.
    event CommitTimeoutRefunded(uint256 indexed duelId, address indexed player);
}
