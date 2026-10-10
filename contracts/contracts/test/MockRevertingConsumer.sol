// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Test mock: a VRF consumer whose callback always reverts.
/// @dev Simulates a stale/mismatched consumer (e.g. a vault whose immutable
///      coordinator points elsewhere, reverting `OnlyCoordinatorCanFulfill`),
///      which is the live Saigon failure mode that poisons an all-or-nothing
///      fulfillment batch.
contract MockRevertingConsumer {
    error SimulatedCallbackFailure();

    function rawFulfillRandomSeed(bytes32, uint256) external pure {
        revert SimulatedCallbackFailure();
    }
}
