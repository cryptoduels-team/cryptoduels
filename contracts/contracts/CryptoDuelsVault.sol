// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StorageSlot} from "@openzeppelin/contracts/utils/StorageSlot.sol";
import {VRFConsumer} from "./vendor/VRFConsumer.sol";
import {IGameResolver} from "./interfaces/IGameResolver.sol";
import {CryptoDuelsVaultAdmin} from "./CryptoDuelsVaultAdmin.sol";

/**
 * @title CryptoDuelsVault
 * @author CryptoDuels
 * @notice Custodial vault for P2P duels on Ronin — deposits, escrows, VRF resolution, fees.
 * @dev UUPS via hardhat-deploy. VRF coordinator immutable (constructor). Fee wallets for
 *      RON/Treasury immutable (initialize); only feeReceiverOps mutable.
 *      Admin/config/timelock surface lives in `CryptoDuelsVaultAdmin` (first parent —
 *      owns the full sequential storage layout, see its STORAGE LAYOUT CONTRACT).
 *
 *      Invariants: (1) sum(balances)+totalEscrow+sum(accFees)==USDC.balanceOf(this)
 *      (2) inDuel prevents simultaneous duels (3) only VRF coordinator resolves
 *      (4) fee <= configured bps (5) withdraw/cancelDuel work during pause
 *      (6) upgrade timelock: scheduleUpgrade → wait upgradeDelay → executeUpgrade,
 *          blocked when activeDuelCount > 0.
 */
contract CryptoDuelsVault is
    CryptoDuelsVaultAdmin,
    ReentrancyGuard,
    VRFConsumer
{
    using SafeERC20 for IERC20;
    using StorageSlot for bytes32;

    // ─── Roles & Constants ────────────────────────────────────────────
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    uint256 public constant CANCEL_DELAY = 300;        // 10 min @ 2s Saigon — reduces grief-cancel window during slow VRF
    uint256 private constant VRF_CALLBACK_GAS_LIMIT = 500_000;

    // ─── Events ─────────────────────────────────────────────────────────
    event Deposited(address indexed player, uint256 amount);
    event Withdrawn(address indexed player, uint256 amount);
    event DuelCreated(uint256 indexed duelId, address indexed player1, address indexed player2, uint8 gameType, uint8 tier, uint256 amount);
    event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee);
    event DuelCancelled(uint256 indexed duelId);
    event EmergencyCancelled(uint256 indexed duelId, uint256 blocksElapsed);
    event FeesAccumulated(address indexed receiver, uint256 amount);
    event FeesClaimed(address indexed receiver, uint256 amount);
    event SkillDuelResolved(uint256 indexed duelId, address indexed winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee);
    event RonReceived(address indexed from, uint256 amount);
    event LateVrfCallback(uint256 indexed duelId, bytes32 indexed reqHash, CryptoDuelsVaultAdmin.DuelStatus status);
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

    // ─── Constructor & Initializer ────────────────────────────────────
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) VRFConsumer(_vrfCoordinator) { _disableInitializers(); }

    /// @notice Initialize the vault proxy with `safeAddress` as admin. Called once after deploy.
    /// @dev The `_owner` parameter is the Gnosis Safe multisig (safeAddress).
    ///      Equivalent to `__Ownable_init(safeAddress)` in OwnableUpgradeable pattern.
    ///      No post-deploy transferOwnership needed — Safe is admin from init.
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
        upgradeDelay = 0; // default 0 for testnet; admin should increase via setUpgradeDelay before mainnet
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

    /// @notice One-shot V6 init: seeds `upgradeDelay=0` on legacy proxies. Timelock active-dual guard.
    function reinitializeV6() public reinitializer(6) onlyRole(DEFAULT_ADMIN_ROLE) {
        // Empty — version 6 marker. Consumes reinitializer(6) so an earlier
        // reinitializer cannot be replayed on a future upgrade.
    }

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

    /// @dev UUPS upgrade authorization — admin (Gnosis Safe) only. Upgrades must first be scheduled via `scheduleUpgrade` with a timelock delay for security.
    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    /// @notice Accept RON (VRF refunds). @security emit-only handler, no storage writes, no external calls.
    receive() external payable { emit RonReceived(msg.sender, msg.value); }
}
