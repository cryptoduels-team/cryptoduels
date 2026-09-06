// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title MinimalVRFConsumer
 * @notice Throwaway VRF consumer for oracle health probe on Saigon testnet.
 * @dev Deploys via script, requests randomness, waits for callback.
 *      Self-contained — no production contract changes, no admin, no refund.
 *      Callback signature: rawFulfillRandomSeed(bytes32 reqHash, uint256 randomSeed)
 *      per VRFConsumer.sol L28-33.
 */
contract MinimalVRFConsumer {
    event RandomSeedFulfilled(uint256 seed);

    address private immutable coordinator;
    bool public fulfilled;
    uint256 public seed;

    error OnlyCoordinator(address have, address want);

    constructor(address _coordinator) {
        coordinator = _coordinator;
    }

    /**
     * @notice Request randomness from VRF coordinator.
     * @param callbackGasLimit Gas budget for the callback.
     * @param gasPrice Gas price to use (>= 21 gwei recommended).
     * @param refundAddr Address to receive unused RON refund.
     */
    function request(
        uint256 callbackGasLimit,
        uint256 gasPrice,
        address refundAddr
    ) external payable {
        (bool success, bytes memory result) = coordinator.call{value: msg.value}(
            abi.encodeWithSignature(
                "requestRandomSeed(uint256,uint256,address,address)",
                callbackGasLimit,
                gasPrice,
                address(this),
                refundAddr
            )
        );
        if (!success) {
            assembly {
                revert(add(result, 32), mload(result))
            }
        }
    }

    /**
     * @notice Callback from VRF coordinator — stores the seed.
     * @dev MUST match rawFulfillRandomSeed(bytes32, uint256) per VRFConsumer.sol.
     */
    function rawFulfillRandomSeed(bytes32, uint256 _seed) external {
        if (msg.sender != coordinator) {
            revert OnlyCoordinator(msg.sender, coordinator);
        }
        fulfilled = true;
        seed = _seed;
        emit RandomSeedFulfilled(_seed);
    }
}
