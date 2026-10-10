// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title TestnetVRFCoordinator
 * @author CryptoDuels
 * @notice Testnet-only VRF coordinator with deferred fulfillment.
 * @dev NEVER deploy to mainnet. Uses block.prevrandao for randomness which is
 *      not cryptographically secure but sufficient for testnet gameplay testing.
 *
 *      Fulfillment contract (v2): one failing consumer callback must NEVER block
 *      the healthy requests in the queue. The v1 `fulfillPending()` reverted the
 *      whole batch on the first failed callback (`CallbackFailed`), so a single
 *      stale consumer (e.g. a vault whose immutable coordinator points elsewhere,
 *      reverting `OnlyCoordinatorCanFulfill`) poisoned the queue permanently and
 *      hung every instant duel until the reaper refunded it (live Saigon incident,
 *      2026-10-10). v2 drops failed requests (with a `RandomnessFailed` event),
 *      fulfills per-request via `fulfillRequest(index)`, and bounds each batch to
 *      `MAX_BATCH` entries so callers cannot exceed block gas limits.
 *
 * @custom:security TESTNET-ONLY — block.timestamp and block.prevrandao are used
 *      as pseudo-random sources. On mainnet, the official Ronin VRF Coordinator
 *      provides cryptographically secure randomness. This contract exists solely
 *      to unblock testnet gameplay without depending on Ronin's testnet VRF
 *      infrastructure.
 */
contract TestnetVRFCoordinator {
    /// @notice A VRF request pending fulfillment.
    /// @dev Deliberately stores NO randomness: the seed is drawn only when the
    ///      fulfillment transaction executes (commit(request) → reveal(fulfill)),
    ///      so nobody can read or recompute the outcome before the duel settles.
    struct PendingRequest {
        address consumer;
        address refundAddr;
        uint256 fee;
        bytes32 reqHash;
        uint256 callbackGasLimit; // caller-supplied gas bound for the consumer callback
    }

    /// @notice Maximum requests processed per `fulfillPending()` call — bounds gas.
    uint256 public constant MAX_BATCH = 50;

    /// @notice Maximum gas forwarded to a single consumer callback. Prevents a
    ///         deliberately gas-burning consumer from exhausting the entire tx.
    ///         Set to match the vault's VRF_CALLBACK_GAS_LIMIT so a valid request
    ///         never gets penalized.
    uint256 public constant MAX_CALLBACK_GAS_LIMIT = 500_000;

    /// @notice All pending VRF requests awaiting fulfillment.
    PendingRequest[] public pendingRequests;
    uint256 private _nonce;

    /// @notice The deployer address — only account allowed to fulfill requests.
    address public immutable owner;

    /// @notice Sum of fees held after failed refunds — the ONLY amount
    ///         `sweepStuckRefunds` may move, never in-flight request fees.
    uint256 public totalStuckRefunds;

    /// @notice Caller is not the coordinator owner.
    error OnlyOwner();
    /// @notice Request index does not exist in the current pending array.
    error IndexOutOfBounds(uint256 index, uint256 length);
    /// @notice The sweep destination rejected the transfer.
    error SweepFailed(address to);

    /// @notice Emitted when a request cannot be delivered; the request is dropped
    ///         (never retried) so it cannot poison the queue.
    event RandomnessFailed(bytes32 indexed reqHash, address indexed consumer);

    /// @notice Emitted when a fee refund cannot be delivered; the fee stays held
    ///         by this contract (recoverable via sweepStuckRefunds) instead of
    ///         reverting the batch.
    event RefundStuck(bytes32 indexed reqHash, address indexed refundAddr, uint256 fee);

    /// @notice Emitted when stuck refund fees are swept to `to`.
    event StuckRefundsSwept(address indexed to, uint256 amount);

    constructor() {
        owner = msg.sender;
    }

    /// @notice Emitted when a new randomness request is queued.
    /// @param reqHash The request identifier.
    /// @param consumer The contract that will receive the callback.
    event RandomnessRequested(bytes32 indexed reqHash, address indexed consumer);

    /// @notice Emitted when a pending request is fulfilled.
    /// @param reqHash The request identifier.
    /// @param randomSeed The pseudo-random seed delivered to the consumer.
    event RandomnessFulfilled(bytes32 indexed reqHash, uint256 indexed randomSeed);

    /// @notice Queue a randomness request for deferred fulfillment.
    /// @return reqHash The request identifier.
    function requestRandomSeed(
        uint256 callbackGasLimit,
        uint256 /* gasPrice */,
        address consumer,
        address refundAddr
    ) external payable returns (bytes32 reqHash) {
        // @security The reqHash is ONLY a request identifier (commit). The seed
        // is derived at FULFILL time from that block's prevrandao/parent hash —
        // unknowable when the duel is created, so there is nothing to leak and
        // no cancel-griefing window. Mainnet uses Ronin VRF Coordinator.
        ++_nonce;
        reqHash = keccak256(abi.encode(
            block.timestamp, block.prevrandao, msg.sender, _nonce
        ));

        pendingRequests.push(PendingRequest({
            consumer: consumer,
            refundAddr: refundAddr,
            fee: msg.value,
            reqHash: reqHash,
            callbackGasLimit: callbackGasLimit
        }));

        emit RandomnessRequested(reqHash, consumer);
        return reqHash;
    }

    /// @notice Fulfill up to MAX_BATCH pending requests, newest first.
    /// @dev Skip-on-failure: a consumer whose callback reverts is dropped with a
    ///      `RandomnessFailed` event instead of reverting the batch — a single
    ///      stale consumer can never poison the queue again. Removal is O(1)
    ///      per request (array pop), so batch gas never scales with queue depth.
    ///      Delivery order is newest-first; requests are independent, so order
    ///      carries no fairness weight (the worker drains by repeating calls).
    function fulfillPending() external onlyOwner {
        _fulfillBatch(MAX_BATCH);
    }

    /// @notice Fulfill exactly one pending request by current array position.
    /// @param index Position in the CURRENT array. Removal is swap-and-pop, so
    ///        indices of remaining entries shift unpredictably after ANY call —
    ///        callers must re-read `pendingRequests(i)` between calls and never
    ///        hold stale indices. For incremental draining, prefer repeated
    ///        `fulfillRequest(0)` or batch `fulfillPending()` calls.
    function fulfillRequest(uint256 index) external onlyOwner {
        if (index >= pendingRequests.length) {
            revert IndexOutOfBounds(index, pendingRequests.length);
        }
        PendingRequest memory req = pendingRequests[index];
        _removeAt(index);
        _deliver(req);
    }

    /// @dev CEI: pop each request (state) BEFORE its external calls. O(1) per
    ///      request — no shift loops, so a deep queue can never OOG the drain.
    function _fulfillBatch(uint256 maxCount) private {
        uint256 count = pendingRequests.length > maxCount ? maxCount : pendingRequests.length;
        for (uint256 i = 0; i < count; ++i) {
            PendingRequest memory req = pendingRequests[pendingRequests.length - 1];
            pendingRequests.pop();
            _deliver(req);
        }
    }

    /// @dev Owner gate shared by fulfillPending/fulfillRequest/sweepStuckRefunds.
    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    /// @dev Deliver one request. A failing callback is dropped (event), not a revert.
    ///      Gas forwarded is bounded by `MAX_CALLBACK_GAS_LIMIT` so one burning
    ///      consumer cannot exhaust the entire tx and poison the queue.
    function _deliver(PendingRequest memory req) private {
        // Reveal: the seed exists only from this block onward. prevrandao + the
        // parent hash + the unique reqHash give a per-request, per-block draw.
        uint256 randomSeed = uint256(keccak256(
            abi.encode(block.prevrandao, blockhash(block.number - 1), req.reqHash)
        ));
        uint256 gasForward = req.callbackGasLimit > MAX_CALLBACK_GAS_LIMIT
            ? MAX_CALLBACK_GAS_LIMIT
            : req.callbackGasLimit;

        (bool ok,) = req.consumer.call{gas: gasForward}(
            abi.encodeWithSignature(
                "rawFulfillRandomSeed(bytes32,uint256)",
                req.reqHash,
                randomSeed
            )
        );
        if (ok) {
            emit RandomnessFulfilled(req.reqHash, randomSeed);
        } else {
            emit RandomnessFailed(req.reqHash, req.consumer);
        }
        _refund(req);
    }

    /// @dev Refund the request fee. Never reverts: a stuck refund is emitted
    ///      (fee stays held by this contract) so it cannot poison the batch.
    function _refund(PendingRequest memory req) private {
        if (req.fee > 0 && req.refundAddr != address(0)) {
            (bool refunded,) = req.refundAddr.call{value: req.fee}("");
            if (!refunded) {
                totalStuckRefunds += req.fee;
                emit RefundStuck(req.reqHash, req.refundAddr, req.fee);
            }
        }
    }

    /// @dev Swap-and-pop removal — O(1), order of remaining entries not preserved.
    function _removeAt(uint256 index) private {
        uint256 last = pendingRequests.length - 1;
        if (index != last) {
            pendingRequests[index] = pendingRequests[last];
        }
        pendingRequests.pop();
    }

    /// @notice Recover fees held by stuck refunds (RefundStuck). Sweeps ONLY
    ///         `totalStuckRefunds` — fees of in-flight pending requests stay
    ///         untouched, so a sweep can never break a future fulfillment.
    ///         Owner-only; testnet dust recovery.
    /// @param to Destination for the stuck amount.
    function sweepStuckRefunds(address payable to) external onlyOwner {
        uint256 amount = totalStuckRefunds > address(this).balance
            ? address(this).balance
            : totalStuckRefunds;
        if (amount == 0) return; // nothing stuck — nothing to sweep
        // CEI: counter + event BEFORE the transfer — a reentrant `to` must see
        // the updated counter or it could drain more than is actually stuck.
        totalStuckRefunds -= amount;
        emit StuckRefundsSwept(to, amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert SweepFailed(to);
    }

    /// @notice Number of pending VRF requests.
    function pendingCount() external view returns (uint256) {
        return pendingRequests.length;
    }

    /// @notice Always returns 0 — VRF is free on testnet.
    function estimateRequestRandomFee(uint256, uint256) external pure returns (uint256) {
        return 0;
    }

    /// @notice Always returns true — everyone is whitelisted on testnet.
    function isWhitelisted(address) external pure returns (bool) {
        return true;
    }

    /// @notice Accept RON for VRF fee refunds.
    receive() external payable {}
}
