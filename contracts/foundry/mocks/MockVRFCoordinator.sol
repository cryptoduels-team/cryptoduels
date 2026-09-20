// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Deterministic VRF Coordinator mock for Foundry invariant testing.
/// @dev Replaces Ronin VRF in tests. Records request ID counters and allows
///      the test handler to fulfill randomness with known seeds.
contract MockVRFCoordinator {
    error MockVRFulfillFailed();
    /// @notice Next sequential request ID (used as bytes32 reqHash).
    uint256 public nextRequestId;

    /// @notice Tracks which consumer requested each request hash.
    mapping(bytes32 => address) public requestConsumers;

    /// @notice Prevents duplicate VRF fulfillments.
    mapping(bytes32 => bool) public alreadyFulfilled;

    /// @notice Emitted when a random seed request is recorded.
    event RandomSeedRequested(bytes32 indexed reqHash, address indexed consumer);

    /// @notice Emitted when a seed is fulfilled for a request.
    event RandomSeedFulfilled(bytes32 indexed reqHash, uint256 seed);

    /**
     * @notice Request a random seed. Records the caller as the consumer.
     * @param _callbackGasLimit Gas budget (ignored in mock).
     * @param _gasPriceToFulfill Gas price (ignored in mock).
     * @return reqHash The request identifier.
     */
    function requestRandomSeed(
        uint256 _callbackGasLimit,
        uint256 _gasPriceToFulfill
    ) external payable returns (bytes32 reqHash) {
        uint256 id = ++nextRequestId;
        reqHash = bytes32(id);
        emit RandomSeedRequested(reqHash, msg.sender);
    }

    /**
     * @notice Request a random seed — vault-compatible signature.
     * @dev The vault calls requestRandomSeed with 4 params (sender+refundAddr).
     *      We record the sender as the consumer for VRF callback routing.
     */
    function requestRandomSeed(
        uint256 _callbackGasLimit,
        uint256 _gasPriceToFulfill,
        address _sender,
        address
    ) external payable returns (bytes32 reqHash) {
        uint256 id = ++nextRequestId;
        reqHash = bytes32(id);
        requestConsumers[reqHash] = _sender;
        emit RandomSeedRequested(reqHash, _sender);
    }

    /**
     * @notice Set the consumer for a request (for test setup).
     */
    function setRequestConsumer(bytes32 reqHash, address consumer) external {
        requestConsumers[reqHash] = consumer;
    }

    /**
     * @notice Fulfill a VRF request with a specific seed.
     * @param reqHash The request hash to fulfill.
     * @param seed The exact random seed to deliver.
     * @param consumer The VRF consumer contract address.
     */
    function fulfill(bytes32 reqHash, uint256 seed, address consumer) external {
        _fulfill(reqHash, seed, consumer);
    }

    /**
     * @notice Fulfill a VRF request with a specific seed (backward compat).
     * @dev Uses stored consumer from requestConsumers.
     */
    function fulfill(bytes32 reqHash, uint256 seed) external {
        _fulfill(reqHash, seed, address(0));
    }

    /**
     * @notice Fulfill twice — tests idempotency.
     * @dev Only the first call executes; the second is a no-op.
     * @param reqHash The request hash to fulfill.
     * @param seed The exact random seed to deliver.
     * @param consumer The VRF consumer contract address.
     */
    function fulfillTwice(bytes32 reqHash, uint256 seed, address consumer) external {
        _fulfill(reqHash, seed, consumer);
    }

    /**
     * @notice Fulfill twice — tests idempotency (backward compat).
     * @dev Uses stored consumer from requestConsumers.
     */
    function fulfillTwice(bytes32 reqHash, uint256 seed) external {
        _fulfill(reqHash, seed, address(0));
    }

    /**
     * @notice Internal fulfillment — routes to the consumer's rawFulfillRandomSeed.
     */
    function _fulfill(bytes32 reqHash, uint256 seed, address consumer) internal {
        if (alreadyFulfilled[reqHash]) return;
        alreadyFulfilled[reqHash] = true;

        // If consumer is provided, use it; otherwise fall back to stored consumer
        if (consumer == address(0)) {
            consumer = requestConsumers[reqHash];
        }
        if (consumer == address(0)) revert MockVRFulfillFailed();

        // solhint-disable-next-line avoid-low-level-calls
        (bool success, ) = consumer.call(abi.encodeWithSelector(
            bytes4(keccak256("rawFulfillRandomSeed(bytes32,uint256)")),
            reqHash,
            seed
        ));
        require(success, MockVRFulfillFailed());
        emit RandomSeedFulfilled(reqHash, seed);
    }
}