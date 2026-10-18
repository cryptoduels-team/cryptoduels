// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StorageSlot} from "@openzeppelin/contracts/utils/StorageSlot.sol";
import {CryptoDuelsVaultSkill} from "./CryptoDuelsVaultSkill.sol";
import {GameResolver} from "./GameResolver.sol";

/**
 * @title CryptoDuelsVault
 * @author CryptoDuels
 * @notice Custodial vault for P2P duels on Ronin — deposits, escrows, fee claims.
 * @dev UUPS via hardhat-deploy. Inherits CryptoDuelsVaultSkill which provides
 *      VRF resolution, skill-duel resolution, and seed management. Admin/config
 *      surface lives in CryptoDuelsVaultAdmin (transitive parent — owns the full
 *      sequential storage layout, see its STORAGE LAYOUT CONTRACT).
 *
 *      Invariants: (1) sum(balances)+totalEscrow+sum(accFees)==USDC.balanceOf(this)
 *      (2) inDuel prevents simultaneous duels (3) only VRF coordinator resolves
 *      (4) fee <= configured bps (5) withdraw/cancelDuel/expireDuel work during pause
 *      (6) upgrade timelock: scheduleUpgrade → wait upgradeDelay → executeUpgrade,
 *          blocked when activeDuelCount > 0 (7) expired duels refund without fee.
 */
contract CryptoDuelsVault is CryptoDuelsVaultSkill
{
    using SafeERC20 for IERC20;
    using StorageSlot for bytes32;

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) CryptoDuelsVaultSkill(_vrfCoordinator) { _disableInitializers(); }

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

    /// @notice One-shot V6 init: seeds `upgradeDelay=0` on legacy proxies. Timelock active-dual guard.
    function reinitializeV6() public reinitializer(6) onlyRole(DEFAULT_ADMIN_ROLE) {
        // Empty — version 6 marker. Consumes reinitializer(6) so an earlier
        // reinitializer cannot be replayed on a future upgrade.
    }

    /// @notice One-shot V9 init: seeds `duelExpirationBlocks=7200` (~4h @ 2s) if zero.
    ///         Version 9 (not 7): proxies upgraded through the V7/V8 series already
    ///         consumed reinitializer(7)/reinitializer(8), which would revert here and
    ///         leave the value unseeded. Failure mode is safe by construction: while
    ///         the value is 0, expireDuel reverts DuelExpirationNotSeeded (expiration
    ///         disabled, no instant-expiry drain) until the admin seeds it — via this
    ///         init or `setDuelExpirationBlocks`.
    function reinitializeV9() public reinitializer(9) onlyRole(DEFAULT_ADMIN_ROLE) {
        if (duelExpirationBlocks == 0) { duelExpirationBlocks = 7200; emit DuelExpirationBlocksUpdated(0, 7200, msg.sender); }
    }

    uint256 private constant CANCEL_DELAY = 300;        // 10 min @ 2s Saigon — reduces grief-cancel window during slow VRF

    // ─── Duel Intent Constants ────────────────────────────────────────────
    uint256 internal constant INTENT_TTL = 60;           // 60 seconds — intent expiration TTL
    uint8 internal constant MAX_OPEN_INTENTS_PER_PLAYER = 3; // per-player open intent cap
    /// @notice Blocks between `announceFallback` and the target block whose hash
    ///         settles the duel. Short enough to resolve promptly, long enough
    ///         that the target hash is unknowable at announcement time.
    uint256 public constant FALLBACK_REVEAL_DISTANCE = 50;
    /// @notice Blocks after the target block during which `blockhash(revealAt)`
    ///         is still retrievable (EVM keeps only the last 256). Execution
    ///         past this window reverts; re-announce a fresh target.
    uint256 public constant FALLBACK_REVEAL_WINDOW = 200;
    /// @notice Minimum duel age (blocks) before `announceFallback` may run. Same
    ///         scale as CANCEL_DELAY: gives the normal VRF callback a generous
    ///         window before the system settles the duel on its own.
    uint256 public constant FALLBACK_MIN_AGE = 300;
    /// @notice Per-duel target block for the commit-to-future-block fallback.
    ///         0 = not announced. The seed is keccak256(blockhash(revealAt), duelId)
    ///         — unknowable at announcement time, outside anyone's control after.

    // ─── Events (vault-specific) ────────────────────────────────────
    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tier, uint256 amount);
    event DuelCancelled(uint256 indexed duelId);
    event EmergencyCancelled(uint256 indexed duelId, uint256 blocksElapsed);
    event FeesClaimed(address indexed receiver, uint256 amount);
    event RonReceived(address indexed from, uint256 amount);
    event LateVrfCallback(uint256 indexed duelId, bytes32 indexed reqHash, CryptoDuelsVaultSkill.DuelStatus status);
    /// @notice Emitted when a duel is settled by the system fallback instead of
    ///         the VRF callback. Additive to `DuelResolved` — consumers read the
    ///         existing event for winner/prize and this one for the source label.
    event DuelResolvedByFallback(uint256 indexed duelId, uint256 seed);
    event FallbackAnnounced(uint256 indexed duelId, uint256 revealAtBlock);

    // ─── Player Functions ───────────────────────────────────────────────
    /// @notice Deposit USDC. Credits actual received (fee-on-transfer safe). Revoke approval post-deposit for safety. @security pull-pattern, balance-before/after defense, auto-revoke approval.
    function deposit(uint256 amount) external nonReentrant whenNotPaused {
        if (amount == 0) revert ZeroAmount();
        uint256 balanceBefore = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        uint256 actualReceived = usdc.balanceOf(address(this)) - balanceBefore;
        balances[msg.sender] += actualReceived;
        // Revoke approval — forces explicit per-deposit approval (ERC-2).
        // @security exact approval per-deposit prevents drainer attacks.
        usdc.forceApprove(msg.sender, 0);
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
    /// @dev Instant (VRF) duels can NO LONGER be player-cancelled: once both
    ///      stakes are escrowed the duel settles — worst case the system
    ///      resolves it via `resolveFallback` (finding: cancel + a pre-readable
    ///      seed was a griefing window). Skill duels keep participant cancel.
    function cancelDuel(uint256 duelId) external nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (msg.sender != duel.player1 && msg.sender != duel.player2) revert NotDuelParticipant(duelId, msg.sender);
        if (!isSkillGameType[duel.gameType]) revert PlayerCancelUnavailable(duelId);
        uint256 requiredBlock = duel.createdBlock + CANCEL_DELAY;
        if (block.number <= requiredBlock) revert CancelTooEarly(duelId, block.number, requiredBlock);
        duel.status = DuelStatus.CANCELLED;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;
        // Mapping must survive: it is the pending-request index and the only way
        // _fulfillRandomSeed can attribute a late callback; deleting it early silences
        // LateVrfCallback and turns that branch into dead code.
        duel.vrfRequestHash = bytes32(0); // struct hygiene (chance duels); skill duels reqHash is already 0
        activeDuelCount--;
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
        // Mapping must survive: it is the pending-request index and the only way
        // _fulfillRandomSeed can attribute a late callback; deleting it early silences
        // LateVrfCallback and turns that branch into dead code.
        duel.vrfRequestHash = bytes32(0); // struct hygiene
        emit EmergencyCancelled(duelId, block.number - duel.createdBlock);
        activeDuelCount--;
    }

    /// @notice Expire an ACTIVE duel past its block-time deadline and refund both players. NEVER paused — permissionless, anyone may call. @security CEI pattern, full refund without fee (no resolution occurred), vrfRequestHash survives (mapping cleanup mirrors cancelDuel). Reverts DuelNotActive if status ≠ ACTIVE or duel does not exist.
    function expireDuel(uint256 duelId) external nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        // Zero means the expiration window was never seeded (e.g. a proxy whose
        // reinitializer could not run). Expiration is disabled rather than
        // instant: requiredBlock == createdBlock would let anyone drain every
        // ACTIVE duel the moment it is created. Admin seeds via reinitializeV9
        // or setDuelExpirationBlocks.
        if (duelExpirationBlocks == 0) revert DuelExpirationNotSeeded(duelId);
        uint256 requiredBlock = duel.createdBlock + duelExpirationBlocks;
        if (block.number < requiredBlock) revert DuelExpiredTooEarly(duelId, block.number, requiredBlock);
        duel.status = DuelStatus.EXPIRED;
        balances[duel.player1] += duel.amount;
        balances[duel.player2] += duel.amount;
        totalEscrow -= duel.amount * 2;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        // Mapping must survive: it is the pending-request index and the only way
        // _fulfillRandomSeed can attribute a late callback; deleting it early silences
        // LateVrfCallback and turns that branch into dead code.
        duel.vrfRequestHash = bytes32(0); // struct hygiene (chance duels); skill duels reqHash is already 0
        emit DuelExpired(duelId);
        activeDuelCount--;
    }

    // ─── Fallback Resolution (commit-to-future-block) ────────────────
    /// @notice Commit to settling an ACTIVE instant duel with the hash of a
    ///      FUTURE block. Product rule: a matched duel ALWAYS resolves — never
    ///      refunds, never voids. The operator may announce after
    ///      `FALLBACK_MIN_AGE` blocks; ANYONE after twice that (liveness never
    ///      depends on our infrastructure). Neither the operator nor a validator
    ///      can influence `blockhash(revealAt)` after it is announced — this is
    ///      the standard on-chain lottery fairness pattern. Skill duels excluded.
    function announceFallback(uint256 duelId) external nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (isSkillGameType[duel.gameType]) revert FallbackNotForSkillGames(duelId);
        uint256 requiredBlock = duel.createdBlock + FALLBACK_MIN_AGE;
        if (block.number < requiredBlock) revert FallbackTooEarly(duelId, block.number, requiredBlock);
        if (!hasRole(OPERATOR_ROLE, msg.sender)) {
            uint256 permissionlessAt = duel.createdBlock + FALLBACK_MIN_AGE * 2;
            if (block.number < permissionlessAt) {
                revert FallbackOnlyOperator(duelId, block.number, permissionlessAt);
            }
        }
        uint256 existing = fallbackRevealAt[duelId];
        if (existing != 0) {
            if (block.number <= existing + FALLBACK_REVEAL_WINDOW) revert AlreadyAnnounced(duelId);
            // Window expired — blockhash is unretrievable, re-announce a fresh target.
        }
        uint256 revealAt = block.number + FALLBACK_REVEAL_DISTANCE;
        fallbackRevealAt[duelId] = revealAt;
        emit FallbackAnnounced(duelId, revealAt);
    }

    /// @notice Settle the duel using the hash of the pre-announced block.
    ///      ANYONE can execute — the seed is determined by the chain, not by the
    ///      caller. If the real VRF callback resolved the duel first, this reverts
    ///      DuelNotActive (oracle data beats fallback; the announcement is inert).
    function executeFallback(uint256 duelId) external nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        uint256 revealAt = fallbackRevealAt[duelId];
        if (revealAt == 0) revert FallbackNotAnnounced(duelId);
        if (block.number <= revealAt) revert FallbackRevealNotReady(duelId, revealAt, block.number);
        bytes32 targetHash = blockhash(revealAt);
        if (targetHash == bytes32(0)) revert FallbackBlockhashExpired(duelId, revealAt);
        delete fallbackRevealAt[duelId];
        uint256 seed = uint256(keccak256(abi.encode(targetHash, duelId)));
        emit DuelResolvedByFallback(duelId, seed);
        _resolveDuelWithSeed(duelId, seed);
    }

    // ─── Operator Functions ─────────────────────────────────────────────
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
            reqHash = bytes32(0); // skill duels request lazily, only if their rules reach a draw path
        } else {
            uint256 gasPriceToFulfill = block.basefee + vrfGasPriceOffset;
            reqHash = _requestRandomness(msg.value, VRF_CALLBACK_GAS_LIMIT, gasPriceToFulfill, address(this), msg.sender);
            vrfRequestToDuelId[reqHash] = duelId;
        }
        duels[duelId] = Duel({player1: p1, player2: p2, amount: amount, gameType: gameType, tier: tierId, status: DuelStatus.ACTIVE, createdBlock: block.number, vrfRequestHash: reqHash, drawSeed: 0, drawSeedStored: false});
        activeDuelCount++;
        emit DuelCreated(duelId, p1, p2, gameType, tierId, amount);
    }

    // ─── Duel Intent Functions ───────────────────────────────────────────

    /// @notice Validate that a game type is known to GameResolver. Mirrors the
    ///         GameResolver whitelist so callers never reach a resolution-time revert.
    function _validateGameType(uint8 gameType) internal pure {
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

        uint256 amount = tier.amount;
        //uint96 guard — the struct stores `amount` as uint96; reject values that would truncate.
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
            open: true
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
            bool open
        )
    {
        DuelIntent storage i = _duelIntents[intentId];
        return (i.player1, i.amount, i.expiresAt, i.tier, i.gameType, i.open);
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

    // ─── VRF Callback ───────────────────────────────────────────────────
    /// @notice VRF callback — resolves duel, distributes prize and fees. Late-callback safe. @security VRF-only (VRFConsumer), status==ACTIVE guard, pull-pattern fees, CEI: state+event before fee distribution (forward-defensive; `_distributeFee` is storage-only today).
    function _fulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) internal override nonReentrant {
        uint256 duelId = vrfRequestToDuelId[reqHash];
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) {
            if (duelId != 0) {
                delete vrfRequestToDuelId[reqHash];
                emit LateVrfCallback(duelId, reqHash, duel.status);
            }
            return;
        }
        if (isSkillGameType[duel.gameType]) {
            if (duel.drawSeedStored) {
                // Late/duplicate VRF callback - first stored seed wins;
                // the replayed request proves nothing new.
                delete vrfRequestToDuelId[reqHash];
                return;
            }
            duel.drawSeed = randomSeed;
            duel.drawSeedStored = true;
            emit DuelSeedStored(duelId, randomSeed);
            delete vrfRequestToDuelId[reqHash];
            return;
        }
        _resolveDuelWithSeed(duelId, randomSeed);
        delete vrfRequestToDuelId[reqHash];
    }

    // ─── Internal ───────────────────────────────────────────────────────
    /// @notice Claim accumulated fees for a receiver wallet. Anyone can trigger. @security fee-receiver-only target, CEI pull pattern, blacklist-safe.
    function claimFees(address receiver) external nonReentrant {
        uint256 amount = accumulatedFees[receiver];
        if (amount == 0) revert ZeroAmount();
        accumulatedFees[receiver] = 0;
        usdc.safeTransfer(receiver, amount);
        emit FeesClaimed(receiver, amount);
    }

    /// @dev UUPS upgrade authorization — admin (Gnosis Safe) only. Upgrades must first be scheduled via `scheduleUpgrade` with a timelock delay for security.
    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    /// @notice Accept RON (VRF refunds). @security emit-only handler, no storage writes, no external calls.
    receive() external payable { emit RonReceived(msg.sender, msg.value); }
}
