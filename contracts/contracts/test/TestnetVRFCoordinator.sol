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
    /// @title Testnet-only deferred VRF coordinator
    /// @author CryptoDuels
    /// @notice A VRF request pending fulfillment.
    struct PendingRequest {
        address consumer;
        address refundAddr;
        uint256 fee;
        bytes32 reqHash;
        uint256 seed;
    }

    /// @notice Maximum requests processed per `fulfillPending()` call — bounds gas.
    uint256 public constant MAX_BATCH = 50;

    /// @notice All pending VRF requests awaiting fulfillment.
    PendingRequest[] public pendingRequests;
    uint256 private _nonce;

    /// @notice The deployer address — only account allowed to fulfill requests.
    address public immutable owner;

    error OnlyOwner();
    error IndexOutOfBounds(uint256 index, uint256 length);

    /// @notice Emitted when a request cannot be delivered; the request is dropped
    ///         (never retried) so it cannot poison the queue.
    event RandomnessFailed(bytes32 indexed reqHash, address indexed consumer);

    /// @notice Emitted when a fee refund cannot be delivered; the fee stays held
    ///         by this contract (receive) instead of reverting the batch.
    event RefundStuck(address indexed refundAddr, uint256 fee);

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
        uint256 /* callbackGasLimit */,
        uint256 /* gasPrice */,
        address consumer,
        address refundAddr
    ) external payable returns (bytes32 reqHash) {
        // @security TESTNET-ONLY: prevrandao is validator-influenceable on PoA/L2 chains.
        // Mainnet uses Ronin VRF Coordinator with provably fair randomness.
        ++_nonce;
        uint256 seed = uint256(keccak256(abi.encodePacked(
            block.timestamp, block.prevrandao, msg.sender, _nonce
        )));
        reqHash = bytes32(seed);

        pendingRequests.push(PendingRequest({
            consumer: consumer,
            refundAddr: refundAddr,
            fee: msg.value,
            reqHash: reqHash,
            seed: seed
        }));

        emit RandomnessRequested(reqHash, consumer);
        return reqHash;
    }

    /// @notice Fulfill up to MAX_BATCH pending requests, oldest first.
    /// @dev Skip-on-failure: a consumer whose callback reverts is dropped with a
    ///      `RandomnessFailed` event instead of reverting the batch — a single
    ///      stale consumer can never poison the queue again.
    function fulfillPending() external {
        if (msg.sender != owner) revert OnlyOwner();
        _fulfillBatch(MAX_BATCH);
    }

    /// @notice Fulfill exactly one pending request by index (oldest = 0).
    /// @dev Lets the worker drain the queue incrementally at predictable gas.
    function fulfillRequest(uint256 index) external {
        if (msg.sender != owner) revert OnlyOwner();
        if (index >= pendingRequests.length) {
            revert IndexOutOfBounds(index, pendingRequests.length);
        }
        PendingRequest memory req = pendingRequests[index];
        _removeAt(index);
        _deliver(req);
    }

    /// @dev CEI: copy the batch out, shrink storage, then make external calls.
    function _fulfillBatch(uint256 maxCount) private {
        uint256 total = pendingRequests.length;
        uint256 count = total > maxCount ? maxCount : total;

        PendingRequest[] memory batch = new PendingRequest[](count);
        for (uint256 i = 0; i < count; ++i) {
            batch[i] = pendingRequests[i];
        }
        // Shift the remainder to the front, then shrink the array tail.
        for (uint256 i = count; i < total; ++i) {
            pendingRequests[i - count] = pendingRequests[i];
        }
        for (uint256 i = 0; i < count; ++i) {
            pendingRequests.pop();
        }

        for (uint256 i = 0; i < count; ++i) {
            _deliver(batch[i]);
        }
    }

    /// @dev Deliver one request. A failing callback is dropped (event), not a revert.
    function _deliver(PendingRequest memory req) private {
        (bool ok,) = req.consumer.call(
            abi.encodeWithSignature(
                "rawFulfillRandomSeed(bytes32,uint256)",
                req.reqHash,
                req.seed
            )
        );
        if (ok) {
            emit RandomnessFulfilled(req.reqHash, req.seed);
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
            if (!refunded) emit RefundStuck(req.refundAddr, req.fee);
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
