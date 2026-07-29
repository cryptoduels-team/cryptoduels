// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title MockVRFCoordinator
 * @notice Simulates Ronin VRF coordinator for Hardhat tests.
 * @dev Stores request hashes and provides a helper to trigger callbacks
 *      with controlled seeds for deterministic testing.
 */
contract MockVRFCoordinator {
    uint256 private _nonce;
    uint256 public nextRequestId;

    /// @notice Last request's params recorded for assertion in tests.
    /// @dev Real coordinator does not expose these; mock-only state to enable
    ///      mutation-killing tests against `gasPriceToFulfill` (Vault L2 VRF gas
    ///      formula). Reset implicitly on each new request.
    uint256 public lastCallbackGasLimit;
    uint256 public lastGasPriceToFulfill;
    address public lastSender;
    address public lastRefundAddr;

    event RandomnessRequested(bytes32 reqHash, address consumer);

    /**
     * @notice Simulates VRF randomness request (post OP-Stack migration signature).
     * @dev Accepts RON payment via msg.value (mimics real coordinator).
     */
    function requestRandomSeed(
        uint256 callbackGasLimit,
        uint256 gasPriceToFulfill,
        address sender,
        address refundAddr
    ) external payable returns (bytes32 reqHash) {
        lastCallbackGasLimit = callbackGasLimit;
        lastGasPriceToFulfill = gasPriceToFulfill;
        lastSender = sender;
        lastRefundAddr = refundAddr;
        unchecked {
            reqHash = keccak256(abi.encodePacked(msg.sender, ++_nonce));
        }
        emit RandomnessRequested(reqHash, msg.sender);
    }

    /**
     * @notice Simulate oracle callback with a specific seed.
     * @param consumer The VRFConsumer contract to call.
     * @param reqHash The request hash to fulfill.
     * @param randomSeed The seed to deliver.
     */
    function fulfillRandomSeed(
        address consumer,
        bytes32 reqHash,
        uint256 randomSeed
    ) external {
        _fulfill(consumer, reqHash, randomSeed);
    }

    /**
     * @notice Simulate oracle callback with a deterministic seed.
     * @param reqHash The request hash to fulfill.
     * @param randomSeed The seed to deliver.
     */
    function fulfillDeterministic(bytes32 reqHash, uint256 randomSeed) external {
        address consumer = address(uint160(uint256(keccak256(abi.encodePacked(reqHash, "consumer")))));
        _fulfill(consumer, reqHash, randomSeed);
    }

    /**
     * @notice Fulfill twice — tests idempotency of the consumer.
     * @param reqHash The request hash to fulfill.
     * @param randomSeed The seed to deliver.
     */
    function fulfillTwice(bytes32 reqHash, uint256 randomSeed) external {
        address consumer = address(uint160(uint256(keccak256(abi.encodePacked(reqHash, "consumer")))));
        _fulfill(consumer, reqHash, randomSeed);
        _fulfill(consumer, reqHash, randomSeed);
    }

    /**
     * @notice Internal fulfill helper.
     */
    function _fulfill(
        address consumer,
        bytes32 reqHash,
        uint256 randomSeed
    ) internal {
        // solhint-disable-next-line avoid-low-level-calls
        (bool success, bytes memory reason) = consumer.call(
            abi.encodeWithSignature(
                "rawFulfillRandomSeed(bytes32,uint256)",
                reqHash,
                randomSeed
            )
        );
        if (!success) {
            assembly {
                revert(add(reason, 32), mload(reason))
            }
        }
    }
}