// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * @title TestnetVRFCoordinator
 * @notice Testnet-only VRF coordinator that provides instant pseudo-random fulfillment.
 * @dev NEVER deploy to mainnet. Uses block.prevrandao for randomness which is
 *      not cryptographically secure but sufficient for testnet gameplay testing.
 */
contract TestnetVRFCoordinator {
    uint256 private _nonce;

    event RandomnessRequested(bytes32 indexed reqHash, address indexed consumer, uint256 fee);
    event RandomnessFulfilled(bytes32 indexed reqHash, uint256 randomSeed);

    function requestRandomSeed(
        uint256 /* callbackGasLimit */,
        uint256 /* gasPrice */,
        address consumer,
        address refundAddr
    ) external payable returns (bytes32 reqHash) {
        _nonce++;
        uint256 seed = uint256(keccak256(abi.encodePacked(
            block.timestamp, block.prevrandao, msg.sender, _nonce
        )));
        reqHash = bytes32(seed);

        emit RandomnessRequested(reqHash, consumer, msg.value);

        // Fulfill immediately
        (bool ok,) = consumer.call(
            abi.encodeWithSignature("rawFulfillRandomSeed(bytes32,uint256)", reqHash, seed)
        );
        require(ok, "Callback failed");

        emit RandomnessFulfilled(reqHash, seed);

        // Refund RON
        if (msg.value > 0 && refundAddr != address(0)) {
            (bool refunded,) = refundAddr.call{value: msg.value}("");
            require(refunded, "Refund failed");
        }
    }

    function estimateRequestRandomFee(uint256, uint256) external pure returns (uint256) {
        return 0; // Free on testnet
    }

    function isWhitelisted(address) external pure returns (bool) {
        return true; // Everyone whitelisted on testnet
    }

    receive() external payable {}
}
