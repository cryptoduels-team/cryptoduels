// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title TestnetVRFCoordinator
 * @author CryptoDuels
 * @notice Testnet-only VRF coordinator with deferred fulfillment.
 * @dev NEVER deploy to mainnet. Uses block.prevrandao for randomness which is
 *      not cryptographically secure but sufficient for testnet gameplay testing.
 *
 *      Previous version fulfilled synchronously in the same tx as createDuel,
 *      but CryptoDuelsVault.createDuel has a nonReentrant modifier, so the
 *      callback was silently blocked by the reentrancy guard.
 *
 *      This version stores pending requests and fulfills them in a separate tx
 *      via fulfillPending(), called by the worker after createDuel confirms.
 *
 * @custom:security TESTNET-ONLY — block.timestamp and block.prevrandao are used
 *      as pseudo-random sources. On mainnet, the official Ronin VRF Coordinator
 *      (0x16a62a...) provides cryptographically secure randomness. This contract
 *      exists solely to unblock testnet gameplay without depending on Ronin's
 *      testnet VRF infrastructure.
 */
contract TestnetVRFCoordinator {
    /// @notice A VRF request pending fulfillment.
    struct PendingRequest {
        address consumer;
        address refundAddr;
        uint256 fee;
        bytes32 reqHash;
        uint256 seed;
    }

    /// @notice All pending VRF requests awaiting fulfillPending().
    PendingRequest[] public pendingRequests;
    uint256 private _nonce;

    /// @notice The deployer address — only account allowed to call fulfillPending().
    address public immutable owner;

    error CallbackFailed(bytes32 reqHash);
    error RefundFailed(address refundAddr);
    error OnlyOwner();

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
        // @security TESTNET-ONLY: prevrandao is miner-influenceable on PoA chains.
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

    /// @notice Fulfill all pending VRF requests. Called by worker after createDuel.
    /// @dev Restricted to owner to prevent front-running or griefing on testnet.
    function fulfillPending() external {
        if (msg.sender != owner) revert OnlyOwner();
        // CEI: copy to memory and delete storage before external calls
        PendingRequest[] memory reqs = pendingRequests;
        delete pendingRequests;

        for (uint256 i = 0; i < reqs.length; ++i) {
            PendingRequest memory req = reqs[i];

            (bool ok,) = req.consumer.call(
                abi.encodeWithSignature(
                    "rawFulfillRandomSeed(bytes32,uint256)",
                    req.reqHash,
                    req.seed
                )
            );
            if (!ok) revert CallbackFailed(req.reqHash);

            emit RandomnessFulfilled(req.reqHash, req.seed);

            // Refund fee
            if (req.fee > 0 && req.refundAddr != address(0)) {
                (bool refunded,) = req.refundAddr.call{value: req.fee}("");
                if (!refunded) revert RefundFailed(req.refundAddr);
            }
        }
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
