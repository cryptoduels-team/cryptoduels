// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

/**
 * @title MockConsumer
 * @notice Simple consumer for VRF cross-validation tests.
 *         Records the latest request hash and seed for assertion.
 */
contract MockConsumer {
    receive() external payable {}

    address public coordinator;
    bytes32 public latestReqHash;
    uint256 public latestSeed;
    uint256 public fulfillCount;

    function setCoordinator(address c) external {
        coordinator = c;
    }

    function requestRandomSeed(
        uint256 callbackGasLimit,
        uint256 gasPrice,
        address consumer,
        address refundAddress
    ) external payable returns (bytes32) {
        (bool success, bytes memory data) = address(coordinator).call{
            value: msg.value
        }(
            abi.encodeWithSelector(
                IVRFCoordinatorForConsumers.requestRandomSeed.selector,
                callbackGasLimit,
                gasPrice,
                consumer,
                refundAddress
            )
        );
        require(success, "VRF call failed");
        return abi.decode(data, (bytes32));
    }

    function rawFulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) external {
        latestReqHash = reqHash;
        latestSeed = randomSeed;
        fulfillCount++;
    }
}

interface IVRFCoordinatorForConsumers {
    function requestRandomSeed(
        uint256 callbackGasLimit,
        uint256 gasPrice,
        address consumer,
        address refundAddress
    ) external payable returns (bytes32);
}