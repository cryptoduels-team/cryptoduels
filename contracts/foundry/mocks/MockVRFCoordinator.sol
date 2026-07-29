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
    event RandomSeedRequested(bytes32 indexed reqHash, address indexed consumer, uint256 duelId);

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
        requestConsumers[reqHash] = msg.sender;
        emit RandomSeedRequested(reqHash, msg.sender, 0);
    }

    /**
     * @notice Fulfill with a deterministic seed derived from the duelId.
     * @param reqHash The request hash to fulfill.
     * @param duelId Used to derive a deterministic seed via keccak256.
     */
    function fulfillDeterministic(bytes32 reqHash, uint256 duelId) external {
        uint256 seed = uint256(keccak256(abi.encodePacked(reqHash, duelId)));
        _fulfill(reqHash, seed);
    }

    /**
     * @notice Fulfill with a specific seed value.
     * @param reqHash The request hash to fulfill.
     * @param seed The exact random seed to deliver.
     */
    function fulfillWithSeed(bytes32 reqHash, uint256 seed) external {
        _fulfill(reqHash, seed);
    }

    /**
     * @notice Fulfill twice — tests idempotency.
     * @dev First call succeeds, second call returns early via guard.
     */
    function fulfillTwice(bytes32 reqHash, uint256 seed) external {
        _fulfill(reqHash, seed);
        // Second call — guard prevents double-fulfill
        if (alreadyFulfilled[reqHash]) {
            return;
        }
        _fulfill(reqHash, seed);
    }

    /**
     * @notice Internal fulfillment — routes to the consumer's rawFulfillRandomSeed.
     */
    function _fulfill(bytes32 reqHash, uint256 seed) internal {
        emit RandomSeedFulfilled(reqHash, seed);
        address consumer = requestConsumers[reqHash];
        if (consumer == address(0)) return;
        // solhint-disable-next-line avoid-low-level-calls
        (bool success, ) = consumer.call(abi.encodeWithSelector(
            bytes4(keccak256("rawFulfillRandomSeed(bytes32,uint256)")),
            reqHash,
            seed
        ));
        require(success, MockVRFulfillFailed());
        alreadyFulfilled[reqHash] = true;
    }
}
