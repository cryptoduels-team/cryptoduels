// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title VRFConsumer
 * @notice Base contract for consuming Ronin VRF randomness.
 * @dev Ported from https://github.com/ronin-chain/ronin-random-beacon
 *      The coordinator calls `rawFulfillRandomSeed` externally, which
 *      verifies the caller and routes to the internal `_fulfillRandomSeed`
 *      override in the consuming contract.
 */
abstract contract VRFConsumer {
    /// @notice Address of the Ronin VRF Coordinator.
    address private immutable _vrfCoordinator;

    error OnlyCoordinatorCanFulfill(address have, address want);
    error VRFRequestFailed();

    /// @param coordinator Address of the VRF Coordinator contract.
    constructor(address coordinator) {
        _vrfCoordinator = coordinator;
    }

    /**
     * @notice Called by the VRF Coordinator to deliver randomness.
     * @dev MUST NOT be overridden. Override `_fulfillRandomSeed` instead.
     */
    function rawFulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) external {
        if (msg.sender != _vrfCoordinator) {
            revert OnlyCoordinatorCanFulfill(msg.sender, _vrfCoordinator);
        }
        _fulfillRandomSeed(reqHash, randomSeed);
    }

    /**
     * @notice Request randomness from the VRF Coordinator.
     * @dev Post OP-Stack migration, the coordinator exposes `requestRandomSeed`
     *      with an extra `_refundAddress` parameter for unused RON refunds.
     * @param fee RON to send as payment (msg.value from createDuel).
     * @param callbackGasLimit Gas budget for the callback.
     * @param gasPriceToFulfill Gas price the oracle should use.
     * @param sender Address context for the request.
     * @param refundAddr Address to refund unused RON (typically the operator).
     * @return reqHash The request identifier.
     */
    function _requestRandomness(
        uint256 fee,
        uint256 callbackGasLimit,
        uint256 gasPriceToFulfill,
        address sender,
        address refundAddr
    ) internal returns (bytes32 reqHash) {
        // solhint-disable-next-line avoid-low-level-calls
        (bool success, bytes memory result) = _vrfCoordinator.call{value: fee}(
            abi.encodeWithSignature(
                "requestRandomSeed(uint256,uint256,address,address)",
                callbackGasLimit,
                gasPriceToFulfill,
                sender,
                refundAddr
            )
        );
        if (!success) revert VRFRequestFailed();
        reqHash = abi.decode(result, (bytes32));
    }

    /**
     * @notice Override this to handle the VRF callback.
     * @param reqHash The request hash from `_requestRandomness`.
     * @param randomSeed The random value delivered by the oracle.
     */
    function _fulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) internal virtual;

    /**
     * @notice Returns the VRF Coordinator address.
     */
    function vrfCoordinator() public view returns (address) {
        return _vrfCoordinator;
    }
}
