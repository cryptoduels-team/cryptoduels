// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {VRFConsumer} from "./vendor/VRFConsumer.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {StorageSlot} from "@openzeppelin/contracts/utils/StorageSlot.sol";
import {CryptoDuelsVaultAdmin} from "./CryptoDuelsVaultAdmin.sol";
import {IGameResolver} from "./interfaces/IGameResolver.sol";

/**
 * @title CryptoDuelsVaultSkill
 * @author CryptoDuels
 * @notice Skill-duel resolution and seed management base — initialises VRF
 *         parameters and provides on-chain resolution for skill-based duels.
 * @dev Abstract base that inherits CryptoDuelsVaultAdmin; all state lives in
 *      the admin parent so no additional storage slots are introduced.
 */
abstract contract CryptoDuelsVaultSkill is
    CryptoDuelsVaultAdmin,
    ReentrancyGuard,
    VRFConsumer
{
    using StorageSlot for bytes32;

    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    /// @notice Attestor role: allowed to submit EIP-712 skill-result attestations.
    /// @dev Initially granted to `_operator` for deployment convenience.
    ///      Before mainnet the deployer MUST grant this role to a dedicated
    ///      attestation key and revoke it from the operator so that the
    ///      break-glass operator and the attestation key are separate.
    bytes32 public constant ATTESTOR_ROLE = keccak256("ATTESTOR_ROLE");

    // ─── Constants ────────────────────────────────────────────────────
    uint256 internal constant VRF_CALLBACK_GAS_LIMIT = 500_000;

    /// @notice EIP-712 domain separator type hash.
    bytes32 private constant DOMAIN_TYPE_HASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    /// @notice SkillResult struct type hash used in attestations.
    bytes32 private constant SKILL_RESULT_TYPE_HASH =
        keccak256("SkillResult(uint256 duelId,uint8 winner,bytes32 replayHash)");

    // ─── Events ─────────────────────────────────────────────────────────
    event DuelResolved(uint256 indexed duelId, address indexed winner, uint256 seed, uint8 gameType, uint256 prize, uint256 fee);
    event SkillDuelResolved(uint256 indexed duelId, address indexed winner, bytes32 replayHash, uint8 gameType, uint256 prize, uint256 fee);
    event FeesAccumulated(address indexed receiver, uint256 amount);

    // ─── Errors ─────────────────────────────────────────────────────────
    error ZeroAmount();
    error InsufficientBalance(address player, uint256 required, uint256 available);
    error PlayerInDuel(address player);
    error DuelNotActive(uint256 duelId, CryptoDuelsVaultAdmin.DuelStatus currentStatus);
    error TierNotActive(uint8 tier);
    error CancelTooEarly(uint256 duelId, uint256 currentBlock, uint256 requiredBlock);
    error DuelExpiredTooEarly(uint256 duelId, uint256 currentBlock, uint256 requiredBlock);
    error DuelExpirationNotSeeded(uint256 duelId);
    error NotDuelParticipant(uint256 duelId, address caller);
    error EmergencyCancelTooEarly(uint256 duelId);
    /// @notice Instant (VRF) duels always resolve — participant cancel is not available.
    error PlayerCancelUnavailable(uint256 duelId);
    /// @notice The fallback resolver ran before the duel reached FALLBACK_MIN_AGE.
    error FallbackTooEarly(uint256 duelId, uint256 currentBlock, uint256 requiredBlock);
    /// @notice Only the operator may resolve fallback before the permissionless window.
    error FallbackOnlyOperator(uint256 duelId, uint256 currentBlock, uint256 permissionlessAt);
    /// @notice Skill duels resolve through their engine, not the VRF fallback.
    error FallbackNotForSkillGames(uint256 duelId);
    /// @notice The fallback has not been announced for this duel.
    error FallbackNotAnnounced(uint256 duelId);
    /// @notice The target block has not been reached yet.
    error FallbackRevealNotReady(uint256 duelId, uint256 revealAtBlock, uint256 currentBlock);
    /// @notice The EVM blockhash window expired — re-announce a fresh target.
    error FallbackBlockhashExpired(uint256 duelId, uint256 revealAtBlock);
    /// @notice The fallback is already announced and the window is still open.
    error AlreadyAnnounced(uint256 duelId);
    error SelfDuel(address player);
    error InvalidWinner(uint8 winner);
    error NotSkillGame(uint256 duelId);
    error InvalidReplayHash();
    error DuelNotSettleable(CryptoDuelsVaultAdmin.DuelStatus currentStatus);
    error EscrowUnderflow(uint256 pot, uint256 totalEscrow);
    /// @notice The EIP-712 attestation is invalid (bad signature, missing role, or mismatched domain).
    error InvalidAttestation();

    // ─── Constructor ──────────────────────────────────────────────────
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(address _vrfCoordinator) VRFConsumer(_vrfCoordinator) {}

    // ─── Initializer ──────────────────────────────────────────────────
    /// @notice Initialize the vault proxy. Called once after deploy.
    /// @dev The `_owner` parameter receives DEFAULT_ADMIN_ROLE via
    ///      `_grantRole(DEFAULT_ADMIN_ROLE, _owner)`. In production the deployer
    ///      calls scripts/post-deploy/transfer-ownership.ts to transfer
    ///      DEFAULT_ADMIN_ROLE to a Gnosis Safe multisig.
    function initialize(
        /// @param _owner Address that receives DEFAULT_ADMIN_ROLE
        /// @param _operator Address with OPERATOR_ROLE for duel management
        /// @param _feeRON Address for 20% operator commission fee receiver
        /// @param _feeTreasury Address for 20% treasury fee receiver
        /// @param _feeOps Address for 60% operations fee receiver
        /// @param _gameResolver Address of the IGameResolver contract
        /// @param _usdc Address of the USDC ERC-20 token
        address _owner, address _operator, address _feeRON,
        address _feeTreasury, address _feeOps, address _gameResolver, address _usdc
    ) external reinitializer(1) {
        if (_owner == address(0) || _operator == address(0) || _feeRON == address(0) || _feeTreasury == address(0) || _feeOps == address(0) || _gameResolver == address(0) || _usdc == address(0)) revert ZeroAddress();
        __Pausable_init();
        __AccessControl_init();
        _grantRole(DEFAULT_ADMIN_ROLE, _owner);
        _grantRole(OPERATOR_ROLE, _operator);
        _grantRole(ATTESTOR_ROLE, _operator);
        feeReceiverRON = _feeRON;
        feeReceiverTreasury = _feeTreasury;
        feeReceiverOps = _feeOps;
        gameResolver = _gameResolver;
        usdc = IERC20(_usdc);
        vrfGasPriceOffset = 30 gwei;
        emergencyTimeoutBlocks = 300; // 10 min @ 2s Saigon
        vrfFeeFallback = 0.05 ether; // covers Ronin Saigon fee + buffer
        upgradeDelay = 0; // testnet — increase before mainnet
        duelExpirationBlocks = 300; // 10 min @ 2 s — the player-facing VRF SLA (ADR-0021)
        expirationBounty = 100_000; // 0.10 USDC: ~100x the gas cost of expireDuel, so anyone is paid to do it
        _reentrancyGuardStorageSlot().getUint256Slot().value = 1; // OZ v5.6 RG constructor doesn't run in proxies
    }

    // ─── VRF Resolution ─────────────────────────────────────────────────
    /// @dev Resolution logic for VRF-decided (chance) duels. Called from the
    ///      VRF callback in CryptoDuelsVault after the seed is fulfilled.
    function _resolveDuelWithSeed(uint256 duelId, uint256 seed) internal {
        Duel storage duel = duels[duelId];
        uint8 winner = IGameResolver(gameResolver).resolve(duel.gameType, seed);
        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        (uint256 prize, uint256 fee) = _settleDuel(duel, winnerAddr);
        emit DuelResolved(duelId, winnerAddr, seed, duel.gameType, prize, fee);
        if (fee > 0) _distributeFee(fee);
        activeDuelCount--;
    }

    /**
     * @notice Settle a duel's accounting exactly once. The duel MUST be
     *         `ACTIVE` — enforced by both the caller and this function
     *         (reverts `DuelNotSettleable` if the status has changed) — and
     *         callers MUST emit their typed resolution event AFTER this call
     *         and distribute fees only after the emit, so resolution logs
     *         always precede `FeesAccumulated` logs.
     * @dev Single source of truth for settlement accounting. Pure state
     *      transition — no events and no external calls — but mutates
     *      vault-level state beyond the `duel` struct (`inDuel`, `balances`,
     *      `totalEscrow` live in the admin parent), so it only ever runs
     *      against a storage duel of this vault. Fail-safe guards: reverts
     *      unless the duel is `ACTIVE` and escrow covers the pot, so a
     *      future call site cannot double-credit or corrupt escrow.
     * @return prize Winner credit (pot minus fee).
     * @return fee Operator fee charged on the pot (0 when tier feeBps is 0).
     */
    function _settleDuel(
        Duel storage duel,
        address winnerAddr
    ) internal returns (uint256 prize, uint256 fee) {
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotSettleable(duel.status);
        TierConfig memory tier = tiers[duel.tier];
        uint256 pot = duel.amount * 2;
        if (totalEscrow < pot) revert EscrowUnderflow(pot, totalEscrow);
        fee = (pot * _matchedFeeBps(duel)) / 10_000;
        prize = pot - fee;
        duel.status = DuelStatus.RESOLVED;
        inDuel[duel.player1] = false;
        inDuel[duel.player2] = false;
        balances[winnerAddr] += prize;
        totalEscrow -= pot;
        // Defensive: clears a stale VRF request hash — set at creation for
        // chance duels, or via requestDuelSeed if an admin flipped a skill
        // duel to chance mid-flight (the callback then resolves it here).
        duel.vrfRequestHash = bytes32(0);
    }

    /// @dev Accumulate fee: 20% RON, 20% Treasury, 60% Ops (remainder avoids rounding loss).
    function _distributeFee(uint256 fee) internal {
        uint256 feeRON = (fee * 2_000) / 10_000;
        uint256 feeTreasury = feeRON;
        uint256 feeOps = fee - feeRON - feeTreasury;
        accumulatedFees[feeReceiverRON] += feeRON;
        emit FeesAccumulated(feeReceiverRON, feeRON);
        accumulatedFees[feeReceiverTreasury] += feeTreasury;
        emit FeesAccumulated(feeReceiverTreasury, feeTreasury);
        accumulatedFees[feeReceiverOps] += feeOps;
        emit FeesAccumulated(feeReceiverOps, feeOps);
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

        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        (uint256 prize, uint256 fee) = _settleDuel(duel, winnerAddr);
        emit SkillDuelResolved(duelId, winnerAddr, replayHash, duel.gameType, prize, fee);
        if (fee > 0) _distributeFee(fee);
        activeDuelCount--;
    }

    /**
     * @notice Permissionlessly settle a skill duel via an EIP-712 attestation.
     *         Anyone can submit — the attestation is verified on-chain and the
     *         recovered signer MUST hold OPERATOR_ROLE.  The prize/fee split is
     *         identical to `resolveSkillDuel` so the worker listener stays
     *         compatible.
     * @dev Domain: {name:"CryptoDuels", version:"1", chainId, verifyingContract}.
     *      Struct:  SkillResult(duelId,winner,replayHash).
     *      Reverts with `InvalidAttestation` if recovery fails, the role is
     *      missing, or the domain/struct does not match the submitted values.
     */
    function settleSkillDuel(
        uint256 duelId,
        uint8 winner,
        bytes32 replayHash,
        bytes memory attestation
    ) external nonReentrant {
        Duel storage duel = duels[duelId];
        if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive(duelId, duel.status);
        if (!isSkillGameType[duel.gameType]) revert NotSkillGame(duelId);
        if (winner != 1 && winner != 2) revert InvalidWinner(winner);
        if (replayHash == bytes32(0)) revert InvalidReplayHash();

        // Rebuild the EIP-712 digest using precomputed type hashes.
        bytes32 _nameHash = keccak256("CryptoDuels");
        bytes32 _versionHash = keccak256("1");
        // Domain separator: keccak256(typeHash || nameHash || versionHash || chainId || address)
        bytes32 _domainSeparator = keccak256(abi.encode(
            DOMAIN_TYPE_HASH, _nameHash, _versionHash, block.chainid, address(this)
        ));
        // Struct hash
        bytes32 _structHash = keccak256(abi.encode(
            SKILL_RESULT_TYPE_HASH, duelId, winner, replayHash
        ));
        // Full EIP-712 digest: keccak256("\x19\x01" || domainSeparator || structHash)
        bytes32 _digest = keccak256(abi.encodePacked("\x19\x01", _domainSeparator, _structHash));

        // Recover signer and verify attestation role.
        address _signer = ECDSA.recover(_digest, attestation);
        if (!hasRole(ATTESTOR_ROLE, _signer)) revert InvalidAttestation();

        // Same settlement path as resolveSkillDuel.
        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        (uint256 prize, uint256 fee) = _settleDuel(duel, winnerAddr);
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
        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;
        (uint256 prize, uint256 fee) = _settleDuel(duel, winnerAddr);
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

}
